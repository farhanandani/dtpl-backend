import { EntityManager } from '@mikro-orm/core';
import { Order } from '@App/orders/entities/order.entity';
import { OrderInvoice } from './entities/order-invoice.entity';
import { SetoranTengkulak } from './entities/setoran-tengkulak.entity';
import { penyesuaianSetoran } from './setoran-adjust.util';

/**
 * Mencatat kewajiban platform meneruskan nilai barang ke tengkulak.
 *
 * Dipanggil di transaksi yang sama dengan transisi pesanan ke `selesai` -- BUKAN saat
 * tagihan lunas. Dapur membayar di muka, tapi dana ditahan platform sampai barangnya
 * benar-benar diterima: platform tidak boleh berutang ke tengkulak atas barang yang
 * belum sampai.
 *
 * Konsekuensinya, pesanan yang sudah dibayar tapi tidak pernah diselesaikan (mis.
 * ditahan selamanya di `dikirim` karena dapur tidak pernah mengonfirmasi penerimaan)
 * TIDAK menghasilkan setoran. Itu disengaja -- uangnya tetap di platform dan terlihat
 * di laporan sebagai tagihan lunas tanpa setoran -- dan tidak ada mekanisme otomatis
 * yang membebaskannya; penyelesaiannya lewat sengketa atau campur tangan Superadmin.
 *
 * Idempoten lewat unique `invoice_id`: event yang entah bagaimana lolos dedupe tetap
 * tidak bisa menyisipkan dua baris.
 *
 * `amount` diminta eksplisit, bukan dibaca dari `invoice.goodsAmount`: nilai tagihan
 * beku di jumlah yang DIPESAN, sementara yang berhak disetor adalah nilai yang
 * DITERIMA. Biaya layanan tidak pernah ikut -- itu pendapatan platform.
 *
 * Mengembalikan `null` kalau tidak ada yang perlu ditransfer (nilai barang 0, mis.
 * pesanan yang diterima nol unit) atau barisnya sudah ada.
 */
export async function catatSetoran(
  em: EntityManager,
  invoice: OrderInvoice,
  order: Order,
  amount: number,
): Promise<SetoranTengkulak | null> {
  if (amount <= 0) {
    return null;
  }

  const sudahAda = await em.count(SetoranTengkulak, { invoice: invoice.id });
  if (sudahAda > 0) {
    return null;
  }

  const setoran = em.create(SetoranTengkulak, {
    invoice,
    tengkulak: order.tengkulak,
    amount,
  });
  em.persist(setoran);
  return setoran;
}

/**
 * Menyesuaikan setoran yang sudah tercatat setelah koreksi sengketa menurunkan nilai
 * barang. Lihat `penyesuaianSetoran` untuk aturannya.
 *
 * Mengembalikan `null` kalau pesanan belum selesai sehingga belum punya setoran, atau
 * kalau tidak ada yang perlu disesuaikan.
 */
export async function selaraskanSetoran(
  em: EntityManager,
  invoice: OrderInvoice,
  nilaiBarangSah: number,
): Promise<{ kelebihan: number; perluTinjau: boolean } | null> {
  const setoran = await em.findOne(SetoranTengkulak, { invoice: invoice.id });
  if (!setoran) {
    return null;
  }

  const hasil = penyesuaianSetoran({
    status: setoran.status,
    amount: setoran.amount,
    nilaiBarangSah,
  });
  if (hasil.kelebihan <= 0) {
    return null;
  }

  setoran.amount = hasil.amountBaru;
  setoran.needsReview = hasil.perluTinjau;
  setoran.note = [
    setoran.note,
    hasil.perluTinjau
      ? `Koreksi sengketa menurunkan nilai barang ke ${nilaiBarangSah} setelah dana ditransfer; kelebihan ${hasil.kelebihan} perlu ditagih ke tengkulak.`
      : `Disesuaikan ke ${hasil.amountBaru} karena koreksi sengketa menurunkan nilai barang.`,
  ]
    .filter(Boolean)
    .join(' ');
  em.persist(setoran);

  return { kelebihan: hasil.kelebihan, perluTinjau: hasil.perluTinjau };
}
