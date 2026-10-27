import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { PermintaanStatus } from '@App/enum/permintaan-status.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { MasterKategori } from '@App/master-kategori/entities/master-kategori.entity';
import { MasterSatuan } from '@App/master-satuan/entities/master-satuan.entity';
import { User } from '@App/users/entities/user.entity';

// Permintaan kebutuhan bahan pangan yang dibuka dapur sebagai open tender (SCM#37).
// Tidak terikat ke produk atau tengkulak tertentu; semua tengkulak boleh menawar (SCM#38).
export const Permintaan = defineEntity({
  name: 'Permintaan',
  tableName: 'permintaan',
  extends: BaseEntity,
  properties: (p) => ({
    requestNumber: p.string().unique(),
    status: p
      .enum(() => PermintaanStatus)
      .default(PermintaanStatus.TERBUKA)
      .index(),
    kitchen: () => p.manyToOne(Kitchen).ref(),
    // Nama bahan bebas, mis. "Cabai merah keriting".
    itemName: p.string(),
    kategori: () => p.manyToOne(MasterKategori).ref(),
    satuan: () => p.manyToOne(MasterSatuan).ref(),
    quantity: p.integer(),
    // Kualitas minimal yang diterima dapur, mis. "Segar, merah merata, tidak busuk".
    minQuality: p.text(),
    // Tanggal paling lambat bahan dibutuhkan di dapur.
    neededDate: p.date().index(),
    // Hari terakhir tengkulak boleh menawar (sampai akhir hari, WIB). Tidak melewati neededDate.
    offerDeadline: p.date().index(),
    note: p.text().nullable(),
    cancellationReason: p.text().nullable(),
    // Waktu permintaan terpenuhi, dibatalkan, atau kedaluwarsa.
    closedAt: p.datetime().nullable(),
    createdBy: () => p.manyToOne(User).nullable().deleteRule('set null').ref(),
  }),
});

export type Permintaan = InferEntity<typeof Permintaan>;
