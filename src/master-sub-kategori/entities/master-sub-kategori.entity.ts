import { BaseEntity } from '@App/common/base.entity';
import { MasterKategori } from '@App/master-kategori/entities/master-kategori.entity';
import { defineEntity, InferEntity } from '@mikro-orm/core';

export const MasterSubKategori = defineEntity({
  name: 'MasterSubKategori',
  tableName: 'master_sub_kategori',
  extends: BaseEntity,
  properties: (p) => ({
    name: p.string(),
    description: p.string().nullable(),
    icon: p.string(),
    kategori: () => p.manyToOne(MasterKategori),
  }),
  uniques: [{ properties: ['kategori', 'name'] }],
});

export type MasterSubKategori = InferEntity<typeof MasterSubKategori>;
