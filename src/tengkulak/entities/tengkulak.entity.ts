import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { User } from '@App/users/entities/user.entity';

// Profil tengkulak. Bisa tanpa akun login (user = null), dan satu tengkulak bisa melayani beberapa dapur.
// Untuk user role tengkulak, dapur user diambil dari `kitchens` di sini (satu sumber kebenaran).
export const Tengkulak = defineEntity({
  name: 'Tengkulak',
  tableName: 'tengkulak',
  extends: BaseEntity,
  properties: (p) => ({
    name: p.string(),
    // Nullable karena tengkulak yang dibuat lewat User Management belum mengisi profil usaha.
    businessType: p.string().nullable(),
    phone: p.string().unique().nullable(),
    address: p.string().nullable(),
    postalCode: p.string().nullable(),
    email: p.string().nullable(),
    // Wilayah yang dilayani, teks bebas dipisah koma, mis. "Bogor, Depok".
    operationalArea: p.string().nullable(),
    user: () =>
      p.oneToOne(User).owner().nullable().deleteRule('set null').ref(),
    kitchens: () =>
      p.manyToMany(Kitchen).owner().pivotTable('tengkulak_kitchens'),
  }),
});

export type Tengkulak = InferEntity<typeof Tengkulak>;
