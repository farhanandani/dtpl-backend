import { EntityManager, LockMode } from '@mikro-orm/core';
import { KitchenCreditType } from '@App/enum/kitchen-credit-type.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Order } from '@App/orders/entities/order.entity';
import { nilaiAkhirPesanan } from '@App/orders/order-fee.util';
import { KitchenCreditEntry } from './entities/kitchen-credit-entry.entity';
import { OrderInvoice } from './entities/order-invoice.entity';
import { kreditRekonsiliasi, saldoKredit } from './kredit.util';

/**
 * Buku besar kredit dapur: pembungkus `em` di atas fungsi murni `kredit.util.ts`.
 *
 * Berbentuk util yang menerima `em` (seperti `requireCallerKitchen` dan
 * `recordStockMovement`) supaya OrdersModule dan DisputesModule tidak perlu mengimpor
 * PaymentsModule -- keduanya akan membuat siklus modul.
 *
 * Semua fungsi di sini **tidak flush**: pemanggil yang flush, supaya entri kredit ikut
 * commit/rollback bersama transisi pesanan atau putusan sengketa yang memicunya.
 */

/**
 * Mengunci baris dapur sebelum saldonya dibaca untuk dipakai.
 *
 * WAJIB dipanggil sebelum `saldoKreditDapur` kalau saldonya akan DIPAKAI. Tanpa ini dua
 * pesanan yang diterima bersamaan sama-sama melihat saldo penuh dan memakai kredit yang
 * sama dua kali. Yang dikunci adalah baris dapur, bukan baris-baris buku besar:
 * `SUM()` atas tabel yang terus bertambah butuh gap lock yang jauh lebih luas, sementara
 * satu baris dapur sudah cukup -- buku besar hanya pernah disisipkan, tidak diubah.
 *
 * Urutan lock global: **sengketa -> pesanan -> dapur -> tagihan**.
 */
export async function kunciDapurUntukKredit(
  em: EntityManager,
  kitchenId: string,
): Promise<void> {
  await em.findOne(
    Kitchen,
    { id: kitchenId },
    { lockMode: LockMode.PESSIMISTIC_WRITE },
  );
}

export async function saldoKreditDapur(
  em: EntityManager,
  kitchenId: string,
): Promise<number> {
  // Sengaja TANPA `fields: ['amount']`: entity yang dimuat separuh masuk identity map
  // dan bisa dikembalikan apa adanya ke pembacaan penuh berikutnya di transaksi yang
  // sama. Buku besar per dapur kecil, jadi memuat barisnya utuh lebih murah daripada
  // kelas bug itu.
  const entries = await em.find(KitchenCreditEntry, { kitchen: kitchenId });
  return saldoKredit(entries);
}

export function catatKredit(
  em: EntityManager,
  data: {
    kitchenId: string;
    amount: number;
    type: KitchenCreditType;
    note: string;
    order?: Order | null;
    invoice?: OrderInvoice | null;
  },
): KitchenCreditEntry {
  const entry = em.create(KitchenCreditEntry, {
    kitchen: em.getReference(Kitchen, data.kitchenId, { wrapped: true }),
    order: data.order ?? null,
    invoice: data.invoice ?? null,
    amount: data.amount,
    type: data.type,
    note: data.note,
  });
  em.persist(entry);
  return entry;
}

// Total kredit MASUK yang sudah pernah dicatat untuk satu pesanan. Entri `potong_tagihan`
// bernilai negatif tidak ikut: ia pemakaian kredit, bukan pemberian.
async function kreditMasukPesanan(
  em: EntityManager,
  orderId: string,
): Promise<number> {
  const entries = await em.find(KitchenCreditEntry, {
    order: orderId,
    amount: { $gt: 0 },
  });
  return saldoKredit(entries);
}

/**
 * Menyelaraskan kredit dapur dengan selisih antara yang sudah ditagihkan di muka dan
 * yang seharusnya ditanggung sekarang.
 *
 * Dipanggil dari dua jalur -- penerimaan kurang di `complete()` dan koreksi sengketa di
 * `resolve()` -- dan aman dalam urutan apa pun berkali-kali: `kreditRekonsiliasi`
 * mengurangi kredit yang sudah pernah diberikan atas pesanan yang sama.
 *
 * Tagihannya sendiri TIDAK disentuh. Nilai tagihan prabayar beku sejak lahir.
 *
 * Mengembalikan nominal kredit baru yang dicatat (0 kalau tidak ada).
 */
export async function selaraskanKreditPesanan(
  em: EntityManager,
  order: Order,
  invoice: OrderInvoice,
  type: KitchenCreditType,
  note: string,
): Promise<number> {
  const ditagihkan =
    Math.round(
      (Number(invoice.goodsAmount) + Number(invoice.feeAmount)) * 100,
    ) / 100;
  const seharusnya =
    Math.round((nilaiAkhirPesanan(order) + Number(order.feeAmount)) * 100) /
    100;
  const sudahDikredit = await kreditMasukPesanan(em, order.id);

  const kredit = kreditRekonsiliasi({ ditagihkan, seharusnya, sudahDikredit });
  if (kredit <= 0) {
    return 0;
  }

  catatKredit(em, {
    kitchenId: order.kitchen.id,
    amount: kredit,
    type,
    note,
    order,
    invoice,
  });
  return kredit;
}
