import { InvoiceStatus } from '@App/enum/invoice-status.enum';

// Sengaja tanpa impor entity atau @mikro-orm/core supaya bisa diuji unit: MikroORM 7
// berformat ESM murni sementara jest di repo ini berjalan CommonJS. Tipe di bawah adalah
// bentuk minimum yang dibutuhkan, dan cocok dengan entity KitchenCreditEntry.

export type EntriKreditRingkas = {
  // Kolom decimal MySQL bisa kembali sebagai string.
  amount: number | string;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Saldo kredit dapur = jumlah seluruh entri. Entri masuk bertanda positif, entri yang
 * terpakai bertanda negatif, jadi tidak ada cabang: satu penjumlahan.
 */
export function saldoKredit(entries: EntriKreditRingkas[]): number {
  return round2(entries.reduce((total, e) => total + Number(e.amount), 0));
}

/**
 * Berapa saldo kredit yang dipakai memotong satu tagihan.
 *
 * Di-cap pada nilai tagihan: kredit tidak boleh membuat tagihan negatif, dan sisanya
 * tetap di buku besar untuk pesanan berikutnya. Saldo negatif (mestinya tidak terjadi,
 * tapi bisa kalau penyesuaian manual kebablasan) diperlakukan sebagai nol, bukan sebagai
 * tambahan tagihan -- menaikkan tagihan pesanan lain bukan cara menagih kelebihan kredit.
 */
export function potonganKredit(saldo: number, nilaiTagihan: number): number {
  return round2(Math.min(Math.max(saldo, 0), Math.max(nilaiTagihan, 0)));
}

/**
 * Tagihan yang tidak perlu melewati gateway sama sekali.
 *
 * Terjadi saat kredit menutup seluruh tagihan, atau saat nilainya memang nol (pesanan
 * berharga nol tanpa biaya layanan). Keduanya WAJIB ditandai lunas: `bolehTagihkan()`
 * menolak menerbitkan link untuk nominal nol, jadi tanpa ini pesanannya terkunci --
 * tidak bisa dibayar, dan karena itu tidak bisa dikirim.
 */
export function tagihanLangsungLunas(totalAmount: number): boolean {
  return totalAmount <= 0;
}

/**
 * Berapa kredit yang masih harus diberikan ke dapur atas satu pesanan.
 *
 * Dihitung dari SELISIH antara yang sudah ditagihkan dan yang seharusnya ditanggung,
 * lalu dikurangi kredit yang sudah pernah diberikan atas pesanan yang sama. Bentuk ini
 * yang membuatnya aman dipanggil berkali-kali dari dua jalur berbeda -- penerimaan
 * kurang di `complete()` dan koreksi sengketa di `resolve()` -- dalam urutan apa pun,
 * tanpa kekurangan yang sama dikredit dua kali.
 *
 * Tidak pernah negatif. Kredit yang sudah diberikan tidak pernah ditarik kembali: satu
 * kasusnya adalah pemangkasan koreksi oleh `terapkanPenerimaan` (koreksi sengketa lebih
 * besar dari nilai yang akhirnya diterima), dan di situ platform memilih menanggung
 * selisihnya daripada membuat saldo dapur minus atas sesuatu yang sudah terpakai.
 */
export function kreditRekonsiliasi(args: {
  // Yang sudah ditagihkan ke dapur: goodsAmount + feeAmount tagihan (sebelum potongan
  // kredit -- potongan bukan pengurangan kewajiban, ia pembayaran dengan cara lain).
  ditagihkan: number;
  // Yang seharusnya ditanggung dapur sekarang: nilai akhir pesanan + biaya layanan terkini.
  seharusnya: number;
  // Jumlah entri kredit MASUK yang sudah pernah dicatat untuk pesanan ini.
  sudahDikredit: number;
}): number {
  const selisih = args.ditagihkan - args.seharusnya - args.sudahDikredit;
  return Math.max(0, round2(selisih));
}

export type TagihanPrabayarHitung = {
  // Bruto sebelum potongan: inilah yang DITAGIHKAN ke dapur. Potongan kredit adalah
  // cara membayarnya, bukan pengurangan kewajibannya.
  bruto: number;
  creditApplied: number;
  totalAmount: number;
  lunasTanpaGateway: boolean;
  // Cara bayar yang dicatat di tagihan. 'NIHIL' memisahkan tagihan yang nilainya memang
  // nol dari tagihan yang tertutup kredit -- keduanya lunas tanpa gateway, tapi hanya
  // yang kedua mengurangi saldo dapur.
  methodCode: 'QRIS' | 'KREDIT' | 'NIHIL';
};

/**
 * Seluruh aritmetika uang tagihan prabayar, dalam satu fungsi murni.
 *
 * Dipisah dari `buatTagihanPesanan` justru karena bagian inilah yang perlu bisa diuji:
 * sisanya di sana adalah `em.create` dan penguncian baris, yang tidak bisa disentuh jest
 * di repo ini.
 */
export function hitungTagihanPrabayar(args: {
  // Nilai barang yang DIPESAN: quantity x unitPrice.
  goodsAmount: number;
  feeAmount: number;
  saldoKredit: number;
}): TagihanPrabayarHitung {
  const bruto = round2(args.goodsAmount + args.feeAmount);
  const creditApplied = potonganKredit(args.saldoKredit, bruto);
  const totalAmount = round2(bruto - creditApplied);
  const lunasTanpaGateway = tagihanLangsungLunas(totalAmount);
  return {
    bruto,
    creditApplied,
    totalAmount,
    lunasTanpaGateway,
    methodCode: !lunasTanpaGateway
      ? 'QRIS'
      : creditApplied > 0
        ? 'KREDIT'
        : 'NIHIL',
  };
}

/**
 * Apakah tengkulak sudah boleh mengirim barang.
 *
 * Inti alur prabayar: hanya tagihan LUNAS yang membuka `ship()`. `null` berarti pesanan
 * tidak punya tagihan sama sekali -- mustahil untuk pesanan yang lahir setelah perubahan
 * ini, tapi mungkin untuk pesanan lama, dan jawabannya tetap tidak boleh.
 */
export function bolehKirim(statusTagihan: InvoiceStatus | null): boolean {
  return statusTagihan === InvoiceStatus.LUNAS;
}

export const ALASAN_BELUM_BISA_KIRIM =
  'Dapur belum melunasi pembayaran, pesanan belum bisa dikirim.';
