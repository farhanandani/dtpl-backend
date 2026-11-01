import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EntityManager,
  FilterQuery,
  LockMode,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { verifikasiWebhook } from '@App/common/utils/verify-webhook-signature.util';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { NotificationType } from '@App/enum/notification-type.enum';
import { UserRole } from '@App/enum/role.enum';
import { NotificationsService } from '@App/notifications/notifications.service';
import { Order } from '@App/orders/entities/order.entity';
import { KitchenCreditType } from '@App/enum/kitchen-credit-type.enum';
import { catatKredit } from './credit-ledger.util';
import { OrderInvoice } from './entities/order-invoice.entity';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { BatalkanTagihanDto, ListTagihanQueryDto } from './dto/payments.dto';
import { gatewayOrderId } from './invoice-number.util';
import { bolehTagihkan } from './overdue.util';
import { SumopodClient } from './sumopod.client';
import { kunciIdempotensi, putuskanEvent } from './webhook-event.util';
import { sweepTagihanJatuhTempo } from './overdue-sweep.util';

const INVOICE_POPULATE = ['order', 'kitchen'] as const;

// Webhook tidak punya user pelaku: yang memicunya adalah gateway, bukan seseorang.
// createFor() mengecualikan pelaku dari penerima, dan string kosong tidak akan
// pernah cocok dengan id user mana pun, jadi seluruh akun dapur tetap diberi tahu.
const TANPA_PELAKU = '';

// Pesan penolakan penerbitan link, per status, supaya dapur tahu apa yang harus dilakukan.
const ALASAN_TIDAK_BISA_TERBIT: Record<InvoiceStatus, string> = {
  // Hanya bisa muncul untuk tagihan warisan alur pascabayar: tagihan prabayar lahir
  // langsung menunggu pembayaran atau langsung lunas.
  [InvoiceStatus.DITAHAN]:
    'Tagihan ini masih ditahan karena ada sengketa yang belum selesai. Selesaikan sengketanya dulu.',
  [InvoiceStatus.MENUNGGU_PEMBAYARAN]: '',
  [InvoiceStatus.LUNAS]: 'Tagihan ini sudah dibayar.',
  [InvoiceStatus.BATAL]: 'Tagihan ini sudah dibatalkan Superadmin.',
};

// Bentuk payload webhook Sumopod. Field pesanan ada di dalam `data`, bukan di level atas.
type PayloadWebhook = {
  event_type?: string;
  data?: {
    payment_id?: string;
    order_id?: string;
    amount?: number;
    fee?: number;
    net_amount?: number;
    status?: string;
    payment_method?: string;
    paid_at?: string;
    settled_at?: string;
    completed_at?: string;
  };
};

function angkaAtauNull(nilai: unknown): number | null {
  return typeof nilai === 'number' && Number.isFinite(nilai) ? nilai : null;
}

