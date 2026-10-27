import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { DisputeEntryKind } from '@App/enum/dispute-entry-kind.enum';
import { DisputeParty } from '@App/enum/dispute-party.enum';
import { DisputeProposalStatus } from '@App/enum/dispute-proposal-status.enum';
import { DisputeResolution } from '@App/enum/dispute-resolution.enum';
import { User } from '@App/users/entities/user.entity';
import { OrderDispute } from './order-dispute.entity';

// Satu baris per catatan di percakapan sengketa: pesan, usulan, eskalasi, atau putusan.
// Kolom resolution, amount, dan proposalStatus hanya dipakai usulan dan putusan.
export const OrderDisputeEntry = defineEntity({
  name: 'OrderDisputeEntry',
  tableName: 'order_dispute_entry',
  extends: BaseEntity,
  properties: (p) => ({
    dispute: () => p.manyToOne(OrderDispute).deleteRule('cascade').ref(),
    author: () => p.manyToOne(User).nullable().deleteRule('set null').ref(),
    authorParty: p.enum(() => DisputeParty),
    kind: p.enum(() => DisputeEntryKind),
    message: p.text().nullable(),
    resolution: p.enum(() => DisputeResolution).nullable(),
    amount: p.decimal('number').precision(15).scale(2).nullable(),
    proposalStatus: p.enum(() => DisputeProposalStatus).nullable(),
    respondedBy: () =>
      p.manyToOne(User).nullable().deleteRule('set null').ref(),
    respondedAt: p.datetime().nullable(),
    // Presisi milidetik supaya urutan percakapan yang berdekatan tetap benar.
    postedAt: p
      .datetime(3)
      .onCreate(() => new Date())
      .index(),
  }),
});

export type OrderDisputeEntry = InferEntity<typeof OrderDisputeEntry>;
