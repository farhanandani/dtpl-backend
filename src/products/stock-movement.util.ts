import { EntityManager } from '@mikro-orm/core';
import { StockMovementType } from '@App/enum/stock-movement-type.enum';
import { Product } from './entities/product.entity';
import { StockMovement } from './entities/stock-movement.entity';

// Catat perubahan stok ke riwayat. Panggil SETELAH product.stock diubah, di EntityManager /
// transaksi yang sama supaya stok dan riwayatnya selalu konsisten. Tidak flush.
export function recordStockMovement(
  em: EntityManager,
  product: Product,
  data: {
    type: StockMovementType;
    quantity: number;
    note?: string | null;
    orderId?: string;
    createdById?: string;
  },
) {
  em.persist(
    em.create(StockMovement, {
      product,
      type: data.type,
      quantity: data.quantity,
      stockAfter: product.stock,
      note: data.note ?? null,
      order: data.orderId ?? null,
      createdBy: data.createdById ?? null,
    }),
  );
}
