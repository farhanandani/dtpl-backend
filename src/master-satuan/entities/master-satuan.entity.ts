import { BaseEntity } from '@App/common/base.entity';
import { defineEntity, InferEntity } from '@mikro-orm/core';
import { SatuanType } from '@App/enum/satuan-type.enum';

export const MasterSatuan = defineEntity({
  name: 'MasterSatuan',
  tableName: 'master_satuan',
  extends: BaseEntity,
  properties: (p) => ({
    name: p.string().unique(),
    symbol: p.string(),
    type: p.enum(() => SatuanType).default(SatuanType.BAKU),
    description: p.string().nullable(),
  }),
});

export type MasterSatuan = InferEntity<typeof MasterSatuan>;
