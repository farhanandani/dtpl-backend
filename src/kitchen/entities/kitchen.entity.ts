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
    // Nullable: kosong lagi kalau akun kepala dapurnya dihapus (lihat migration FK on delete set null).
    kepalaDapur: () => p.oneToOne(User).unique().owner().nullable(),
    // Akuntan Dapur (maks. 1) dan Tengkulak (boleh banyak) yang ditugaskan ke dapur ini.
    staff: () => p.manyToMany(User).mappedBy('kitchens'),
  }),
});

export type Kitchen = InferEntity<typeof Kitchen>;
