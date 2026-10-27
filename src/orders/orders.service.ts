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
import { availableStock } from '@App/products/available-stock.util';
import { isLowStock } from '@App/products/low-stock.util';
import { StockMovementType } from '@App/enum/stock-movement-type.enum';

const ORDER_POPULATE = ['kitchen', 'tengkulak', 'product', 'product.satuan'] as const;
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
  ) {}

  // Dapur melihat pesanan dapurnya, tengkulak melihat pesanan masuk untuknya. Terbaru dulu.
  async findAll(
    caller: AuthenticatedUser,
    { page, limit, view, status }: OrdersQueryDto,
  ) {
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
      where.status = statuses && !statuses.includes(status) ? { $in: [] } : status;
    } else if (statuses) {
      where.status = { $in: statuses };
    }

    const [[orders, total], summary] = await Promise.all([
      this.em.findAndCount(Order, where, {
        populate: ORDER_POPULATE,
        // Riwayat diurutkan dari yang terakhir selesai/ditolak.
        orderBy: view === 'riwayat' ? { updatedAt: 'desc' } : { createdAt: 'desc' },
        limit,
        offset: (page - 1) * limit,
      }),
      this.summarize(scope),
    ]);
    return {
      items: orders.map((o) => this.serialize(o)),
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
    const rows: { status: OrderStatus; count: number | string; total: number | string }[] =
      await this.em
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
      if (row.status === OrderStatus.SELESAI) completedValue = Number(row.total);
    }
    return { counts, completedValue };
  }

  async create(caller: AuthenticatedUser, dto: CreateOrderDto) {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);

    if (dto.deliveryDate < todayInJakarta()) {
      throw new BadRequestException('Tanggal kirim tidak boleh sebelum hari ini');
    }

    // Nomor pesanan bisa bentrok kalau dua pesanan dibuat bersamaan, jadi dicoba ulang.
    for (let attempt = 1; ; attempt++) {
      try {
        const orderId = await this.em.transactional((em) =>
          this.createInTransaction(em, caller, kitchen.id, dto),
        );
        return this.serialize(await this.findOrderOrFail(orderId));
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

  accept(caller: AuthenticatedUser, orderId: string) {
    return this.transition(caller, orderId, {
      by: 'tengkulak',
      from: OrderStatus.MENUNGGU,
      to: OrderStatus.DIPROSES,
    });
  }

  reject(caller: AuthenticatedUser, orderId: string, dto: RejectOrderDto) {
    return this.transition(caller, orderId, {
      by: 'tengkulak',
      from: OrderStatus.MENUNGGU,
      to: OrderStatus.DITOLAK,
      apply: async (order, em) => {
        order.rejectionReason = dto.reason;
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

  ship(caller: AuthenticatedUser, orderId: string) {
    return this.transition(caller, orderId, {
      by: 'tengkulak',
      from: OrderStatus.DIPROSES,
      to: OrderStatus.DIKIRIM,
    });
  }

  complete(caller: AuthenticatedUser, orderId: string, dto: CompleteOrderDto) {
    return this.transition(caller, orderId, {
      by: 'dapur',
      from: OrderStatus.DIKIRIM,
      to: OrderStatus.SELESAI,
      apply: async (order) => {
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
      },
      logNote: (order) =>
        `Diterima ${order.receivedQuantity} dari ${order.quantity}, ` +
        (order.receiptCondition === ReceiptCondition.SESUAI
          ? 'sesuai'
          : `tidak sesuai: ${order.receiptNote}`),
    });
  }

  private async createInTransaction(
    em: EntityManager,
    caller: AuthenticatedUser,
    kitchenId: string,
    dto: CreateOrderDto,
  ): Promise<string> {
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
    const order = em.create(Order, {
      orderNumber: await this.nextOrderNumber(em),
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
    await this.notificationsService.notifyOrderStatus(
      em,
      order,
      caller.userId,
    );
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
      await this.notificationsService.notifyStockLow(
        em,
        order,
        caller.userId,
      );
    }
    await em.flush();

    return order.id;
  }

  // Dapur pemilik dan tengkulak penyedia saja yang boleh melihat.
  async findOne(caller: AuthenticatedUser, orderId: string) {
    const order = await this.findOrderOrFail(orderId);
    const isDapur =
      caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
      caller.roles.includes(UserRole.KEPALA_DAPUR);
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
    return {
      ...this.serialize(order),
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

  // Format PO-YYMM-NNN, urut per bulan.
  private async nextOrderNumber(em: EntityManager): Promise<string> {
    const [year, month] = todayInJakarta().split('-');
    const prefix = `PO-${year.slice(2)}${month}-`;

    const last = await em.findOne(
      Order,
      { orderNumber: { $like: `${prefix}%` } },
      { orderBy: { orderNumber: 'desc' } },
    );
    const next = last ? parseInt(last.orderNumber.slice(prefix.length), 10) + 1 : 1;
    return `${prefix}${String(next).padStart(3, '0')}`;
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

    return this.serialize(await this.findOrderOrFail(orderId));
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
  private serialize(order: Order) {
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
      totalPrice: order.totalPrice,
      // Koreksi dari sengketa; nilai akhir yang dihitung di laporan dan dashboard.
      correctionAmount: order.correctionAmount,
      finalPrice:
        Math.round(
          (Number(order.totalPrice) - Number(order.correctionAmount)) * 100,
        ) / 100,
      deliveryDate:
        deliveryDate instanceof Date
          ? deliveryDate.toISOString().slice(0, 10)
          : String(deliveryDate),
      note: order.note,
      rejectionReason: order.rejectionReason,
      receivedQuantity: order.receivedQuantity ?? null,
      receiptCondition: order.receiptCondition ?? null,
      receiptNote: order.receiptNote ?? null,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }
}
