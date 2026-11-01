import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager, FilterQuery } from '@mikro-orm/core';
import { Notification } from './entities/notification.entity';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Order } from '@App/orders/entities/order.entity';
import { Product } from '@App/products/entities/product.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { User } from '@App/users/entities/user.entity';
import { NotificationType } from '@App/enum/notification-type.enum';
import { OrderStatus } from '@App/enum/order-status.enum';
import { ReceiptCondition } from '@App/enum/receipt-condition.enum';
import { DisputeParty } from '@App/enum/dispute-party.enum';
import { UserRole } from '@App/enum/role.enum';
import { UserStatus } from '@App/enum/user-status.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';

// Status pesanan -> jenis notifikasi. Penerimanya pihak lawan dari yang melakukan aksi.
const ORDER_EVENT: Record<
  OrderStatus,
  { type: NotificationType; to: 'tengkulak' | 'dapur' }
> = {
  [OrderStatus.MENUNGGU]: {
    type: NotificationType.PESANAN_BARU,
    to: 'tengkulak',
  },
  [OrderStatus.DIPROSES]: {
    type: NotificationType.PESANAN_DIPROSES,
    to: 'dapur',
  },
  [OrderStatus.DITOLAK]: {
    type: NotificationType.PESANAN_DITOLAK,
    to: 'dapur',
  },
  [OrderStatus.DIKIRIM]: {
    type: NotificationType.PESANAN_DIKIRIM,
    to: 'dapur',
  },
  [OrderStatus.SELESAI]: {
    type: NotificationType.PESANAN_SELESAI,
    to: 'tengkulak',
  },
};

interface OrderContext {
  order: Order;
  kitchen: Kitchen;
  tengkulak: Tengkulak;
  product: Product;
}

