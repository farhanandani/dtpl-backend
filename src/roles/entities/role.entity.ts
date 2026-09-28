import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { UserRole } from '@App/enum/role.enum';
import { User } from '@App/users/entities/user.entity';

export const Role = defineEntity({
  name: 'Role',
  tableName: 'role',
  extends: BaseEntity,
  properties: (p) => ({
    name: p.enum(UserRole).unique(),
    users: () => p.manyToMany(User).mappedBy('roles'),
  }),
});

export type Role = InferEntity<typeof Role>;
