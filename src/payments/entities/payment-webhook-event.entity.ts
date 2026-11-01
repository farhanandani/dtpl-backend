import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { OrderInvoice } from '@App/payments/entities/order-invoice.entity';

// Log mentah setiap event webhook Sumopod yang diterima, terlepas dari tagihan mana
// yang cocok -- dipakai untuk audit dan diagnosis kalau pencocokan gagal.
export const PaymentWebhookEvent = defineEntity({
  name: 'PaymentWebhookEvent',
  tableName: 'payment_webhook_event',
  extends: BaseEntity,
  properties: (p) => ({
    // Id event dari Sumopod, dipakai mencegah pemrosesan ganda.
    externalId: p.string().unique(),
    eventType: p.string(),
    // Payload mentah apa adanya dari webhook, bukan DTO -- lihat catatan ValidationPipe.
    payload: p.json<Record<string, unknown>>(),
    invoice: () =>
      p.manyToOne(OrderInvoice).nullable().deleteRule('set null').ref(),
    processedAt: p.datetime().nullable(),
    error: p.text().nullable(),
  }),
});

export type PaymentWebhookEvent = InferEntity<typeof PaymentWebhookEvent>;
