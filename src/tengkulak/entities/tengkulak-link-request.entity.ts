import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { LinkRequestStatus } from '@App/enum/link-request-status.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { User } from '@App/users/entities/user.entity';
import { Tengkulak } from './tengkulak.entity';

// Permintaan dapur untuk terhubung dengan tengkulak. Tengkulak baru terhubung ke dapur setelah menyetujui.
// Paling banyak satu permintaan berstatus menunggu per pasangan tengkulak-dapur (dijaga di service).
export const TengkulakLinkRequest = defineEntity({
  name: 'TengkulakLinkRequest',
  tableName: 'tengkulak_link_request',
  extends: BaseEntity,
  properties: (p) => ({
    tengkulak: () => p.manyToOne(Tengkulak).deleteRule('cascade').ref(),
    kitchen: () => p.manyToOne(Kitchen).deleteRule('cascade').ref(),
    requestedBy: () =>
      p.manyToOne(User).nullable().deleteRule('set null').ref(),
    status: p
      .enum(() => LinkRequestStatus)
      .default(LinkRequestStatus.MENUNGGU)
      .index(),
    respondedAt: p.datetime().nullable(),
  }),
});

export type TengkulakLinkRequest = InferEntity<typeof TengkulakLinkRequest>;
