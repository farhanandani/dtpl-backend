// Dokumentasi Sumopod: expires_in_hours bersifat opsional, bawaannya 24 jam, dan
// maksimum yang diizinkan juga 24 jam. Nilai di luar itu ditolak gateway.
export const MAKS_EXPIRES_IN_HOURS = 24;

/**
 * Membatasi masa berlaku link pembayaran ke rentang yang diterima gateway.
 *
 * Nilai yang tidak masuk akal (nol, negatif, bukan angka, atau kurang dari satu
 * jam penuh) dikembalikan ke bawaan 24 jam alih-alih diteruskan apa adanya:
 * salah konfigurasi env tidak boleh membuat setiap penerbitan link gagal.
 */
export function clampExpiresInHours(jam: number | undefined): number {
  if (jam === undefined || !Number.isFinite(jam)) {
    return MAKS_EXPIRES_IN_HOURS;
  }
  const utuh = Math.floor(jam);
  if (utuh < 1) {
    return MAKS_EXPIRES_IN_HOURS;
  }
  return Math.min(utuh, MAKS_EXPIRES_IN_HOURS);
}
