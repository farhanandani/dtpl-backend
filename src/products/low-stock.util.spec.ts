import { isLowStock } from './low-stock.util';

describe('isLowStock', () => {
  it('produk tanpa batas minimum tidak pernah menipis', () => {
    expect(isLowStock({ stock: 0, lowStockThreshold: null })).toBe(false);
  });

  it('menipis hanya kalau stok di bawah batas', () => {
    expect(isLowStock({ stock: 4, lowStockThreshold: 5 })).toBe(true);
    expect(isLowStock({ stock: 5, lowStockThreshold: 5 })).toBe(false);
  });
});
