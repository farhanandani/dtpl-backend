import { SetoranStatus } from '@App/enum/setoran-status.enum';

// Sengaja tanpa impor entity atau @mikro-orm/core supaya bisa diuji unit.

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export type PenyesuaianSetoran = {
  // Nominal yang harus tersimpan setelah penyesuaian.
  amountBaru: number;
  // Butuh tinjauan Superadmin: uangnya sudah keluar padahal nilai sahnya turun.
  perluTinjau: boolean;
  // Berapa yang disetor melebihi nilai barang yang sah. 0 kalau tidak ada kelebihan.
  kelebihan: number;
};

/**
 * Menyesuaikan kewajiban setoran setelah koreksi sengketa menurunkan nilai barang.
 *
 * Platform tidak boleh menyetor lebih dari nilai barang yang sah. Dua keadaan:
 *
 * - Masih `menunggu`: nominalnya tinggal diturunkan, tidak ada uang yang bergerak.
 * - Sudah `sudah_ditransfer`: uangnya sudah keluar dan sistem ini tidak punya jalur
 *   tarik-kembali. Nominalnya DIBIARKAN apa adanya -- menurunkannya akan membuat
 *   laporan mengaku menyetor lebih sedikit dari yang benar-benar ditransfer -- dan
 *   barisnya ditandai supaya Superadmin menagih kelebihannya di luar sistem.
 *
 * Kenaikan nilai tidak pernah terjadi: koreksi sengketa hanya menambah
 * `correctionAmount`, jadi nilai barang yang sah hanya bisa turun. Kalau toh naik
 * (penyesuaian manual), setoran tidak diutak-utik.
 */
export function penyesuaianSetoran(args: {
  status: SetoranStatus;
  amount: number | string;
  nilaiBarangSah: number;
}): PenyesuaianSetoran {
  const amount = Number(args.amount);
  const kelebihan = round2(amount - Math.max(0, args.nilaiBarangSah));
  if (kelebihan <= 0) {
    return { amountBaru: round2(amount), perluTinjau: false, kelebihan: 0 };
  }
  if (args.status === SetoranStatus.SUDAH_DITRANSFER) {
    return { amountBaru: round2(amount), perluTinjau: true, kelebihan };
  }
  return {
    amountBaru: round2(Math.max(0, args.nilaiBarangSah)),
    perluTinjau: false,
    kelebihan,
  };
}
