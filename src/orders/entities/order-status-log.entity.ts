import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { OrderStatus } from '@App/enum/order-status.enum';
import { User } from '@App/users/entities/user.entity';
import { Order } from './order.entity';

// Satu baris per perubahan status pesanan (termasuk saat dibuat). Ditulis di transaksi yang sama dengan perubahan status.
export const OrderStatusLog = defineEntity({
  name: 'OrderStatusLog',
  tableName: 'order_status_log',
  extends: BaseEntity,
  properties: (p) => ({
    order: () => p.manyToOne(Order).deleteRule('cascade').ref(),
    status: p.enum(() => OrderStatus),
    // Mis. alasan penolakan.
    note: p.text().nullable(),
    changedBy: () => p.manyToOne(User).nullable().deleteRule('set null').ref(),
    // Presisi milidetik supaya urutan perubahan yang berdekatan tetap benar.
    changedAt: p
      .datetime(3)
      .onCreate(() => new Date())
      .index(),
  }),
});

export type OrderStatusLog = InferEntity<typeof OrderStatusLog>;
