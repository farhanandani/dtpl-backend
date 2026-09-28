import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';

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
  }),
});

export type Files = InferEntity<typeof Files>;