function tanggalAtauNull(nilai: unknown): Date | null {
  if (typeof nilai !== 'string' || nilai.length === 0) {
    return null;
  }
  const tanggal = new Date(nilai);
  return Number.isNaN(tanggal.getTime()) ? null : tanggal;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly notificationsService: NotificationsService,
    private readonly sumopodClient: SumopodClient,
    private readonly configService: ConfigService,
  ) {}

  // Dapur melihat tagihan dapurnya, Superadmin melihat semua. Terbaru dulu.
  async findAll(caller: AuthenticatedUser, query: ListTagihanQueryDto) {
    await sweepTagihanJatuhTempo(this.em, this.notificationsService);

    const where: FilterQuery<OrderInvoice> = {};
    if (this.isDapur(caller)) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      where.kitchen = kitchen.id;
    } else if (query.kitchenId) {
      where.kitchen = query.kitchenId;
    }
    if (query.status) {
      where.status = query.status;
    }

    const [items, total] = await this.em.findAndCount(OrderInvoice, where, {
      populate: INVOICE_POPULATE,
      orderBy: { createdAt: 'desc' },
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
    });

    const pagination: PaginationDto = { page: query.page, limit: query.limit };
    return {
      items: items.map((invoice) => this.toResponse(invoice)),
      meta: {
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / pagination.limit),
      },
    };
  }

  async findOne(caller: AuthenticatedUser, invoiceId: string) {
    return this.toResponse(await this.findMilikPemanggil(caller, invoiceId));
  }

  /**
   * Menerbitkan atau memperbarui link pembayaran QRIS.
   *
   * Panggilan gateway dilakukan **di luar transaksi**, dan `linkAttempt` baru naik
   * setelah gateway berhasil. Kalau gateway gagal, tidak ada yang tersimpan sehingga
   * dapur bisa langsung mencoba lagi.
   */
  async terbitkanLink(caller: AuthenticatedUser, invoiceId: string) {
    const invoice = await this.findMilikPemanggil(caller, invoiceId);

    if (!bolehTagihkan(invoice.status, Number(invoice.totalAmount))) {
      throw new ConflictException(
        ALASAN_TIDAK_BISA_TERBIT[invoice.status] ||
          'Tagihan ini bernilai 0, tidak perlu dibayar.',
      );
    }

    const percobaan = invoice.linkAttempt + 1;
    const hasil = await this.sumopodClient.buatPembayaran({
      orderId: gatewayOrderId(invoice.invoiceNumber, percobaan),
      amount: Number(invoice.totalAmount),
    });

    await this.em.transactional(async (em) => {
      // Pesanan dikunci lebih dulu, mengikuti urutan global sengketa -> pesanan
      // -> tagihan. notifyTagihan di bawah menyisipkan baris notification yang
      // mereferensi order_id, dan InnoDB mengambil shared lock pada baris orders
      // untuk pemeriksaan foreign key -- tanpa mengunci pesanan lebih dulu, jalur
      // ini menjadi tagihan -> pesanan dan deadlock dengan putusan sengketa.
      await em.findOne(
        Order,
        { id: invoice.order.id },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      const baris = await em.findOneOrFail(
        OrderInvoice,
        { id: invoice.id },
        { lockMode: LockMode.PESSIMISTIC_WRITE, populate: ['order'] },
      );
      baris.linkAttempt = percobaan;
      baris.gatewayPaymentId = hasil.paymentId;
      baris.gatewayOrderId = hasil.gatewayOrderId;
      baris.paymentUrl = hasil.paymentUrl;
      baris.paymentCode = hasil.paymentCode;
      baris.paymentCodeType = hasil.paymentCodeType;
      baris.paymentChannelUsed = hasil.paymentChannelUsed;
      baris.linkExpiresAt = hasil.expiresAt;
      baris.gatewayFee = hasil.gatewayFee;
      baris.netAmount = hasil.netAmount;
      em.persist(baris);

      await this.notificationsService.notifyTagihan(
        em,
        baris.order.getEntity(),
        caller.userId,
        {
          type: NotificationType.TAGIHAN_DITERBITKAN,
          title: 'Kode pembayaran siap',
          message: `Tagihan ${baris.invoiceNumber} sebesar ${this.rupiah(Number(baris.totalAmount))} siap dibayar lewat QRIS. Jatuh tempo ${this.tanggal(baris.dueAt)}.`,
        },
      );
    });

    return this.toResponse(await this.findInvoiceOrFail(invoice.id));
  }

  /**
   * Membatalkan tagihan. Hanya Superadmin, dan hanya selama uangnya belum masuk —
   * pembatalan setelah lunas butuh jalur refund yang di luar lingkup.
   */
  async batalkan(invoiceId: string, dto: BatalkanTagihanDto) {
    await this.em.transactional(async (em) => {
      const invoice = await em.findOneOrFail(
        OrderInvoice,
        { id: invoiceId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if ((invoice.status as InvoiceStatus) === InvoiceStatus.LUNAS) {
        throw new ConflictException(
          'Tagihan yang sudah lunas tidak bisa dibatalkan. Uangnya sudah masuk.',
        );
      }
      if ((invoice.status as InvoiceStatus) === InvoiceStatus.BATAL) {
        throw new ConflictException('Tagihan ini sudah dibatalkan.');
      }

      invoice.status = InvoiceStatus.BATAL;
      invoice.cancelReason = dto.reason ?? null;
      em.persist(invoice);

      // Saldo kredit yang dipakai memotong tagihan ini dikembalikan. Tanpa ini dapur
      // kehilangan kreditnya dua kali: tagihannya hilang DAN potongannya tetap
      // tercatat terpakai. Jenis entrinya tetap `potong_tagihan` -- jenis menerangkan
      // sebab, tandanya yang menerangkan arah.
      const potongan = Number(invoice.creditApplied);
      if (potongan > 0) {
        catatKredit(em, {
          kitchenId: invoice.kitchen.id,
          amount: potongan,
          type: KitchenCreditType.POTONG_TAGIHAN,
          note: `Pengembalian potongan kredit karena tagihan ${invoice.invoiceNumber} dibatalkan`,
          invoice,
        });
      }
    });

    return this.toResponse(await this.findInvoiceOrFail(invoiceId));
  }

  /**
   * Menangani satu kiriman webhook pembayaran.
   *
   * Harus ringan: Sumopod menunggu balasan 2xx dalam 10 detik. Satu verifikasi,
   * satu insert, satu transaksi pendek, tanpa panggilan keluar.
   *
   * Hampir semua jalur membalas sukses, termasuk ketika tagihannya tidak ditemukan
   * atau eventnya diabaikan: balasan non-2xx membuat Sumopod mengulang kiriman
   * terus-menerus untuk sesuatu yang tidak akan pernah berhasil.
   */
  async tanganiWebhook(
    rawBody: Buffer | undefined,
    headers: Record<string, string | undefined>,
  ): Promise<{ received: boolean }> {
    if (!rawBody) {
      throw new UnauthorizedException('Body webhook tidak dapat diverifikasi');
    }
    const mentah = rawBody.toString('utf8');

    const hasil = verifikasiWebhook(
      mentah,
      {
        svixId: headers['svix-id'],
        svixTimestamp: headers['svix-timestamp'],
        svixSignature: headers['svix-signature'],
        webhookToken: headers['x-webhook-token'],
      },
      {
        signingSecret: this.configService.get<string>('payment.signingSecret'),
        staticToken: this.configService.get<string>('payment.staticToken'),
      },
    );
    // Baris event sengaja TIDAK disisipkan untuk payload yang gagal verifikasi,
    // supaya tabelnya tidak terisi sampah dari pengirim yang tidak dikenal.
    if (!hasil.valid) {
      this.logger.warn(`Webhook ditolak: ${hasil.alasan}`);
      throw new UnauthorizedException('Tanda tangan webhook tidak valid');
    }

    // Diparse dari buffer, bukan lewat DTO: ValidationPipe global membuang field
    // gateway yang tidak dideklarasikan.
    let payload: PayloadWebhook;
    try {
      payload = JSON.parse(mentah) as PayloadWebhook;
    } catch {
      this.logger.warn('Payload webhook bukan JSON yang valid');
      throw new UnauthorizedException('Payload webhook tidak dapat dibaca');
    }

    const eventType = payload.event_type ?? 'unknown';
    const data = payload.data ?? {};
    const externalId = kunciIdempotensi(headers['svix-id'], data, eventType);

    let event = this.em.create(PaymentWebhookEvent, {
      externalId,
      eventType,
      payload,
    });
    try {
      await this.em.persist(event).flush();
    } catch (error) {
      if (!(error instanceof UniqueConstraintViolationException)) {
        throw error;
      }
      // Kiriman ganda. TAPI belum tentu sudah diterapkan: baris event di-commit
      // di flush-nya sendiri, sementara efeknya diterapkan di transaksi berikutnya.
      // Kalau transaksi itu gagal (deadlock, koneksi putus, restart), gateway akan
      // mengirim ulang dan membalas sukses di sini berarti pembayaran hilang
      // selamanya -- uang masuk, tagihan tetap menunggu pembayaran.
      //
      // processedAt hanya terisi di transaksi yang sama dengan efeknya, jadi ia
      // penanda yang bisa dipercaya: kosong berarti percobaan sebelumnya gagal
      // di tengah, dan event ini harus diproses ulang.
      const sebelumnya = await this.em.findOne(PaymentWebhookEvent, {
        externalId,
      });
      if (sebelumnya?.processedAt) {
        this.logger.log(
          `Webhook ${externalId} duplikat dan sudah pernah diterapkan, diabaikan`,
        );
        return { received: true };
      }
      if (!sebelumnya) {
        throw error;
      }
      this.logger.warn(
        `Webhook ${externalId} pernah diterima tapi belum pernah diterapkan, diproses ulang`,
      );
      event = sebelumnya;
    }

    const invoice = await this.cariTagihanDariGateway(data.order_id);
    if (!invoice) {
      await this.tandaiEvent(
        event,
        `Tagihan untuk order_id ${data.order_id ?? '(kosong)'} tidak ditemukan`,
      );
      return { received: true };
    }

    // Jalur cepat: menghindari membuka transaksi untuk event yang jelas tidak
    // mengubah apa pun. Keputusan yang MENGIKAT diambil ulang di dalam lock
    // (lihat terapkanKeputusan), karena pembacaan di sini tanpa lock dan bisa basi.
    const keputusan = putuskanEvent({
      eventType,
      statusTagihan: invoice.status,
      nominalDibayar: angkaAtauNull(data.amount),
      nominalTagihan: Number(invoice.totalAmount),
      waktuEvent: tanggalAtauNull(data.paid_at),
      waktuEventTerakhir: invoice.lastEventAt ?? null,
    });

    if (keputusan.aksi === 'abaikan') {
      // payment.completed yang diabaikan berarti uang kemungkinan sudah masuk
      // tapi tagihannya tidak bergerak. Ditandai supaya Superadmin melihatnya,
      // bukan hanya tercatat di baris event yang tidak ditampilkan di mana pun.
      if (eventType === 'payment.completed') {
        invoice.needsReview = true;
        this.em.persist(invoice);
      }
      await this.tandaiEvent(event, keputusan.alasan, invoice);
      return { received: true };
    }

    await this.terapkanKeputusan(event, invoice.id, eventType, data);
    return { received: true };
  }

  /**
   * Menerapkan keputusan event. Urutan lock: **pesanan dulu, lalu tagihan** —
   * sama dengan urutan yang dipakai penyelesaian sengketa, supaya keduanya tidak
   * saling deadlock.
   */
  private async terapkanKeputusan(
    event: PaymentWebhookEvent,
    invoiceId: string,
    eventType: string,
    data: NonNullable<PayloadWebhook['data']>,
  ) {
    await this.em.transactional(async (em) => {
      const takKunci = await em.findOneOrFail(OrderInvoice, { id: invoiceId });
      await em.findOne(
        Order,
        { id: takKunci.order.id },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      const invoice = await em.findOneOrFail(
        OrderInvoice,
        { id: invoiceId },
        { lockMode: LockMode.PESSIMISTIC_WRITE, populate: ['order'] },
      );

      const barisEvent = await em.findOneOrFail(PaymentWebhookEvent, {
        id: event.id,
      });
      // Dua kiriman identik yang datang hampir bersamaan bisa sama-sama melihat
      // processedAt masih kosong di luar lock. Yang kedua sampai di sini setelah
      // yang pertama commit, jadi diperiksa ulang di dalam lock -- tanpa ini
      // dapur menerima notifikasi "Tagihan lunas" dua kali.
      if (barisEvent.processedAt) {
        return;
      }

      // Keputusan diambil ulang terhadap keadaan tagihan yang sudah terkunci.
      // Keputusan di luar lock dihitung dari pembacaan tanpa lock, dan bisa sudah
      // basi -- misalnya Superadmin membatalkan tagihan di antara keduanya, yang
      // tanpa pemeriksaan ulang akan ditimpa menjadi lunas.
      const keputusan = putuskanEvent({
        eventType,
        statusTagihan: invoice.status,
        nominalDibayar: angkaAtauNull(data.amount),
        nominalTagihan: Number(invoice.totalAmount),
        waktuEvent: tanggalAtauNull(data.paid_at),
        waktuEventTerakhir: invoice.lastEventAt ?? null,
      });
      if (keputusan.aksi === 'abaikan') {
        barisEvent.invoice = em.getReference(OrderInvoice, invoice.id, {
          wrapped: true,
        });
        barisEvent.error = keputusan.alasan;
        barisEvent.processedAt = new Date();
        em.persist(barisEvent);
        return;
      }

      // Hanya maju kalau gateway benar-benar melaporkan waktunya. Memakai jam
      // server sebagai pengganti akan mencap event tanpa paid_at (failed/expired)
      // dengan waktu sekarang, lalu menolak payment.completed yang sah hanya
      // karena paid_at-nya lebih awal -- pembayaran diterima tapi tagihan tetap
      // menunggu pembayaran.
      invoice.lastEventAt =
        tanggalAtauNull(data.paid_at) ?? invoice.lastEventAt ?? null;

      if (keputusan.aksi === 'lunasi') {
        invoice.status = InvoiceStatus.LUNAS;
        invoice.paidAt = tanggalAtauNull(data.paid_at) ?? new Date();
        invoice.paidAmount = angkaAtauNull(data.amount);
        // Jangan menimpa dengan null: nilainya sudah tersimpan saat link
        // diterbitkan, dan menghapusnya membuat laporan melebih-lebihkan margin
        // platform sebesar seluruh biaya gateway.
        invoice.gatewayFee = angkaAtauNull(data.fee) ?? invoice.gatewayFee;
        invoice.netAmount = angkaAtauNull(data.net_amount) ?? invoice.netAmount;
        invoice.settledAt = tanggalAtauNull(data.settled_at);
        invoice.needsReview = keputusan.perluTinjau;

        // Kewajiban setoran TIDAK dicatat di sini. Dana ditahan platform sampai
        // barangnya benar-benar diterima: setoran lahir di transisi pesanan ke
        // `selesai`, dengan nilai yang diterima. Lihat create-setoran.util.ts.
        //
        // Yang dicatat di sini justru kebalikannya: tengkulak diberi tahu bahwa
        // pembayaran sudah masuk, karena itulah yang membukakan `ship()` untuknya.
        // Tanpa nominal apa pun -- biaya layanan dan total yang dibayar dapur bukan
        // informasi tengkulak.
        await this.notificationsService.notifyTengkulakPembayaran(
          em,
          invoice.order.getEntity(),
          TANPA_PELAKU,
          {
            type: NotificationType.PEMBAYARAN_DITERIMA,
            title: 'Pembayaran diterima',
            message: `Dapur sudah melunasi pembayaran pesanan ${invoice.order.getEntity().orderNumber}. Barang sudah bisa dikirim.`,
          },
        );

        await this.notificationsService.notifyTagihan(
          em,
          invoice.order.getEntity(),
          TANPA_PELAKU,
          {
            type: NotificationType.TAGIHAN_LUNAS,
            title: 'Tagihan lunas',
            message:
              `Tagihan ${invoice.invoiceNumber} sebesar ${this.rupiah(Number(invoice.totalAmount))} sudah diterima.` +
              (keputusan.perluTinjau
                ? ' Nominal yang dibayar berbeda dari tagihan, Superadmin akan meninjau.'
                : ''),
          },
        );
      } else {
        // Link QRIS mati. Tagihan tetap terutang supaya link baru bisa diterbitkan.
        invoice.gatewayPaymentId = null;
        invoice.paymentUrl = null;
        invoice.linkExpiresAt = null;
      }

      em.persist(invoice);

      barisEvent.invoice = em.getReference(OrderInvoice, invoice.id, {
        wrapped: true,
      });
      barisEvent.processedAt = new Date();
      em.persist(barisEvent);
    });
  }

  /**
   * `order_id` yang dikirim gateway berbentuk `INV-2610-001-1` (nomor tagihan plus
   * nomor percobaan link), jadi dicocokkan ke `gatewayOrderId` dulu. Fallback-nya
   * memotong sufiks `-N` untuk mencocokkan nomor tagihan, berguna kalau gateway
   * memantulkan nilai yang sedikit berbeda.
   */
  private async cariTagihanDariGateway(
    orderId: string | undefined,
  ): Promise<OrderInvoice | null> {
    if (!orderId) {
      return null;
    }
    const langsung = await this.em.findOne(
      OrderInvoice,
      { gatewayOrderId: orderId },
      { populate: ['order'] },
    );
    if (langsung) {
      return langsung;
    }
    const tanpaSufiks = orderId.replace(/-\d+$/, '');
    return this.em.findOne(
      OrderInvoice,
      { invoiceNumber: tanpaSufiks },
      { populate: ['order'] },
    );
  }

  private async tandaiEvent(
    event: PaymentWebhookEvent,
    alasan: string,
    invoice?: OrderInvoice,
  ) {
    event.error = alasan;
    event.processedAt = new Date();
    if (invoice) {
      event.invoice = this.em.getReference(OrderInvoice, invoice.id, {
        wrapped: true,
      });
    }
    await this.em.persist(event).flush();
    this.logger.log(`Webhook ${event.externalId}: ${alasan}`);
  }

  private isDapur(caller: AuthenticatedUser): boolean {
    return (
      caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
      caller.roles.includes(UserRole.KEPALA_DAPUR)
    );
  }

  private async findInvoiceOrFail(invoiceId: string): Promise<OrderInvoice> {
    const invoice = await this.em.findOne(
      OrderInvoice,
      { id: invoiceId },
      { populate: INVOICE_POPULATE },
    );
    if (!invoice) {
      throw new NotFoundException('Tagihan tidak ditemukan');
    }
    return invoice;
  }

  // Dapur yang bukan pemilik mendapat NotFound, bukan Forbidden: keberadaan tagihan
  // dapur lain bukan informasi yang perlu mereka ketahui.
  private async findMilikPemanggil(
    caller: AuthenticatedUser,
    invoiceId: string,
  ): Promise<OrderInvoice> {
    const invoice = await this.findInvoiceOrFail(invoiceId);
    if (this.isDapur(caller)) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      if (invoice.kitchen.id !== kitchen.id) {
        throw new NotFoundException('Tagihan tidak ditemukan');
      }
    }
    return invoice;
  }

  private rupiah(nilai: number): string {
    return `Rp ${nilai.toLocaleString('id-ID')}`;
  }

  private tanggal(nilai: Date): string {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeZone: 'Asia/Jakarta',
    }).format(nilai);
  }

  // Butuh order dan kitchen sudah di-populate.
  private toResponse(invoice: OrderInvoice) {
    const order = invoice.order.getEntity();
    const kitchen = invoice.kitchen.getEntity();
    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      orderId: order.id,
      orderNumber: order.orderNumber,
      kitchenId: kitchen.id,
      kitchenName: kitchen.name,
      // Nilai barang yang DIPESAN dan biaya layanan atasnya. Keduanya beku sejak
      // tagihan lahir; selisih ke nilai yang diterima jadi saldo kredit dapur.
      goodsAmount: Number(invoice.goodsAmount),
      feeAmount: Number(invoice.feeAmount),
      // Saldo kredit yang dipakai memotong tagihan ini.
      creditApplied: Number(invoice.creditApplied),
      // Yang benar-benar harus dibayar: goodsAmount + feeAmount - creditApplied.
      totalAmount: Number(invoice.totalAmount),
      dueAt: invoice.dueAt,
      paidAt: invoice.paidAt ?? null,
      paidAmount:
        invoice.paidAmount == null ? null : Number(invoice.paidAmount),
      // Biaya yang dipungut gateway dan sisanya yang masuk ke platform, apa adanya
      // dari Sumopod. Hanya terisi setelah link diterbitkan atau tagihan lunas.
      gatewayFee:
        invoice.gatewayFee == null ? null : Number(invoice.gatewayFee),
      netAmount: invoice.netAmount == null ? null : Number(invoice.netAmount),
      settledAt: invoice.settledAt ?? null,
      needsReview: invoice.needsReview,
      paymentUrl: invoice.paymentUrl ?? null,
      paymentCode: invoice.paymentCode ?? null,
      paymentCodeType: invoice.paymentCodeType ?? null,
      paymentChannelUsed: invoice.paymentChannelUsed ?? null,
      linkExpiresAt: invoice.linkExpiresAt ?? null,
      linkAttempt: invoice.linkAttempt,
      methodCode: invoice.methodCode,
      cancelReason: invoice.cancelReason ?? null,
      createdAt: invoice.createdAt,
      updatedAt: invoice.updatedAt,
    };
  }
}
