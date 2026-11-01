import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { KitchenCreditType } from '@App/enum/kitchen-credit-type.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Order } from '@App/orders/entities/order.entity';
import { OrderInvoice } from './order-invoice.entity';

// Buku besar kredit dapur: beralur entri, bukan satu kolom saldo.
//
// Alasannya bukan selera. Saldo sebagai kolom tunggal tidak bisa menjawab "kredit ini
// datang dari mana" saat dapur menyanggah angkanya, dan setiap penulisannya adalah
// read-modify-write yang harus dikunci. Entri hanya pernah DISISIPKAN, jadi tidak ada
// baris yang diperebutkan dua transaksi -- yang perlu dikunci cuma baris dapur, dan
// hanya di satu tempat (saat kredit dipakai memotong tagihan).
//
// Saldo = SUM(amount). Tidak pernah dicache.
export const KitchenCreditEntry = defineEntity({
  name: 'KitchenCreditEntry',
  tableName: 'kitchen_credit_entry',
  extends: BaseEntity,
  indexes: [
    { properties: ['kitchen', 'createdAt'] },
    { properties: ['order'] },
  ],
  properties: (p) => ({
    kitchen: () => p.manyToOne(Kitchen).deleteRule('cascade').ref(),
    // Pesanan yang menjadi sebab entri ini: pesanan yang barangnya kurang/dikoreksi
    // untuk entri masuk, atau pesanan yang tagihannya dipotong untuk entri keluar.
    // Nullable supaya penyesuaian manual Superadmin tetap mungkin tanpa pesanan.
    order: () => p.manyToOne(Order).nullable().deleteRule('set null').ref(),
    // Tagihan yang dipotong. Hanya terisi untuk entri `potong_tagihan`.
    invoice: () =>
      p.manyToOne(OrderInvoice).nullable().deleteRule('set null').ref(),
    // Bertanda: positif kredit masuk, negatif kredit terpakai. Lihat komentar enum.
    amount: p.decimal('number').precision(15).scale(2),
    type: p.enum(() => KitchenCreditType),
    note: p.text().nullable(),
  }),
});

export type KitchenCreditEntry = InferEntity<typeof KitchenCreditEntry>;
