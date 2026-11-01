import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { SetoranStatus } from '@App/enum/setoran-status.enum';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { User } from '@App/users/entities/user.entity';
import { OrderInvoice } from './order-invoice.entity';

// Catatan kewajiban setoran ke tengkulak, lahir saat PESANAN SELESAI -- bukan saat
// tagihan lunas. Dapur membayar di muka, tapi dana ditahan platform sampai barangnya
// benar-benar diterima: platform tidak boleh berutang ke tengkulak atas barang yang
// belum sampai, dan nilai yang disetor harus nilai yang DITERIMA, bukan yang dipesan.
//
// Tidak ada integrasi payout: Superadmin menarik dana dari dashboard Sumopod lalu
// mentransfer ke tengkulak sendiri, dan menandai barisnya di sini.
export const SetoranTengkulak = defineEntity({
  name: 'SetoranTengkulak',
  tableName: 'setoran_tengkulak',
  extends: BaseEntity,
  indexes: [
    { properties: ['status', 'createdAt'] },
    { properties: ['tengkulak', 'status'] },
  ],
  properties: (p) => ({
    // Unique: satu tagihan lunas menghasilkan tepat satu kewajiban setoran.
    // Inilah yang membuat pencatatannya idempoten kalau webhook lolos dedupe.
    invoice: () =>
      p.manyToOne(OrderInvoice).unique().deleteRule('cascade').ref(),
    tengkulak: () => p.manyToOne(Tengkulak).ref(),
    // Nilai barang yang DITERIMA saja, bukan total tagihan: biaya layanan milik platform.
    // Masih bisa turun kalau sengketa dikoreksi setelah pesanan selesai, tapi hanya
    // selama statusnya menunggu -- lihat needsReview.
    amount: p.decimal('number').precision(15).scale(2),
    status: p.enum(() => SetoranStatus).default(SetoranStatus.MENUNGGU),
    // Ditandai kalau koreksi sengketa menurunkan nilai barang SETELAH uangnya ditransfer.
    // Uang yang sudah keluar tidak bisa ditarik lewat sistem, jadi yang bisa dilakukan
    // hanya memanggil Superadmin untuk menagihnya ke tengkulak di luar sistem.
    needsReview: p.boolean().default(false),
    settledAt: p.datetime().nullable(),
    settledBy: () => p.manyToOne(User).nullable().deleteRule('set null').ref(),
    note: p.text().nullable(),
  }),
});

export type SetoranTengkulak = InferEntity<typeof SetoranTengkulak>;
