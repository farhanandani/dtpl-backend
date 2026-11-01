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

/** Host yang tak berguna sebagai tujuan redirect: tidak terjangkau dari luar server. */
const HOST_LOKAL: readonly string[] = [
  'localhost',
  '127.0.0.1',
  '::1',
  '0.0.0.0',
];

/**
 * Menyaring satu success/cancel return URL sebelum dikirim ke gateway.
 *
 * Validator `redirecturl` Sumopod menolak apa pun yang bukan https dengan 400
 * INVALID_REQUEST, dan kode pemanggil menerjemahkan kegagalan gateway menjadi
 * 503 — sehingga satu `http://` di env membuat SELURUH penerbitan link mati
 * dengan pesan "coba lagi nanti" yang tidak akan pernah membaik.
 *
 * Kedua field ini opsional di gateway: kalau dibuang, default dari dashboard
 * Sumopod yang dipakai. Jadi menjatuhkan nilai yang cacat jauh lebih baik
 * daripada meneruskannya — dapur tetap dapat QRIS, hanya redirect-nya yang
 * kembali ke bawaan dashboard.
 *
 * Mengembalikan `undefined`, bukan string kosong: `JSON.stringify` membuang
 * properti bernilai `undefined`, sementara `''` tetap terkirim dan ikut ditolak.
 */
export function sanitizeRedirectUrl(
  nilai: string | undefined,
): string | undefined {
  // \r ikut dipangkas: berkas env bergaya Windows atau kolom teks di CI sering
  // menyisakannya, dan satu karakter itu saja sudah membuat gateway menolak.
  const bersih = nilai?.trim();
  if (!bersih) {
    return undefined;
  }

  let url: URL;
  try {
    url = new URL(bersih);
  } catch {
    return undefined;
  }

  if (url.protocol !== 'https:') {
    return undefined;
  }
  if (HOST_LOKAL.includes(url.hostname)) {
    return undefined;
  }

  return bersih;
}
