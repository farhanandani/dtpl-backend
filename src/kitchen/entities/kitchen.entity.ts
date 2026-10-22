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
<<<<<<< HEAD
    // 1 dapur = 1 Kepala Dapur, wajib ada sejak dapur dibuat.
    kepalaDapur: () => p.oneToOne(User).owner().ref(),
    akuntanDapur: () =>
      p.manyToMany(User).owner().pivotTable('kitchen_akuntan'),
=======
    // Nullable: kosong lagi kalau akun kepala dapurnya dihapus (lihat migration FK on delete set null).
    kepalaDapur: () => p.oneToOne(User).unique().owner().nullable(),
    // Akuntan Dapur (maks. 1) dan Tengkulak (boleh banyak) yang ditugaskan ke dapur ini.
    staff: () => p.manyToMany(User).mappedBy('kitchens'),
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
  }),
});

export type Kitchen = InferEntity<typeof Kitchen>;
