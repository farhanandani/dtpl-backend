import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { BiayaLayananScope } from '@App/enum/biaya-layanan-scope.enum';
import { BiayaLayananType } from '@App/enum/biaya-layanan-type.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';

export const BiayaLayananRule = defineEntity({
  name: 'BiayaLayananRule',
  tableName: 'biaya_layanan_rule',
  extends: BaseEntity,
  indexes: [
    { properties: ['scope', 'isActive'] },
    { properties: ['kitchen', 'isActive'] },
  ],
  properties: (p) => ({
    name: p.string(),
    scope: p.enum(() => BiayaLayananScope),
    // null untuk aturan semua dapur; wajib terisi untuk aturan dapur tertentu.
    kitchen: () => p.manyToOne(Kitchen).nullable().deleteRule('cascade').ref(),
    calculationType: p.enum(() => BiayaLayananType),
    // Persen (0 < value <= 100) untuk persentase, rupiah per transaksi untuk tetap.
    value: p.decimal('number').precision(15).scale(2),
    // Batas bawah biaya per transaksi, dalam rupiah. Platform menyerap biaya gateway
    // (QRIS 0,7% + Rp 300), jadi tanpa ini pesanan kecil membuat margin negatif.
    minimumFee: p.decimal('number').precision(15).scale(2).default(0),
    isActive: p.boolean().default(true),
    description: p.text().nullable(),
  }),
});

export type BiayaLayananRule = InferEntity<typeof BiayaLayananRule>;
