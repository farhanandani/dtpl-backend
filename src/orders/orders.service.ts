import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EntityManager,
  FilterQuery,
  LockMode,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { ConfigService } from '@nestjs/config';
import { Order } from './entities/order.entity';
import { OrderStatusLog } from './entities/order-status-log.entity';
import {
  CompleteOrderDto,
  CreateOrderDto,
  OrderView,
  OrdersQueryDto,
  RejectOrderDto,
} from './dto/order.dto';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Product } from '@App/products/entities/product.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { User } from '@App/users/entities/user.entity';
import { OrderStatus } from '@App/enum/order-status.enum';
import { ReceiptCondition } from '@App/enum/receipt-condition.enum';
import { UserRole } from '@App/enum/role.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { getOrCreateTengkulakProfile } from '@App/common/utils/tengkulak-profile.util';
import { NotificationsService } from '@App/notifications/notifications.service';
import { recordStockMovement } from '@App/products/stock-movement.util';
import { nextOrderNumber } from './order-number.util';
import { resolveBiayaLayanan } from '@App/biaya-layanan/resolve-biaya-layanan.util';
import { buatTagihanPesanan } from '@App/payments/create-invoice.util';
import { catatSetoran } from '@App/payments/create-setoran.util';
import { selaraskanKreditPesanan } from '@App/payments/credit-ledger.util';
import { ALASAN_BELUM_BISA_KIRIM, bolehKirim } from '@App/payments/kredit.util';
import { assertTidakAdaTunggakan } from '@App/payments/assert-no-overdue-invoice.util';
import { OrderInvoice } from '@App/payments/entities/order-invoice.entity';
import { sweepTagihanJatuhTempo } from '@App/payments/overdue-sweep.util';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { KitchenCreditType } from '@App/enum/kitchen-credit-type.enum';
import { NotificationType } from '@App/enum/notification-type.enum';
import {
  hitungUlangBiayaLayanan,
  nilaiAkhirPesanan,
  nilaiPesanan,
  terapkanBiayaLayanan,
  terapkanPenerimaan,
} from './order-fee.util';
import { availableStock } from '@App/products/available-stock.util';
import { isLowStock } from '@App/products/low-stock.util';
import { StockMovementType } from '@App/enum/stock-movement-type.enum';

const ORDER_POPULATE = [
  'kitchen',
  'tengkulak',
  'product',
  'product.satuan',
] as const;
const ORDER_NUMBER_ATTEMPTS = 3;

const VIEW_STATUSES: Record<OrderView, OrderStatus[]> = {
  aktif: [OrderStatus.MENUNGGU, OrderStatus.DIPROSES, OrderStatus.DIKIRIM],
  riwayat: [OrderStatus.SELESAI, OrderStatus.DITOLAK],
};

const STATUS_LABEL: Record<OrderStatus, string> = {
  [OrderStatus.MENUNGGU]: 'Menunggu Konfirmasi',
  [OrderStatus.DIPROSES]: 'Diproses',
  [OrderStatus.DIKIRIM]: 'Dikirim',
  [OrderStatus.SELESAI]: 'Selesai',
  [OrderStatus.DITOLAK]: 'Ditolak',
};

// Biaya layanan hanya ditampilkan ke peran dapur, karena dapurlah yang dibebani.
function isDapurRole(caller: AuthenticatedUser): boolean {
  return (
    caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
    caller.roles.includes(UserRole.KEPALA_DAPUR)
  );
}

function rupiah(nilai: number): string {
  return `Rp ${nilai.toLocaleString('id-ID')}`;
}

function tanggal(nilai: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeZone: 'Asia/Jakarta',
  }).format(nilai);
}

