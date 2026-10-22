import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { User } from '@App/users/entities/user.entity';

export const Kitchen = defineEntity({
  name: 'Kitchen',
  tableName: 'kitchen',
  extends: BaseEntity,
  properties: (p) => ({
    name: p.string(),
    address: p.string(),
    // 1 dapur = 1 Kepala Dapur, wajib ada sejak dapur dibuat.
    kepalaDapur: () => p.oneToOne(User).owner().ref(),
    akuntanDapur: () =>
      p.manyToMany(User).owner().pivotTable('kitchen_akuntan'),
  }),
});

export type Kitchen = InferEntity<typeof Kitchen>;
