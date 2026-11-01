import { InvoiceStatus } from '../enum/invoice-status.enum';

export type TagihanRingkas = {
  id: string;
  status: InvoiceStatus;
  dueAt: Date;
  totalAmount: number;
};

/**
 * Mengidentifikasi tagihan yang tertunggak.
 * Tertunggak = status MENUNGGU_PEMBAYARAN dan dueAt < now
 *
 * Tagihan DITAHAN tidak pernah tertunggak karena dapur tidak bisa membayarnya
 * selama sengketa berjalan, jadi memblokir mereka karenanya tidak adil.
 */
export function tagihanTertunggak<T extends TagihanRingkas>(
  tagihan: T[],
  now: Date,
): T[] {
  return tagihan.filter(
    (t) =>
      t.status === InvoiceStatus.MENUNGGU_PEMBAYARAN &&
      t.dueAt < now &&
      // Tagihan bernilai 0 bukan utang, dan justru TIDAK BISA dibayar:
      // bolehTagihkan() menolak menerbitkan link untuknya. Kalau ia ikut
      // memblokir, dapur terkunci tanpa jalan keluar selain pembatalan
      // Superadmin. Terjadi saat pesanan diterima 0 unit, atau saat koreksi
      // sengketa menihilkan nilai barang sebelum link diterbitkan.
      t.totalAmount > 0,
  );
}

/**
 * Menentukan apakah link pembayaran boleh diterbitkan untuk status tertentu.
 * Hanya MENUNGGU_PEMBAYARAN yang boleh diterbitkan link.
 */
export function bolehTerbitkanLink(status: InvoiceStatus): boolean {
  return status === InvoiceStatus.MENUNGGU_PEMBAYARAN;
}

/**
 * Menentukan apakah tagihan boleh dikirim ke gateway pembayaran.
 * Syarat:
 * 1. Status harus MENUNGGU_PEMBAYARAN
 * 2. Nominal harus positif (> 0)
 * Gateway tidak boleh pernah dikirimi nominal 0, dan tagihan bernilai 0 tidak perlu dibayar.
 */
export function bolehTagihkan(
  status: InvoiceStatus,
  totalAmount: number,
): boolean {
  return bolehTerbitkanLink(status) && totalAmount > 0;
}

/**
 * Menentukan apakah nilai tagihan sudah beku.
 * Nilai beku begitu link pernah diterbitkan (linkAttempt > 0),
 * karena QRIS yang sudah terbit tidak bisa dicabut dan nilainya tidak bisa berubah.
 */
/**
 * Apakah tagihan yang ditahan sudah boleh dibayar.
 *
 * Tagihan ditahan selama masih ada sengketa yang belum selesai pada pesanannya.
 * `sengketaBelumSelesai` **tidak boleh menghitung sengketa yang sedang diselesaikan
 * saat ini** — kalau ikut dihitung, tagihan tidak akan pernah lepas dari ditahan.
 *
 * Sengaja berupa fungsi murni dengan hitungan sebagai argumen, bukan query di dalam
 * sendiri: justru kesalahan menghitung diri sendiri itu yang perlu bisa diuji.
 */
export function tagihanJadiBisaDibayar(
  status: InvoiceStatus,
  sengketaBelumSelesai: number,
): boolean {
  return status === InvoiceStatus.DITAHAN && sengketaBelumSelesai === 0;
}

export function nilaiTagihanBeku(linkAttempt: number): boolean {
  return linkAttempt > 0;
}
