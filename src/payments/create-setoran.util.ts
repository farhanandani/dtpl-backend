import { EntityManager } from '@mikro-orm/core';
import { Order } from '@App/orders/entities/order.entity';
import { OrderInvoice } from './entities/order-invoice.entity';
import { SetoranTengkulak } from './entities/setoran-tengkulak.entity';

/**
 * Mencatat kewajiban platform meneruskan nilai barang ke tengkulak.
 *
 * Dipanggil di transaksi yang sama dengan penulisan status LUNAS, supaya tidak ada
 * tagihan lunas tanpa catatan kewajibannya. Idempoten lewat unique `invoice_id`:
 * event yang entah bagaimana lolos dedupe tetap tidak bisa menyisipkan dua baris.
 *
 * Nilainya `goodsAmount`, bukan `totalAmount` — biaya layanan adalah pendapatan
 * platform, bukan hak tengkulak. Angka itu sudah beku sejak link diterbitkan, jadi
 * kebal terhadap perubahan apa pun setelahnya.
 *
 * Mengembalikan `null` kalau tidak ada yang perlu ditransfer (nilai barang 0, mis.
 * pesanan yang diterima nol unit).
 */
export async function catatSetoran(
  em: EntityManager,
  invoice: OrderInvoice,
  order: Order,
): Promise<SetoranTengkulak | null> {
  const amount = Number(invoice.goodsAmount);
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
