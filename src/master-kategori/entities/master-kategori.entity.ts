import { BaseEntity } from '@App/common/base.entity';
import { MasterSubKategori } from '@App/master-sub-kategori/entities/master-sub-kategori.entity';
import { defineEntity, InferEntity } from '@mikro-orm/core';

export const MasterKategori = defineEntity({
  name: 'MasterKategori',
  tableName: 'master_kategori',
  extends: BaseEntity,
  properties: (p) => ({
    name: p.string().unique(),
    description: p.string().nullable(),
    icon: p.string(),
    subKategoris: () => p.oneToMany(MasterSubKategori).mappedBy('kategori'),
  }),
});

export type MasterKategori = InferEntity<typeof MasterKategori>;