// Tanggal hari ini di WIB, format YYYY-MM-DD.
function todayInJakarta(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
    new Date(),
  );
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly em: EntityManager,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
  ) {}

  private get dueDays(): number {
    return this.configService.get<number>('payment.dueDays') ?? 7;
  }

  // Dapur melihat pesanan dapurnya, tengkulak melihat pesanan masuk untuknya. Terbaru dulu.
  async findAll(
    caller: AuthenticatedUser,
    { page, limit, view, status }: OrdersQueryDto,
  ) {
    // Lazy sweep, pola yang sama dengan expireOverduePermintaan: repo ini tidak
    // punya penjadwal, jadi pemberitahuan jatuh tempo dipicu dari handler yang
    // paling sering dibuka dapur.
    await sweepTagihanJatuhTempo(this.em, this.notificationsService);

    let scope: { column: 'kitchen_id' | 'tengkulak_id'; id: string };
    if (
      caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
      caller.roles.includes(UserRole.KEPALA_DAPUR)
    ) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      scope = { column: 'kitchen_id', id: kitchen.id };
    } else {
      const user = await this.em.findOneOrFail(User, { id: caller.userId });
      const tengkulak = await getOrCreateTengkulakProfile(this.em, user);
      await this.em.flush();
      scope = { column: 'tengkulak_id', id: tengkulak.id };
    }

    const where: FilterQuery<Order> =
      scope.column === 'kitchen_id'
        ? { kitchen: scope.id }
        : { tengkulak: scope.id };
    const statuses = view ? VIEW_STATUSES[view] : undefined;
    if (status) {
      // Status di luar tab yang dipilih sengaja menghasilkan daftar kosong.
      where.status =
        statuses && !statuses.includes(status) ? { $in: [] } : status;
    } else if (statuses) {
      where.status = { $in: statuses };
    }

    const [[orders, total], summary] = await Promise.all([
      this.em.findAndCount(Order, where, {
        populate: ORDER_POPULATE,
        // Riwayat diurutkan dari yang terakhir selesai/ditolak.
        orderBy:
          view === 'riwayat' ? { updatedAt: 'desc' } : { createdAt: 'desc' },
        limit,
        offset: (page - 1) * limit,
      }),
      this.summarize(scope),
    ]);
    // Satu query untuk seluruh halaman, bukan satu per pesanan: daftar pesanan perlu
    // menandai "menunggu pembayaran" tanpa membuka detailnya.
    const tagihan = await this.tagihanPerPesanan(orders.map((o) => o.id));
    return {
      items: orders.map((o) =>
        this.serialize(o, {
          showFee: scope.column === 'kitchen_id',
          invoice: tagihan.get(o.id) ?? null,
        }),
      ),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
      summary,
    };
  }

  // Jumlah pesanan per status dan total nilai pesanan selesai, dari semua pesanan pemanggil.
  private async summarize(scope: {
    column: 'kitchen_id' | 'tengkulak_id';
    id: string;
  }) {
    const rows: {
      status: OrderStatus;
      count: number | string;
      total: number | string;
    }[] = await this.em
      .getConnection()
      .execute(
        `SELECT status, COUNT(*) AS count, COALESCE(SUM(total_price - correction_amount), 0) AS total FROM orders WHERE ${scope.column} = ? GROUP BY status`,
        [scope.id],
      );
    const counts = Object.fromEntries(
      Object.values(OrderStatus).map((s) => [s, 0]),
    ) as Record<OrderStatus, number>;
    let completedValue = 0;
    for (const row of rows) {
      counts[row.status] = Number(row.count);
      if (row.status === OrderStatus.SELESAI)
        completedValue = Number(row.total);
    }
    return { counts, completedValue };
  }

  async create(caller: AuthenticatedUser, dto: CreateOrderDto) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);

    if (dto.deliveryDate < todayInJakarta()) {
      throw new BadRequestException(
        'Tanggal kirim tidak boleh sebelum hari ini',
      );
    }

    // Nomor pesanan bisa bentrok kalau dua pesanan dibuat bersamaan, jadi dicoba ulang.
    for (let attempt = 1; ; attempt++) {
      try {
        const orderId = await this.em.transactional((em) =>
          this.createInTransaction(em, caller, kitchen.id, dto),
        );
        return this.serialize(await this.findOrderOrFail(orderId), {
          showFee: true,
          invoice: await this.findTagihanPesanan(orderId),
        });
      } catch (error) {
        if (
          error instanceof UniqueConstraintViolationException &&
          attempt < ORDER_NUMBER_ATTEMPTS
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  /**
   * Tengkulak menerima pesanan. Di sinilah tagihan PRABAYAR lahir: dapur harus
   * melunasinya sebelum `ship()` membukakan jalan barang keluar.
   *
   * Dua jalur pesanan sama-sama mulai dari `menunggu` -- katalog lewat
   * `createInTransaction` di berkas ini dan penawaran terpilih lewat
   * `PenawaranService.select` -- jadi hook di sini meng-cover keduanya tanpa duplikasi.
   */
  accept(caller: AuthenticatedUser, orderId: string) {
    // Diisi oleh apply, dibaca oleh logNote (keduanya dipanggil sekali, berurutan).
    let nomorTagihan = '';
    let potongan = 0;
    let nilaiTagihan = 0;
    return this.transition(caller, orderId, {
      by: 'tengkulak',
      from: OrderStatus.MENUNGGU,
      to: OrderStatus.DIPROSES,
      apply: async (order, em) => {
        // Biaya layanan dibebankan di sini, dengan tarif yang sudah dibekukan saat
        // pesanan dibuat. feeChargedAt karena itu menandai waktu pesanan DITERIMA,
        // bukan waktu selesai -- dasar periode laporan pendapatan ikut bergeser,
        // dan itu memang konsekuensi yang dipilih: pendapatan diakui saat ditagihkan.
        terapkanBiayaLayanan(order);

        // Murni operasi database: baris pesanan ini sedang terkunci, jadi link QRIS
        // diterbitkan lewat permintaan terpisah di luar transaksi.
        const hasil = await buatTagihanPesanan(em, order, this.dueDays);
        nomorTagihan = hasil.invoice.invoiceNumber;
        potongan = hasil.creditApplied;
        nilaiTagihan = Number(hasil.invoice.totalAmount);

        await this.notificationsService.notifyTagihan(
          em,
          order,
          caller.userId,
          {
            type: NotificationType.TAGIHAN_PRABAYAR,
            title: 'Tagihan pembayaran pesanan',
            message:
              `Pesanan ${order.orderNumber} diterima tengkulak. Tagihan ${nomorTagihan} sebesar ${rupiah(nilaiTagihan)} harus dilunasi sebelum barang dikirim. ` +
              (potongan > 0
                ? `Saldo kredit ${rupiah(potongan)} sudah dipakai memotongnya. `
                : '') +
              `Jatuh tempo ${tanggal(hasil.invoice.dueAt)}.`,
          },
        );

        // Kredit menutup seluruh tagihan: tidak ada yang perlu dibayar, jadi tengkulak
        // langsung diberi tahu barang sudah bisa dikirim. Tanpa ini ia menunggu
        // pembayaran yang tidak akan pernah datang lewat gateway.
        if (hasil.lunasTanpaGateway) {
          await this.notifyPembayaranDiterima(em, order, caller.userId);
        }
      },
      logNote: (order) =>
        `Tagihan prabayar ${nomorTagihan} diterbitkan: nilai barang ${nilaiPesanan(order)}, biaya layanan ${order.feeAmount}` +
        (potongan ? `, dipotong saldo kredit ${potongan}` : '') +
        `, harus dibayar ${nilaiTagihan}`,
    });
  }

  reject(caller: AuthenticatedUser, orderId: string, dto: RejectOrderDto) {
    return this.transition(caller, orderId, {
      by: 'tengkulak',
      from: OrderStatus.MENUNGGU,
      to: OrderStatus.DITOLAK,
      apply: async (order, em) => {
        order.rejectionReason = dto.reason;
        // Pesanan dari penawaran atas permintaan dapur tidak memotong stok, jadi tidak ada yang dikembalikan.
        if (order.permintaan) return;
        // Stok yang dipotong saat pesanan dibuat dikembalikan.
        const product = await em.findOneOrFail(
          Product,
          { id: order.product.id },
          { lockMode: LockMode.PESSIMISTIC_WRITE },
        );
        product.stock += order.quantity;
        if (product.catalogStock != null) {
          product.catalogStock += order.quantity;
        }
        recordStockMovement(em, product, {
          type: StockMovementType.PESANAN_DITOLAK,
          quantity: order.quantity,
          note: `Pesanan ${order.orderNumber} ditolak, stok dikembalikan`,
          orderId: order.id,
          createdById: caller.userId,
        });
      },
    });
  }

  /**
   * Gerbang prabayar: barang hanya keluar setelah tagihannya lunas.
   *
   * Tagihan dibaca DI DALAM transaksi `transition()` yang sudah memegang
   * PESSIMISTIC_WRITE pada baris pesanan, mengikuti urutan lock global
   * sengketa -> pesanan -> tagihan. Pembacaannya sendiri tanpa lock dan itu cukup:
   * jalur webhook yang menulis status LUNAS mengunci baris pesanan lebih dulu, jadi
   * selama lock itu dipegang di sini tidak ada pelunasan yang sedang separuh jalan.
   */
  ship(caller: AuthenticatedUser, orderId: string) {
    return this.transition(caller, orderId, {
      by: 'tengkulak',
      from: OrderStatus.DIPROSES,
      to: OrderStatus.DIKIRIM,
      apply: async (order, em) => {
        const invoice = await em.findOne(OrderInvoice, { order: order.id });
        if (!bolehKirim((invoice?.status as InvoiceStatus) ?? null)) {
          throw new BadRequestException(ALASAN_BELUM_BISA_KIRIM);
        }
      },
    });
  }

  /**
   * Dapur mengonfirmasi penerimaan. Tagihan TIDAK lahir di sini lagi -- ia sudah lahir
   * dan sudah dibayar di `accept()`. Yang terjadi di sini adalah rekonsiliasi:
   * kekurangan barang dikembalikan sebagai saldo kredit, dan kewajiban setoran ke
   * tengkulak dicatat sebesar nilai yang benar-benar diterima.
   */
  complete(caller: AuthenticatedUser, orderId: string, dto: CompleteOrderDto) {
    // Diisi oleh apply, dibaca oleh logNote (keduanya dipanggil sekali, berurutan).
    let koreksiDipangkas = 0;
    let kreditBaru = 0;
    return this.transition(caller, orderId, {
      by: 'dapur',
      from: OrderStatus.DIKIRIM,
      to: OrderStatus.SELESAI,
      apply: async (order, em) => {
        if (dto.receivedQuantity > order.quantity) {
          throw new BadRequestException(
            `Jumlah diterima tidak boleh melebihi jumlah pesanan (${order.quantity})`,
          );
        }
        if (
          dto.receivedQuantity !== order.quantity &&
          dto.condition === ReceiptCondition.SESUAI
        ) {
          throw new BadRequestException(
            'Jumlah diterima berbeda dari pesanan, tandai sebagai tidak sesuai',
          );
        }
        order.receivedQuantity = dto.receivedQuantity;
        order.receiptCondition = dto.condition;
        order.receiptNote = dto.note || null;

        // Nilai pesanan dikunci ke jumlah yang benar-benar diterima, supaya nilai akhir
        // (laporan, dashboard, batas koreksi sengketa, dasar biaya layanan) langsung benar
        // tanpa rumus tambahan. Nilai seperti saat dipesan tetap bisa diturunkan dari
        // quantity x unitPrice, dan tetap tersimpan beku di tagihannya.
        koreksiDipangkas = terapkanPenerimaan(
          order,
          dto.receivedQuantity,
        ).koreksiDipangkas;
        // hitungUlang, bukan terapkan: biaya layanan sudah dibebankan saat pesanan
        // diterima tengkulak, jadi feeChargedAt tidak boleh digeser ke sini -- periode
        // pengakuan pendapatannya harus tetap periode pesanan itu ditagihkan.
        hitungUlangBiayaLayanan(order);

        // Urutan lock global sengketa -> pesanan -> tagihan: baris pesanan sudah
        // dipegang transition(), tagihan dibaca sesudahnya.
        const invoice = await em.findOne(OrderInvoice, { order: order.id });
        if (!invoice) {
          // Mustahil untuk pesanan yang lahir setelah alur prabayar: ship() menolak
          // pesanan tanpa tagihan lunas, jadi tidak ada pesanan `dikirim` tanpa
          // tagihan. Gagal terang-terangan, karena melanjutkan berarti tengkulak
          // tidak pernah dicatat berhak atas setoran apa pun.
          throw new BadRequestException(
            'Pesanan ini tidak punya tagihan prabayar, jadi penerimaannya tidak bisa dikonfirmasi. Hubungi Superadmin.',
          );
        }

        // Dapur sudah membayar nilai yang DIPESAN di muka. Selisih ke nilai yang
        // DITERIMA (termasuk selisih biaya layanannya) kembali sebagai saldo kredit,
        // bukan sebagai refund -- tidak ada integrasi refund gateway. Tagihannya
        // sendiri tidak diubah: kodenya sudah terbit dan nominalnya sudah dibayar.
        kreditBaru = await selaraskanKreditPesanan(
          em,
          order,
          invoice,
          KitchenCreditType.PENERIMAAN_KURANG,
          `Barang pesanan ${order.orderNumber} diterima ${dto.receivedQuantity} dari ${order.quantity}`,
        );

        // Kewajiban setoran lahir di SINI, bukan saat tagihan lunas: platform tidak
        // boleh berutang ke tengkulak atas barang yang belum diterima. Nilainya nilai
        // yang diterima, bukan goodsAmount tagihan yang beku di nilai pesanan.
        await catatSetoran(em, invoice, order, nilaiAkhirPesanan(order));
      },
      logNote: (order) => {
        const dipangkas = koreksiDipangkas;
        return (
          `Diterima ${order.receivedQuantity} dari ${order.quantity}, ` +
          (order.receiptCondition === ReceiptCondition.SESUAI
            ? 'sesuai'
            : `tidak sesuai: ${order.receiptNote}`) +
          `. Nilai akhir ${nilaiAkhirPesanan(order)}, biaya layanan ${order.feeAmount}` +
          (kreditBaru
            ? `. Kelebihan bayar ${kreditBaru} dikembalikan sebagai saldo kredit dapur`
            : '') +
          (dipangkas
            ? `. Koreksi sengketa dipangkas ${dipangkas} karena melebihi nilai yang diterima`
            : '')
        );
      },
    });
  }

  // Tengkulak tidak pernah diberi nominal tagihan: biaya layanan dan total yang dibayar
  // dapur bukan informasinya. Yang perlu ia tahu hanya barang sudah boleh dikirim.
  private notifyPembayaranDiterima(
    em: EntityManager,
    order: Order,
    actorUserId: string,
  ) {
    return this.notificationsService.notifyTengkulakPembayaran(
      em,
      order,
      actorUserId,
      {
        type: NotificationType.PEMBAYARAN_DITERIMA,
        title: 'Pembayaran diterima',
        message: `Dapur sudah melunasi pembayaran pesanan ${order.orderNumber}. Barang sudah bisa dikirim.`,
      },
    );
  }

  private async createInTransaction(
    em: EntityManager,
    caller: AuthenticatedUser,
    kitchenId: string,
    dto: CreateOrderDto,
  ): Promise<string> {
    // Diperiksa sebelum baris produk dikunci, supaya dapur yang menunggak tidak
    // mengambil write lock pada produk yang ramai hanya untuk ditolak sesudahnya.
    await assertTidakAdaTunggakan(em, kitchenId);

    // Baris produk dikunci supaya stok tidak minus kalau ada pesanan bersamaan.
    const product = await em.findOne(
      Product,
      { id: dto.productId },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    if (!product) {
      throw new NotFoundException('Produk tidak ditemukan');
    }
    if (!product.isVisible) {
      throw new BadRequestException('Produk sedang tidak tersedia di katalog');
    }
    // Yang boleh dipesan dibatasi jumlah di katalog, kalau tengkulak mengaturnya.
    const available = availableStock(product);
    if (dto.quantity > available) {
      throw new BadRequestException(
        `Stok tidak mencukupi. Sisa stok: ${available}`,
      );
    }

    product.stock -= dto.quantity;
    if (product.catalogStock != null) {
      product.catalogStock -= dto.quantity;
    }

    const kitchen = await em.findOneOrFail(Kitchen, { id: kitchenId });
    // Tarif biaya layanan dibekukan di sini. Perubahan aturan setelah ini tidak
    // mengubah pesanan, dan tarif ini tidak pernah dicari ulang sesudahnya.
    const biaya = await resolveBiayaLayanan(em, kitchen.id);
    const order = em.create(Order, {
      orderNumber: await nextOrderNumber(em),
      status: OrderStatus.MENUNGGU,
      kitchen,
      tengkulak: product.tengkulak,
      product,
      quantity: dto.quantity,
      unitPrice: product.price,
      totalPrice: product.price * dto.quantity,
      deliveryDate: dto.deliveryDate,
      note: dto.note ?? null,
      createdBy: em.getReference(User, caller.userId),
      feeRule: biaya.feeRule,
      feeType: biaya.feeType,
      feeValue: biaya.feeValue,
      feeMinimum: biaya.feeMinimum,
    });
    em.persist(order);
    this.logStatus(em, order, caller.userId);
    recordStockMovement(em, product, {
      type: StockMovementType.PESANAN,
      quantity: -dto.quantity,
      note: `Pesanan ${order.orderNumber} dari ${kitchen.name}`,
      orderId: order.id,
      createdById: caller.userId,
    });

    // Notifikasi dibuat di transaksi yang sama: kalau pesanan gagal dibuat, notifikasinya ikut batal.
    await this.notificationsService.notifyOrderStatus(em, order, caller.userId);
    // Peringatan stok hanya saat batasnya baru terlewati, bukan di setiap pesanan berikutnya.
    if (product.stock === 0) {
      await this.notificationsService.notifyStockEmpty(
        em,
        order,
        caller.userId,
      );
    } else if (
      isLowStock(product) &&
      !isLowStock({
        stock: product.stock + dto.quantity,
        lowStockThreshold: product.lowStockThreshold,
      })
    ) {
      await this.notificationsService.notifyStockLow(em, order, caller.userId);
    }
    await em.flush();

    return order.id;
  }

  // Dapur pemilik dan tengkulak penyedia saja yang boleh melihat.
  async findOne(caller: AuthenticatedUser, orderId: string) {
    const order = await this.findOrderOrFail(orderId);
    const isDapur = isDapurRole(caller);
    if (isDapur) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      if (order.kitchen.id !== kitchen.id) {
        throw new NotFoundException('Pesanan tidak ditemukan');
      }
    } else if (order.tengkulak.getEntity().user?.id !== caller.userId) {
      throw new NotFoundException('Pesanan tidak ditemukan');
    }

    const logs = await this.em.find(
      OrderStatusLog,
      { order: order.id },
      { populate: ['changedBy'], orderBy: { changedAt: 'asc' } },
    );
    // Dibaca untuk kedua peran: dapur butuh nominal dan link pembayarannya, tengkulak
    // butuh statusnya saja untuk tahu barang sudah boleh dikirim. serialize() yang
    // memisahkan mana yang boleh terlihat oleh siapa.
    const invoice = await this.findTagihanPesanan(order.id);

    return {
      ...this.serialize(order, { showFee: isDapur, invoice }),
      timeline: logs.map((log) => ({
        status: log.status,
        note: log.note,
        changedAt: log.changedAt,
        changedByName: log.changedBy?.getEntity().name ?? null,
      })),
    };
  }

  // Tidak flush; ikut transaksi perubahan status.
  private logStatus(
    em: EntityManager,
    order: Order,
    changedById: string,
    note?: string | null,
  ) {
    em.persist(
      em.create(OrderStatusLog, {
        order,
        status: order.status,
        note: note ?? null,
        changedBy: em.getReference(User, changedById),
      }),
    );
  }

  private async transition(
    caller: AuthenticatedUser,
    orderId: string,
    options: {
      by: 'tengkulak' | 'dapur';
      from: OrderStatus;
      to: OrderStatus;
      apply?: (order: Order, em: EntityManager) => Promise<void>;
      // Keterangan di riwayat status; bawaan: alasan penolakan.
      logNote?: (order: Order) => string;
    },
  ) {
    await this.em.transactional(async (em) => {
      // Dikunci supaya dua aksi bersamaan (mis. tolak dua kali) tidak sama-sama lolos cek status.
      const order = await em.findOne(
        Order,
        { id: orderId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (!order) {
        throw new NotFoundException('Pesanan tidak ditemukan');
      }

      await this.assertActor(em, caller, order, options.by);

      if (order.status !== options.from) {
        throw new BadRequestException(
          `Aksi ini tidak bisa dilakukan untuk pesanan berstatus ${STATUS_LABEL[order.status]}`,
        );
      }

      order.status = options.to;
      await options.apply?.(order, em);
      this.logStatus(
        em,
        order,
        caller.userId,
        options.logNote?.(order) ?? order.rejectionReason,
      );
      await this.notificationsService.notifyOrderStatus(
        em,
        order,
        caller.userId,
      );
    });

    // Tagihan ikut dibaca supaya bentuk respons transisi sama dengan daftar dan detail:
    // frontend mem-parse setiap respons dengan zod, jadi field yang kadang ada kadang
    // tidak akan jadi error, bukan undefined. Relevan khusus untuk accept(), yang
    // responsnya adalah tempat pertama tagihan prabayar terlihat.
    return this.serialize(await this.findOrderOrFail(orderId), {
      showFee: isDapurRole(caller),
      invoice: await this.findTagihanPesanan(orderId),
    });
  }

  private async assertActor(
    em: EntityManager,
    caller: AuthenticatedUser,
    order: Order,
    by: 'tengkulak' | 'dapur',
  ) {
    if (by === 'tengkulak') {
      const tengkulak = await em.findOneOrFail(Tengkulak, {
        id: order.tengkulak.id,
      });
      if (tengkulak.user?.id !== caller.userId) {
        throw new ForbiddenException('Pesanan ini bukan untuk Anda');
      }
      return;
    }

    const kitchen = await requireCallerKitchen(em, caller.userId);
    if (order.kitchen.id !== kitchen.id) {
      throw new ForbiddenException('Pesanan ini bukan milik dapur Anda');
    }
  }

  /**
   * Tagihan per pesanan untuk sekumpulan pesanan sekaligus.
   *
   * Dibaca langsung lewat `em`: mengimpor PaymentsModule dari OrdersModule akan
   * membuat siklus modul, sama seperti alasan `buatTagihanPesanan` berbentuk util.
   */
  private async tagihanPerPesanan(
    orderIds: string[],
  ): Promise<Map<string, OrderInvoice>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const invoices = await this.em.find(OrderInvoice, {
      order: { $in: orderIds },
    });
    return new Map(invoices.map((i) => [i.order.id, i]));
  }

  private findTagihanPesanan(orderId: string) {
    return this.em.findOne(OrderInvoice, { order: orderId });
  }

  private async findOrderOrFail(orderId: string) {
    const order = await this.em.findOne(
      Order,
      { id: orderId },
      { populate: ORDER_POPULATE, refresh: true },
    );
    if (!order) {
      throw new NotFoundException('Pesanan tidak ditemukan');
    }
    return order;
  }

  // Butuh kitchen, tengkulak, product, product.satuan sudah di-populate.
  // showFee hanya true untuk peran dapur: biaya layanan dibebankan ke dapur dan tidak
  // boleh terlihat oleh tengkulak, termasuk pada respons accept/ship yang dipanggil tengkulak.
  private serialize(
    order: Order,
    { showFee, invoice }: { showFee: boolean; invoice?: OrderInvoice | null },
  ) {
    const kitchen = order.kitchen.getEntity();
    const tengkulak = order.tengkulak.getEntity();
    const product = order.product.getEntity();
    const deliveryDate = order.deliveryDate as unknown;

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      kitchenId: kitchen.id,
      kitchenName: kitchen.name,
      tengkulakId: tengkulak.id,
      tengkulakName: tengkulak.name,
      productId: product.id,
      productName: product.name,
      satuanSymbol: product.satuan.getEntity().symbol,
      // Berat 1 satuan turunan (gram), supaya dapur tahu ukuran sebenarnya. null untuk satuan baku.
      gramPerUnit: product.gramPerUnit ?? null,
      quantity: order.quantity,
      unitPrice: order.unitPrice,
      // Nilai seperti saat dipesan. totalPrice dikunci ke jumlah yang diterima begitu
      // pesanan selesai, jadi dua angka ini berbeda untuk pesanan yang diterima kurang.
      orderedPrice: nilaiPesanan(order),
      totalPrice: order.totalPrice,
      // Koreksi dari sengketa; nilai akhir yang dihitung di laporan dan dashboard.
      correctionAmount: order.correctionAmount,
      finalPrice: nilaiAkhirPesanan(order),
      // Status tagihan prabayar, dikirim ke SEMUA peran: tengkulak perlu tahu sudah
      // dibayar atau belum untuk menyembunyikan tombol Kirim. Hanya statusnya --
      // nominalnya memuat biaya layanan, dan itu bukan informasi tengkulak.
      // null berarti pesanan belum diterima tengkulak sehingga belum punya tagihan.
      invoiceStatus: (invoice?.status as InvoiceStatus) ?? null,
      ...(showFee
        ? {
            // Biaya layanan platform, dibebankan ke dapur di atas nilai barang.
            // Baru terisi setelah pesanan selesai.
            biayaLayanan: Number(order.feeAmount),
            tarifBiayaLayanan: order.feeType
              ? {
                  type: order.feeType,
                  value: Number(order.feeValue),
                  minimum: Number(order.feeMinimum ?? 0),
                }
              : null,
            // Yang SEHARUSNYA ditanggung dapur berdasarkan nilai akhir. Berbeda dari
            // tagihan.totalAmount yang beku di nilai pesanan: selisihnya jadi saldo kredit.
            totalDibayar:
              Math.round(
                (nilaiAkhirPesanan(order) + Number(order.feeAmount)) * 100,
              ) / 100,
            // Ringkasan tagihan prabayar, hanya untuk peran dapur.
            tagihan: invoice
              ? {
                  id: invoice.id,
                  invoiceNumber: invoice.invoiceNumber,
                  status: invoice.status,
                  goodsAmount: Number(invoice.goodsAmount),
                  feeAmount: Number(invoice.feeAmount),
                  creditApplied: Number(invoice.creditApplied),
                  totalAmount: Number(invoice.totalAmount),
                  dueAt: invoice.dueAt,
                  paidAt: invoice.paidAt ?? null,
                  paymentUrl: invoice.paymentUrl ?? null,
                  linkExpiresAt: invoice.linkExpiresAt ?? null,
                }
              : null,
          }
        : {}),
      deliveryDate:
        deliveryDate instanceof Date
          ? deliveryDate.toISOString().slice(0, 10)
          : String(deliveryDate),
      note: order.note,
      // Terisi kalau pesanan terbentuk dari penawaran atas permintaan dapur.
      permintaanId: order.permintaan?.id ?? null,
      rejectionReason: order.rejectionReason,
      receivedQuantity: order.receivedQuantity ?? null,
      receiptCondition: order.receiptCondition ?? null,
      receiptNote: order.receiptNote ?? null,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }
}
