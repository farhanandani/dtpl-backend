import type { Product } from './entities/product.entity';

// Stok di bawah batas minimum yang diatur tengkulak; produk tanpa batas tidak pernah dianggap menipis.
export const isLowStock = (
  product: Pick<Product, 'stock' | 'lowStockThreshold'>,
) =>
  product.lowStockThreshold != null &&
  product.stock < product.lowStockThreshold;
