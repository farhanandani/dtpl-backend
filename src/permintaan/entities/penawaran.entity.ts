import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { PenawaranStatus } from '@App/enum/penawaran-status.enum';
import { Product } from '@App/products/entities/product.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { Permintaan } from './permintaan.entity';

// Penawaran tengkulak atas permintaan dapur (SCM#38). Satu tengkulak hanya punya satu penawaran
// berstatus diajukan per permintaan; aturan ini dijaga di service dengan mengunci baris permintaan.
export const Penawaran = defineEntity({
  name: 'Penawaran',
  tableName: 'penawaran',
  extends: BaseEntity,
  properties: (p) => ({
    permintaan: () => p.manyToOne(Permintaan).ref(),
    tengkulak: () => p.manyToOne(Tengkulak).ref(),
    // Produk tengkulak yang ditawarkan; satuannya sama dengan satuan permintaan.
    product: () => p.manyToOne(Product).ref(),
    status: p
      .enum(() => PenawaranStatus)
      .default(PenawaranStatus.DIAJUKAN)
      .index(),
    // Boleh sebagian dari jumlah permintaan.
    quantity: p.integer(),
    unitPrice: p.decimal('number').precision(15).scale(2),
    estimatedDeliveryDate: p.date(),
    note: p.text().nullable(),
  }),
});

export type Penawaran = InferEntity<typeof Penawaran>;
