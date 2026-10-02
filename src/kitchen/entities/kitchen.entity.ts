import { BaseEntity } from '@App/common/base.entity';
import { User } from '@App/users/entities/user.entity';
import { defineEntity, InferEntity } from '@mikro-orm/core';

export const Kitchen = defineEntity({
  name: 'Kitchen',
  tableName: 'kitchen',
  extends: BaseEntity,
  properties: (p) => ({
    name: p.string(),
    address: p.string(),
    kepalaDapur: () => p.oneToOne(User).unique().owner(),
  }),
});

export type Kitchen = InferEntity<typeof Kitchen>;
