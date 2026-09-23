import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { UserRole } from '@App/enum/role.enum';
import { Files } from '@App/files/entities/file.entity';

export const User = defineEntity({
  name: 'User',
  tableName: 'user',
  extends: BaseEntity,
  properties: (p) => ({
    email: p.string().unique(),
    password: p.string().hidden(),
    name: p.string(),
    role: p.enum(UserRole).default(UserRole.USER),
    refreshTokenHash: p.string().hidden().nullable(),
    uploadedBy: () => p.oneToMany(Files).mappedBy('uploadedBy').nullable(),
  }),
});

export type User = InferEntity<typeof User>;
