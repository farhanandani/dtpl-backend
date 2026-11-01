import { BiayaLayananScope } from '@App/enum/biaya-layanan-scope.enum';
import { BiayaLayananType } from '@App/enum/biaya-layanan-type.enum';

// Berkas ini sengaja tidak mengimpor entity atau @mikro-orm/core supaya bisa diuji unit:
// MikroORM 7 berformat ESM murni, sementara jest di repo ini berjalan sebagai CommonJS.

// Tarif yang dibekukan pada pesanan. Dibaca apa adanya, tidak pernah dicari ulang.
// Kolom decimal MySQL bisa kembali sebagai string, jadi value menerima keduanya.
// null/undefined keduanya diterima: properti nullable MikroORM bertipe T | null | undefined.
export type TarifBiayaLayanan = {
  feeType: BiayaLayananType | null | undefined;
  feeValue: number | string | null | undefined;
  // Biaya minimum per transaksi. Platform menyerap biaya gateway (QRIS 0,7% + Rp 300),
  // jadi tanpa batas bawah ini pesanan di bawah sekitar Rp 16.830 membuat margin negatif.
  feeMinimum?: number | string | null;
};

// Bentuk minimum aturan yang dibutuhkan untuk pemilihan. Service yang memetakan entity ke sini.
export type KandidatAturan = {
  id: string;
  scope: BiayaLayananScope;
  kitchenId: string | null;
  calculationType: BiayaLayananType;
  value: number;
  minimumFee: number;
  isActive: boolean;
  createdAt: Date;
};

export type AturanInput = {
  scope: BiayaLayananScope;
  kitchenId?: string | null;
  calculationType: BiayaLayananType;
  value: number;
  minimumFee?: number;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Aturan aktif milik dapur tertentu mengalahkan aturan aktif untuk semua dapur.
 * Kalau ada lebih dari satu aturan aktif pada sasaran yang sama (mestinya ditolak
 * service, tapi bisa lolos karena balapan), yang terbaru dipakai supaya harga
 * tidak berubah-ubah antar permintaan.
 */
export function pilihAturan(
  kandidat: KandidatAturan[],
  kitchenId: string,
): KandidatAturan | null {
  const terbaru = (rules: KandidatAturan[]) =>
    rules.length === 0
      ? null
      : rules.reduce((a, b) =>
          b.createdAt.getTime() >= a.createdAt.getTime() ? b : a,
        );

  const aktif = kandidat.filter((r) => r.isActive);
  const khusus = terbaru(
    aktif.filter(
      (r) =>
        r.scope === BiayaLayananScope.DAPUR_TERTENTU &&
        r.kitchenId === kitchenId,
    ),
  );
  if (khusus) {
    return khusus;
  }
  return terbaru(
    aktif.filter((r) => r.scope === BiayaLayananScope.SEMUA_DAPUR),
  );
}

/**
 * Biaya layanan dari nilai barang (di luar ongkos kirim; saat ini pesanan belum
 * punya komponen ongkos kirim, jadi nilai barang adalah seluruh nilai pesanan).
 * Hasil dibulatkan ke rupiah bulat karena QRIS hanya menerima nominal rupiah utuh,
 * dan tidak pernah melebihi nilai barangnya sendiri (relevan untuk tarif tetap
 * pada pesanan bernilai kecil).
 */
export function hitungBiayaLayanan(
  nilaiBarang: number,
  tarif: TarifBiayaLayanan,
): number {
  if (tarif.feeType == null || tarif.feeValue == null) {
    return 0;
  }
  const value = Number(tarif.feeValue);
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  if (!Number.isFinite(nilaiBarang) || nilaiBarang <= 0) {
    return 0;
  }
  const biaya =
    tarif.feeType === BiayaLayananType.PERSENTASE
      ? (nilaiBarang * value) / 100
      : value;
  const minimum =
    tarif.feeMinimum == null ? 0 : Math.max(0, Number(tarif.feeMinimum));
  // Minimum diterapkan dulu, lalu di-cap pada nilai barang: pesanan yang nilainya
  // bahkan lebih kecil dari biaya minimum tidak boleh ditagih melebihi barangnya.
  return Math.min(
    Math.max(Math.round(biaya), Math.round(minimum)),
    Math.floor(nilaiBarang),
  );
}

/**
 * Harga per satuan yang ditampilkan ke dapur di katalog: harga jual tengkulak yang
 * sudah ditambah biaya layanan, supaya dapur tidak terkejut saat membayar.
 *
 * Hanya berlaku untuk tarif persentase. Tarif tetap adalah nominal per transaksi, bukan
 * per satuan, jadi tidak bisa dibakar ke harga satuan — harga dikembalikan apa adanya
 * dan biayanya tetap ditambahkan sekali di tingkat pesanan.
 *
 * Catatan penting: jangan pakai angka ini untuk menghitung total pesanan. Biaya layanan
 * dihitung sekali dari total nilai barang, sedangkan angka ini sudah dibulatkan per
 * satuan — mengalikannya dengan jumlah akan berbeda dari tagihan sebenarnya.
 */
export function hargaKatalogDenganBiaya(
  basePrice: number | string,
  tarif: TarifBiayaLayanan,
): number {
  const harga = Number(basePrice);
  if (!Number.isFinite(harga) || harga <= 0) {
    return 0;
  }
  if (tarif.feeType !== BiayaLayananType.PERSENTASE || tarif.feeValue == null) {
    return round2(harga);
  }
  const persen = Number(tarif.feeValue);
  if (!Number.isFinite(persen) || persen <= 0) {
    return round2(harga);
  }
  return Math.round(harga * (1 + persen / 100));
}

/**
 * Memeriksa bentuk aturan. Mengembalikan pesan untuk pengguna, atau null kalau sah.
 * Dipakai baik saat membuat maupun mengubah aturan (setelah partial digabung).
 */
export function validasiAturan(input: AturanInput): string | null {
  if (input.scope === BiayaLayananScope.DAPUR_TERTENTU && !input.kitchenId) {
    return 'Aturan untuk dapur tertentu wajib memilih dapur';
  }
  if (input.scope === BiayaLayananScope.SEMUA_DAPUR && input.kitchenId) {
    return 'Aturan untuk semua dapur tidak boleh terikat ke satu dapur';
  }
  if (!Number.isFinite(input.value)) {
    return 'Nilai biaya layanan harus angka';
  }
  if (round2(input.value) !== input.value) {
    return 'Nilai biaya layanan maksimal 2 angka desimal';
  }
  if (input.minimumFee !== undefined) {
    if (!Number.isFinite(input.minimumFee) || input.minimumFee < 0) {
      return 'Biaya minimum tidak boleh negatif';
    }
    if (round2(input.minimumFee) !== input.minimumFee) {
      return 'Biaya minimum maksimal 2 angka desimal';
    }
  }
  if (input.calculationType === BiayaLayananType.PERSENTASE) {
    if (input.value <= 0) {
      return 'Persentase biaya layanan harus lebih dari 0';
    }
    if (input.value > 100) {
      return 'Persentase biaya layanan tidak boleh lebih dari 100';
    }
    return null;
  }
  if (input.value <= 0) {
    return 'Nilai tetap biaya layanan harus lebih dari 0';
  }
  return null;
}
