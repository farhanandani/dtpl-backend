import {
  hitungBiayaLayanan,
  TarifBiayaLayanan,
} from '@App/biaya-layanan/biaya-layanan.util';

// Sengaja tanpa impor entity Order atau @mikro-orm/core, supaya bisa diuji unit.
// Tipe di bawah adalah bentuk minimum yang dibutuhkan, dan cocok dengan entity Order.

export type PesananNilai = {
  quantity: number;
  unitPrice: number | string;
  totalPrice: number | string;
  correctionAmount: number | string;
};

export type PesananBiaya = PesananNilai &
  TarifBiayaLayanan & {
    feeAmount: number;
    feeChargedAt: Date | null | undefined;
  };

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Nilai pesanan seperti saat dipesan. Setelah pesanan selesai, totalPrice berisi
 * nilai yang benar-benar diterima, jadi angka asli ini hanya bisa diturunkan dari
 * jumlah pesanan x harga satuan.
 */
export function nilaiPesanan(order: PesananNilai): number {
  return round2(Number(order.unitPrice) * order.quantity);
}

/**
 * Nilai akhir pesanan: totalPrice (sudah mengikuti jumlah diterima begitu pesanan
 * selesai) dikurangi koreksi dari sengketa. Definisi yang sama dipakai laporan,
 * dashboard, batas koreksi sengketa, dan dasar perhitungan biaya layanan.
 */
export function nilaiAkhirPesanan(order: PesananNilai): number {
  return Math.max(
    0,
    round2(Number(order.totalPrice) - Number(order.correctionAmount)),
  );
}

/**
 * Dipanggil saat dapur mengonfirmasi penerimaan (dikirim -> selesai). Nilai pesanan
 * dikunci ke jumlah yang benar-benar diterima, supaya seluruh pembaca nilai akhir
 * ikut benar tanpa rumus tambahan.
 *
 * Koreksi sengketa boleh diambil saat pesanan masih "dikirim", dan batasnya waktu itu
 * adalah nilai yang dipesan. Kalau barang kemudian diterima kurang, koreksi lama bisa
 * melebihi nilai yang diterima, jadi dipangkas di sini supaya nilai akhir tidak negatif
 * dan kekurangan tidak terpotong dua kali.
 */
export function terapkanPenerimaan(
  order: PesananNilai,
  receivedQuantity: number,
): { koreksiDipangkas: number } {
  order.totalPrice = round2(Number(order.unitPrice) * receivedQuantity);
  const koreksiLama = Number(order.correctionAmount);
  const koreksiBaru = Math.min(koreksiLama, Number(order.totalPrice));
  order.correctionAmount = koreksiBaru;
  return { koreksiDipangkas: round2(koreksiLama - koreksiBaru) };
}

/**
 * Membebankan biaya layanan saat tengkulak MENERIMA pesanan (menunggu -> diproses),
 * memakai tarif yang dibekukan pada pesanan. Tidak pernah mencari aturan lagi:
 * perubahan aturan tidak boleh mengubah pesanan yang sudah ada.
 *
 * `feeChargedAt` dicap di sini dan tidak pernah digeser sesudahnya -- ia yang menjadi
 * dasar periode laporan pendapatan. Perhitungan ulang setelah penerimaan atau sengketa
 * memakai `hitungUlangBiayaLayanan`, yang sengaja tidak menyentuh cap waktunya.
 */
export function terapkanBiayaLayanan(
  order: PesananBiaya,
  now: Date = new Date(),
): void {
  order.feeAmount = hitungBiayaLayanan(nilaiAkhirPesanan(order), order);
  order.feeChargedAt ??= now;
}

/**
 * Menghitung ulang biaya setelah penerimaan atau sengketa mengubah nilai pesanan.
 *
 * Waktu pembebanan sengaja TIDAK digeser, supaya pendapatan tetap tercatat pada periode
 * pesanan itu ditagihkan. Menggesernya akan memindahkan pendapatan ke periode lain
 * setiap kali sebuah sengketa diputus, termasuk ke periode yang laporannya sudah ditutup.
 */
export function hitungUlangBiayaLayanan(order: PesananBiaya): void {
  order.feeAmount = hitungBiayaLayanan(nilaiAkhirPesanan(order), order);
}
