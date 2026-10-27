import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { NotificationType } from '@App/enum/notification-type.enum';
import { Order } from '@App/orders/entities/order.entity';
import { Product } from '@App/products/entities/product.entity';
import { User } from '@App/users/entities/user.entity';

// Satu baris per penerima. Isi pesan disimpan saat dibuat supaya tidak berubah
// kalau nama dapur/produk diganti belakangan.
export const Notification = defineEntity({
  name: 'Notification',
  tableName: 'notification',
  extends: BaseEntity,
  indexes: [{ properties: ['recipient', 'isRead', 'createdAt'] }],
  properties: (p) => ({
    recipient: () => p.manyToOne(User).deleteRule('cascade').ref(),
    type: p.enum(() => NotificationType),
    title: p.string(),
    message: p.text(),
    order: () => p.manyToOne(Order).nullable().deleteRule('set null').ref(),
    product: () => p.manyToOne(Product).nullable().deleteRule('set null').ref(),
    isRead: p.boolean().default(false),
    readAt: p.datetime().nullable(),
  }),
});

export type Notification = InferEntity<typeof Notification>;
