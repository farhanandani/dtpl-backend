import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { DisputeParty } from '@App/enum/dispute-party.enum';
import { DisputeReason } from '@App/enum/dispute-reason.enum';
import { DisputeResolution } from '@App/enum/dispute-resolution.enum';
import { DisputeStatus } from '@App/enum/dispute-status.enum';
import { Order } from '@App/orders/entities/order.entity';
import { User } from '@App/users/entities/user.entity';

// Sengketa atas satu pesanan. Tidak mengubah status pesanan; satu pesanan hanya boleh
// punya satu sengketa yang belum selesai (dicek di service dengan mengunci baris pesanan).
export const OrderDispute = defineEntity({
  name: 'OrderDispute',
  tableName: 'order_dispute',
  extends: BaseEntity,
  properties: (p) => ({
    order: () => p.manyToOne(Order).deleteRule('cascade').ref(),
    status: p
      .enum(() => DisputeStatus)
      .default(DisputeStatus.TERBUKA)
      .index(),
    reason: p.enum(() => DisputeReason),
    description: p.text(),
    openedBy: () => p.manyToOne(User).nullable().deleteRule('set null').ref(),
    openedByParty: p.enum(() => DisputeParty),
    // Diisi saat salah satu pihak meminta Superadmin menengahi.
    escalatedAt: p.datetime().nullable(),
    escalatedByParty: p.enum(() => DisputeParty).nullable(),
    // Hasil akhir, dari usulan yang disetujui atau putusan Superadmin.
    resolution: p.enum(() => DisputeResolution).nullable(),
    correctionAmount: p.decimal('number').precision(15).scale(2).nullable(),
    resolutionNote: p.text().nullable(),
    resolvedBySuperadmin: p.boolean().default(false),
    resolvedAt: p.datetime().nullable(),
  }),
});

export type OrderDispute = InferEntity<typeof OrderDispute>;
