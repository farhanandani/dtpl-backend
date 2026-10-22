import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { StockMovementType } from '@App/enum/stock-movement-type.enum';
import { Order } from '@App/orders/entities/order.entity';
import { User } from '@App/users/entities/user.entity';
import { Product } from './product.entity';

// Satu baris per perubahan stok. Ditulis di transaksi yang sama dengan perubahan product.stock.
export const StockMovement = defineEntity({
  name: 'StockMovement',
  tableName: 'stock_movement',
  extends: BaseEntity,
  properties: (p) => ({
    product: () => p.manyToOne(Product).deleteRule('cascade').ref(),
    type: p.enum(() => StockMovementType),
    // Positif = stok bertambah, negatif = stok berkurang.
    quantity: p.integer(),
    stockAfter: p.integer(),
    note: p.string().nullable(),
    order: () => p.manyToOne(Order).nullable().deleteRule('set null').ref(),
    createdBy: () => p.manyToOne(User).nullable().deleteRule('set null').ref(),
    // Presisi milidetik untuk urutan riwayat; created_at bawaan cuma presisi detik.
    recordedAt: p
      .datetime(3)
      .onCreate(() => new Date())
      .index(),
  }),
});

export type StockMovement = InferEntity<typeof StockMovement>;
