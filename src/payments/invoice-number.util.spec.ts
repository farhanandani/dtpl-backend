import { nomorTagihanDariPesanan, gatewayOrderId } from './invoice-number.util';

describe('nomorTagihanDariPesanan', () => {
  it('menurunkan nomor tagihan dari nomor pesanan', () => {
    expect(nomorTagihanDariPesanan('PO-2610-001')).toBe('INV-2610-001');
    expect(nomorTagihanDariPesanan('PO-2701-042')).toBe('INV-2701-042');
  });

  it('menolak nomor pesanan yang tidak berpola PO-YYMM-NNN', () => {
    expect(() => nomorTagihanDariPesanan('INV-2610-001')).toThrow();
    expect(() => nomorTagihanDariPesanan('PO-2610')).toThrow();
    expect(() => nomorTagihanDariPesanan('')).toThrow();
  });
});

describe('gatewayOrderId', () => {
  it('menyertakan nomor percobaan supaya link bisa diterbitkan ulang', () => {
    expect(gatewayOrderId('INV-2610-001', 1)).toBe('INV-2610-001-1');
    expect(gatewayOrderId('INV-2610-001', 2)).toBe('INV-2610-001-2');
  });
});