function formatDate(value: unknown): string {
  const iso =
    value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly em: EntityManager) {}

  async findAll(caller: AuthenticatedUser, dto: ListNotificationsDto) {
    const where: FilterQuery<Notification> = { recipient: caller.userId };
    if (dto.unreadOnly) {
      where.isRead = false;
    }

    const [items, total] = await this.em.findAndCount(Notification, where, {
      orderBy: { createdAt: 'desc' },
      limit: dto.limit,
      offset: (dto.page - 1) * dto.limit,
    });
    return {
      items: items.map((n) => this.serialize(n)),
      meta: {
        total,
        page: dto.page,
        limit: dto.limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / dto.limit),
      },
    };
  }

  async countUnread(caller: AuthenticatedUser) {
    const unread = await this.em.count(Notification, {
      recipient: caller.userId,
      isRead: false,
    });
    return { unread };
  }

  async markAsRead(caller: AuthenticatedUser, notificationId: string) {
    // Notifikasi milik user lain diperlakukan seperti tidak ada.
    const notification = await this.em.findOne(Notification, {
      id: notificationId,
      recipient: caller.userId,
    });
    if (!notification) {
      throw new NotFoundException('Notifikasi tidak ditemukan');
    }
    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await this.em.flush();
    }
    return this.serialize(notification);
  }

  async markAllAsRead(caller: AuthenticatedUser) {
    const updated = await this.em.nativeUpdate(
      Notification,
      { recipient: caller.userId, isRead: false },
      { isRead: true, readAt: new Date() },
    );
    return { updated };
  }

  // Dipanggil di dalam transaksi pesanan (em transaksi), jadi notifikasi ikut di-commit/rollback
  // bersama perubahan statusnya. Tidak flush, pemanggil yang flush.
  async notifyOrderStatus(
    em: EntityManager,
    order: Order,
    actorUserId: string,
  ): Promise<void> {
    const event = ORDER_EVENT[order.status as OrderStatus];
    const ctx = await this.loadOrderContext(em, order);

    const recipients =
      event.to === 'tengkulak'
        ? this.tengkulakUserIds(ctx.tengkulak)
        : this.kitchenUserIds(ctx.kitchen);

    const { title, message } = this.orderMessage(event.type, ctx);
    this.createFor(em, recipients, actorUserId, {
      type: event.type,
      title,
      message,
      order,
      product: ctx.product,
    });
  }

  // Stok produk habis karena pesanan: ingatkan tengkulak pemilik produk untuk menambah stok.
  async notifyStockEmpty(
    em: EntityManager,
    order: Order,
    actorUserId: string,
  ): Promise<void> {
    const ctx = await this.loadOrderContext(em, order);
    this.createFor(em, this.tengkulakUserIds(ctx.tengkulak), actorUserId, {
      type: NotificationType.STOK_HABIS,
      title: 'Stok produk habis',
      message: `Stok ${ctx.product.name} habis setelah pesanan ${order.orderNumber}. Tambah stok agar produk tetap bisa dipesan dapur.`,
      order,
      product: ctx.product,
    });
  }

  // Stok turun melewati batas minimum karena pesanan: peringatan dini sebelum benar-benar habis.
  async notifyStockLow(
    em: EntityManager,
    order: Order,
    actorUserId: string,
  ): Promise<void> {
    const ctx = await this.loadOrderContext(em, order);
    const symbol = ctx.product.satuan.getEntity().symbol;
    this.createFor(em, this.tengkulakUserIds(ctx.tengkulak), actorUserId, {
      type: NotificationType.STOK_MENIPIS,
      title: 'Stok produk menipis',
      message: `Stok ${ctx.product.name} tinggal ${ctx.product.stock} ${symbol} setelah pesanan ${order.orderNumber}, di bawah batas minimum ${ctx.product.lowStockThreshold} ${symbol}. Tambah stok sebelum habis.`,
      order,
      product: ctx.product,
    });
  }

  /**
   * Perkembangan tagihan pembayaran, selalu ke akun dapur (Kepala Dapur dan para
   * Akuntan Dapur) karena biaya layanan dibebankan ke dapur dan tagihannya milik
   * mereka. Tengkulak tidak pernah diberi tahu soal tagihan.
   *
   * Isi pesan disusun pemanggil karena nominal dan tenggatnya hanya diketahui di
   * sana. Sama seperti notifikasi lain: dipanggil di dalam transaksi, tidak flush.
   */
  async notifyTagihan(
    em: EntityManager,
    order: Order,
    actorUserId: string,
    content: { type: NotificationType; title: string; message: string },
  ): Promise<void> {
    const ctx = await this.loadOrderContext(em, order);
    this.createFor(em, this.kitchenUserIds(ctx.kitchen), actorUserId, {
      ...content,
      order,
      product: ctx.product,
    });
  }

  /**
   * Memberi tahu TENGKULAK bahwa pembayaran prabayar dapur sudah masuk sehingga barang
   * sudah boleh dikirim.
   *
   * Isi pesan disusun pemanggil, tapi dengan satu batasan keras: **tanpa nominal apa
   * pun**. Tengkulak tidak boleh melihat biaya layanan maupun total yang dibayar dapur,
   * dan tagihan prabayar memuat keduanya. Yang perlu ia ketahui hanya "sudah dibayar".
   *
   * Sama seperti notifikasi lain: dipanggil di dalam transaksi, tidak flush.
   */
  async notifyTengkulakPembayaran(
    em: EntityManager,
    order: Order,
    actorUserId: string,
    content: { type: NotificationType; title: string; message: string },
  ): Promise<void> {
    const ctx = await this.loadOrderContext(em, order);
    this.createFor(em, this.tengkulakUserIds(ctx.tengkulak), actorUserId, {
      ...content,
      order,
      product: ctx.product,
    });
  }

  // Perkembangan sengketa pesanan, untuk pihak yang disebut di `to`. Isi pesan disusun pemanggil.
  // Sama seperti notifikasi pesanan: dipanggil di dalam transaksi, tidak flush.
  async notifyDispute(
    em: EntityManager,
    order: Order,
    to: DisputeParty[],
    actorUserId: string,
    content: { type: NotificationType; title: string; message: string },
  ): Promise<void> {
    const ctx = await this.loadOrderContext(em, order);
    const recipients: string[] = [];
    if (to.includes(DisputeParty.DAPUR)) {
      recipients.push(...this.kitchenUserIds(ctx.kitchen));
    }
    if (to.includes(DisputeParty.TENGKULAK)) {
      recipients.push(...this.tengkulakUserIds(ctx.tengkulak));
    }
    if (to.includes(DisputeParty.SUPERADMIN)) {
      const admins = await em.find(User, {
        roles: { name: UserRole.ADMIN },
        status: UserStatus.AKTIF,
      });
      recipients.push(...admins.map((u) => u.id));
    }

    this.createFor(em, recipients, actorUserId, {
      ...content,
      order,
      product: ctx.product,
    });
  }

  private createFor(
    em: EntityManager,
    recipientIds: string[],
    actorUserId: string,
    data: {
      type: NotificationType;
      title: string;
      message: string;
      order: Order;
      product: Product;
    },
  ) {
    // Pelaku aksi tidak perlu diberi tahu aksinya sendiri.
    const unique = [...new Set(recipientIds)].filter(
      (id) => id !== actorUserId,
    );
    for (const userId of unique) {
      em.persist(
        em.create(Notification, {
          recipient: em.getReference(User, userId),
          type: data.type,
          title: data.title,
          message: data.message,
          order: data.order,
          product: data.product,
          isRead: false,
          readAt: null,
        }),
      );
    }
  }

  private async loadOrderContext(
    em: EntityManager,
    order: Order,
  ): Promise<OrderContext> {
    const [kitchen, tengkulak, product] = await Promise.all([
      em.findOneOrFail(
        Kitchen,
        { id: order.kitchen.id },
        { populate: ['akuntanDapur'] },
      ),
      em.findOneOrFail(Tengkulak, { id: order.tengkulak.id }),
      em.findOneOrFail(
        Product,
        { id: order.product.id },
        { populate: ['satuan'] },
      ),
    ]);
    return { order, kitchen, tengkulak, product };
  }

  // Tengkulak tanpa akun login tidak menerima notifikasi.
  private tengkulakUserIds(tengkulak: Tengkulak): string[] {
    return tengkulak.user ? [tengkulak.user.id] : [];
  }

  // Semua akun dapur: Kepala Dapur dan para Akuntan Dapur.
  private kitchenUserIds(kitchen: Kitchen): string[] {
    return [
      kitchen.kepalaDapur.id,
      ...kitchen.akuntanDapur.getItems().map((u) => u.id),
    ];
  }

  private orderMessage(
    type: NotificationType,
    { order, kitchen, tengkulak, product }: OrderContext,
  ): { title: string; message: string } {
    const item = product.name;
    const no = order.orderNumber;

    switch (type) {
      case NotificationType.PESANAN_BARU:
        return {
          title: 'Pesanan baru',
          message: `${kitchen.name} memesan ${order.quantity} ${product.satuan.getEntity().symbol} ${item} (${no}) untuk dikirim ${formatDate(order.deliveryDate)}. Segera terima atau tolak pesanan.`,
        };
      case NotificationType.PESANAN_DIPROSES:
        return {
          title: 'Pesanan diterima tengkulak',
          message: `${tengkulak.name} menerima pesanan ${no} (${item}) dan sedang memprosesnya.`,
        };
      case NotificationType.PESANAN_DITOLAK:
        return {
          title: 'Pesanan ditolak',
          message: `${tengkulak.name} menolak pesanan ${no} (${item}).${order.rejectionReason ? ` Alasan: ${order.rejectionReason}` : ''}`,
        };
      case NotificationType.PESANAN_DIKIRIM:
        return {
          title: 'Pesanan sedang dikirim',
          message: `Pesanan ${no} (${item}) sedang dikirim oleh ${tengkulak.name}. Konfirmasi penerimaan setelah barang sampai.`,
        };
      case NotificationType.PESANAN_SELESAI:
        return {
          title: 'Pesanan selesai',
          message:
            order.receiptCondition === ReceiptCondition.TIDAK_SESUAI
              ? `${kitchen.name} menerima pesanan ${no} (${item}) dengan catatan tidak sesuai: diterima ${order.receivedQuantity} dari ${order.quantity}.${order.receiptNote ? ` Catatan: ${order.receiptNote}` : ''}`
              : `${kitchen.name} mengonfirmasi pesanan ${no} (${item}) sudah diterima sesuai pesanan.`,
        };
      default:
        return {
          title: 'Aktivitas pesanan',
          message: `Pesanan ${no} diperbarui.`,
        };
    }
  }

  private serialize(notification: Notification) {
    return {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      orderId: notification.order?.id ?? null,
      productId: notification.product?.id ?? null,
      isRead: notification.isRead,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
    };
  }
}
