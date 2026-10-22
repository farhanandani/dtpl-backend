import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { User } from '@App/users/entities/user.entity';

export const Files = defineEntity({
  name: 'Files',
  tableName: 'files',
  extends: BaseEntity,
  properties: (p) => ({
    fileName: p.string(),
    originalFileName: p.string(),
    extension: p.string(),
    bucket: p.string(),
    objectKey: p.string(),
    mimeType: p.string(),
    size: p.bigint(),
    // Dipakai untuk memastikan foto produk memang di-upload oleh tengkulak pemiliknya.
    uploadedBy: () => p.manyToOne(User).deleteRule('set null').nullable().ref(),
  }),
});

export type Files = InferEntity<typeof Files>;
