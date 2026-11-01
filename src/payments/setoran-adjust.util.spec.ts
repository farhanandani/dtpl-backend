import { SetoranStatus } from '../enum/setoran-status.enum';
import { penyesuaianSetoran } from './setoran-adjust.util';

describe('penyesuaianSetoran', () => {
  it('nilai barang tidak turun berarti setoran tidak disentuh', () => {
    expect(
      penyesuaianSetoran({
        status: SetoranStatus.MENUNGGU,
        amount: 900_000,
        nilaiBarangSah: 900_000,
      }),
    ).toEqual({ amountBaru: 900_000, perluTinjau: false, kelebihan: 0 });
  });

  it('setoran yang masih menunggu diturunkan ke nilai barang yang sah', () => {
    expect(
      penyesuaianSetoran({
        status: SetoranStatus.MENUNGGU,
        amount: 900_000,
        nilaiBarangSah: 750_000,
      }),
    ).toEqual({ amountBaru: 750_000, perluTinjau: false, kelebihan: 150_000 });
  });

  it('setoran yang sudah ditransfer tidak diturunkan, tapi ditandai perlu tinjauan', () => {
    // Uang sudah keluar. Menurunkan nominalnya membuat laporan mengaku menyetor
    // lebih sedikit dari yang benar-benar ditransfer.
    expect(
      penyesuaianSetoran({
        status: SetoranStatus.SUDAH_DITRANSFER,
        amount: 900_000,
        nilaiBarangSah: 750_000,
      }),
    ).toEqual({ amountBaru: 900_000, perluTinjau: true, kelebihan: 150_000 });
  });

  it('koreksi yang menihilkan nilai barang membuat setoran menunggu jadi nol', () => {
    expect(
      penyesuaianSetoran({
        status: SetoranStatus.MENUNGGU,
        amount: 900_000,
        nilaiBarangSah: 0,
      }),
    ).toEqual({ amountBaru: 0, perluTinjau: false, kelebihan: 900_000 });
  });

  it('nilai barang negatif diperlakukan sebagai nol', () => {
    expect(
      penyesuaianSetoran({
        status: SetoranStatus.MENUNGGU,
        amount: 900_000,
        nilaiBarangSah: -5_000,
      }).amountBaru,
    ).toBe(0);
  });

  it('nilai dari MySQL yang berupa string tetap terbandingkan sebagai angka', () => {
    expect(
      penyesuaianSetoran({
        status: SetoranStatus.MENUNGGU,
        amount: '900000.00',
        nilaiBarangSah: 750_000,
      }),
    ).toEqual({ amountBaru: 750_000, perluTinjau: false, kelebihan: 150_000 });
  });

  it('nilai barang naik tidak pernah menaikkan setoran', () => {
    expect(
      penyesuaianSetoran({
        status: SetoranStatus.MENUNGGU,
        amount: 750_000,
        nilaiBarangSah: 900_000,
      }),
    ).toEqual({ amountBaru: 750_000, perluTinjau: false, kelebihan: 0 });
  });
});
