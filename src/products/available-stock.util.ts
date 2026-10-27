import type { Product } from './entities/product.entity';

// Yang bisa dipesan dapur: jumlah di katalog kalau diatur, selain itu seluruh stok.
export const availableStock = (
  product: Pick<Product, 'stock' | 'catalogStock'>,
) => product.catalogStock ?? product.stock;
