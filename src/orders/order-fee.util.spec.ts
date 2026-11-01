import { BiayaLayananType } from '@App/enum/biaya-layanan-type.enum';
import {
  hitungUlangBiayaLayanan,
  nilaiAkhirPesanan,
  nilaiPesanan,
  PesananBiaya,
  terapkanBiayaLayanan,
  terapkanPenerimaan,
} from './order-fee.util';

// Pesan 20 x Rp 50.000 = Rp 1.000.000, tarif 2,5%.
function pesanan(overrides: Partial<PesananBiaya> = {}): PesananBiaya {
  return {
    quantity: 20,
    unitPrice: 50_000,
    totalPrice: 1_000_000,
    correctionAmount: 0,
    feeType: BiayaLayananType.PERSENTASE,
    feeValue: 2.5,
    feeAmount: 0,
    feeChargedAt: null,
    ...overrides,
  };
}

describe('nilaiPesanan', () => {
  it('nilai seperti saat dipesan tetap bisa diturunkan setelah pesanan selesai', () => {
    const order = pesanan();
    terapkanPenerimaan(order, 18);
    expect(order.totalPrice).toBe(900_000);
    expect(nilaiPesanan(order)).toBe(1_000_000);
  });
});

describe('nilaiAkhirPesanan', () => {
  it('nilai akhir adalah nilai pesanan dikurangi koreksi sengketa', () => {
    expect(nilaiAkhirPesanan(pesanan({ correctionAmount: 100_000 }))).toBe(
      900_000,
    );
  });

  it('tidak pernah negatif', () => {
    expect(nilaiAkhirPesanan(pesanan({ correctionAmount: 1_500_000 }))).toBe(0);
  });

  it('desimal dari MySQL yang berbentuk string tetap terbaca', () => {
    expect(
      nilaiAkhirPesanan(
        pesanan({ totalPrice: '1000000.00', correctionAmount: '100000.00' }),
      ),
    ).toBe(900_000);
  });
});

describe('terapkanPenerimaan', () => {
  it('nilai pesanan dikunci ke jumlah yang benar-benar diterima', () => {
    const order = pesanan();
    terapkanPenerimaan(order, 18);
    expect(order.totalPrice).toBe(900_000);
  });

  it('jumlah diterima sama dengan pesanan tidak mengubah nilai', () => {
    const order = pesanan();
    terapkanPenerimaan(order, 20);
    expect(order.totalPrice).toBe(1_000_000);
  });

  it('jumlah diterima nol membuat nilai pesanan nol', () => {
    const order = pesanan();
    terapkanPenerimaan(order, 0);
    expect(order.totalPrice).toBe(0);
  });

  it('koreksi sengketa yang melebihi nilai diterima dipangkas, bukan dipotong dua kali', () => {
    // Koreksi Rp 100.000 diambil saat pesanan masih dikirim, lalu barang diterima 15 dari 20.
    const order = pesanan({ correctionAmount: 100_000 });
    const { koreksiDipangkas } = terapkanPenerimaan(order, 15);
    expect(order.totalPrice).toBe(750_000);
    expect(order.correctionAmount).toBe(100_000);
    expect(koreksiDipangkas).toBe(0);
    expect(nilaiAkhirPesanan(order)).toBe(650_000);
  });

  it('koreksi yang lebih besar dari nilai diterima dipangkas sampai nol', () => {
    const order = pesanan({ correctionAmount: 900_000 });
    const { koreksiDipangkas } = terapkanPenerimaan(order, 10);
    expect(order.totalPrice).toBe(500_000);
    expect(order.correctionAmount).toBe(500_000);
    expect(koreksiDipangkas).toBe(400_000);
    expect(nilaiAkhirPesanan(order)).toBe(0);
  });
});

describe('terapkanBiayaLayanan', () => {
  const now = new Date('2026-10-31T03:00:00Z');

  it('biaya mengikuti jumlah diterima', () => {
    const order = pesanan();
    terapkanPenerimaan(order, 18);
    terapkanBiayaLayanan(order, now);
    // 2,5% dari Rp 900.000
    expect(order.feeAmount).toBe(22_500);
    expect(order.feeChargedAt).toBe(now);
  });

  it('pesanan tanpa aturan biaya tidak dikenai biaya', () => {
    const order = pesanan({ feeType: null, feeValue: null });
    terapkanPenerimaan(order, 20);
    terapkanBiayaLayanan(order, now);
    expect(order.feeAmount).toBe(0);
  });

  it('jumlah diterima nol berarti biaya nol', () => {
    const order = pesanan();
    terapkanPenerimaan(order, 0);
    terapkanBiayaLayanan(order, now);
    expect(order.feeAmount).toBe(0);
  });

  it('memakai tarif yang dibekukan pada pesanan, bukan tarif terbaru', () => {
    // Tarif pesanan 1%, aturan di sistem sudah berubah jadi 5% — pesanan ini tetap 1%.
    const order = pesanan({ feeValue: 1 });
    terapkanPenerimaan(order, 20);
    terapkanBiayaLayanan(order, now);
    expect(order.feeAmount).toBe(10_000);
  });
});

describe('hitungUlangBiayaLayanan', () => {
  const now = new Date('2026-10-31T03:00:00Z');

  it('biaya turun setelah sengketa mengoreksi nilai, waktu pembebanan tidak bergeser', () => {
    const order = pesanan();
    terapkanPenerimaan(order, 20);
    terapkanBiayaLayanan(order, now);
    expect(order.feeAmount).toBe(25_000);

    order.correctionAmount = 200_000;
    hitungUlangBiayaLayanan(order);
    // 2,5% dari Rp 800.000
    expect(order.feeAmount).toBe(20_000);
    expect(order.feeChargedAt).toBe(now);
  });

  it('koreksi yang menghapus seluruh nilai menghapus biaya', () => {
    const order = pesanan();
    terapkanPenerimaan(order, 20);
    terapkanBiayaLayanan(order, now);

    order.correctionAmount = 1_000_000;
    hitungUlangBiayaLayanan(order);
    expect(order.feeAmount).toBe(0);
  });
});
