import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { Role } from '@App/roles/entities/role.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { UserStatus } from '@App/enum/user-status.enum';

export const User = defineEntity({
  name: 'User',
  tableName: 'user',
  extends: BaseEntity,
  properties: (p) => ({
    email: p.string().unique(),
    password: p.string().hidden().nullable(),
    name: p.string(),
    roles: () => p.manyToMany(Role).inversedBy('users').owner(),
    // Akun baru dibuat tanpa password dan menunggu aktivasi lewat link di email.
    status: p.enum(() => UserStatus).default(UserStatus.AKTIF),
    refreshTokenHash: p.string().hidden().nullable(),
    tokenVersion: p.integer().default(0),
    resetPasswordTokenHash: p.string().hidden().nullable(),
    resetPasswordExpiresAt: p.datetime().nullable(),
<<<<<<< HEAD
    activationTokenHash: p.string().hidden().nullable(),
    activationExpiresAt: p.datetime().hidden().nullable(),
=======
    // Dapur yang dipimpin user ini sebagai kepala dapur (reverse dari Kitchen.kepalaDapur).
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
    kitchen: () => p.oneToOne(Kitchen).mappedBy('kepalaDapur').nullable(),
    // Dapur yang ditugaskan ke user ini sebagai akuntan_dapur (1) atau tengkulak (boleh banyak).
    kitchens: () => p.manyToMany(Kitchen).inversedBy('staff').owner(),
    status: p.enum(UserStatus).default(UserStatus.AKTIF),
    activationTokenHash: p.string().hidden().nullable(),
    activationExpiresAt: p.datetime().nullable(),
  }),
});

export type User = InferEntity<typeof User>;
