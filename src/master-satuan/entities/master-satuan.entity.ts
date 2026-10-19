import { BaseEntity } from '@App/common/base.entity';
import { defineEntity, InferEntity } from '@mikro-orm/core';

export const MasterSatuan = defineEntity({
  name: 'MasterSatuan',
  tableName: 'master_satuan',
  extends: BaseEntity,
  properties: (p) => ({
    name: p.string().unique(),
    symbol: p.string(),
    description: p.string().nullable(),
  }),
});

export type MasterSatuan = InferEntity<typeof MasterSatuan>;
