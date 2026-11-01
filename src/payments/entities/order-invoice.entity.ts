import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Order } from '@App/orders/entities/order.entity';

// Satu tagihan per pesanan, lahir PRABAYAR saat tengkulak menerima pesanan
// (menunggu -> diproses). Dibayar lewat QRIS Sumopod sebelum barang boleh dikirim.
//
// Invarian: nilai tagihan BEKU SEJAK LAHIR. Ia tidak pernah dihitung ulang -- tidak oleh
// penerimaan yang kurang, tidak oleh koreksi sengketa. Keduanya terjadi setelah dapur
// membayar, jadi selisihnya diselesaikan sebagai entri KitchenCreditEntry, bukan dengan
// mengubah angka yang kodenya sudah terbit dan sudah dibayar.
//
// Karena itu `goodsAmount` di sini SELALU nilai yang DIPESAN (quantity x unitPrice),
// bukan nilai yang diterima -- berbeda dengan `order.totalPrice` yang ditulis ulang ke
// jumlah yang benar-benar diterima saat pesanan selesai.
export const OrderInvoice = defineEntity({
  name: 'OrderInvoice',
  tableName: 'order_invoice',
  extends: BaseEntity,
  indexes: [
    { properties: ['kitchen', 'status'] },
    { properties: ['status', 'dueAt'] },
  ],
  properties: (p) => ({
    // Satu pesanan hanya boleh punya satu tagihan.
    order: () => p.manyToOne(Order).unique().deleteRule('cascade').ref(),
    kitchen: () => p.manyToOne(Kitchen).deleteRule('cascade').ref(),
    invoiceNumber: p.string().unique(),
    // Nilai barang yang DIPESAN dan biaya layanan atasnya, keduanya beku.
    goodsAmount: p.decimal('number').precision(15).scale(2),
    feeAmount: p.decimal('number').precision(15).scale(2),
    // Saldo kredit dapur yang dipakai memotong tagihan ini, dicatat sebagai entri
    // `potong_tagihan` bernilai negatif di buku besar kredit.
    creditApplied: p.decimal('number').precision(15).scale(2).default(0),
    // Yang benar-benar harus dibayar lewat gateway: goodsAmount + feeAmount - creditApplied.
    totalAmount: p.decimal('number').precision(15).scale(2),
    status: p
      .enum(() => InvoiceStatus)
      .default(InvoiceStatus.MENUNGGU_PEMBAYARAN),
    dueAt: p.datetime(),
    paidAt: p.datetime().nullable(),
    paidAmount: p.decimal('number').precision(15).scale(2).nullable(),
    // gatewayFee dan netAmount disimpan apa adanya dari Sumopod, tidak dihitung ulang.
    gatewayFee: p.decimal('number').precision(15).scale(2).nullable(),
    netAmount: p.decimal('number').precision(15).scale(2).nullable(),
    settledAt: p.datetime().nullable(),
    // Ditandai true kalau webhook/rekonsiliasi menemukan kejanggalan yang butuh tinjauan
    // manual Superadmin (mis. gatewayFee/netAmount tidak wajar).
    needsReview: p.boolean().default(false),
    gatewayPaymentId: p.string().nullable(),
    gatewayOrderId: p.string().nullable().index(),
    paymentUrl: p.text().nullable(),
    paymentCode: p.string().nullable(),
    paymentCodeType: p.string().nullable(),
    paymentChannelUsed: p.string().nullable(),
    linkExpiresAt: p.datetime().nullable(),
    // Berapa kali link pembayaran diterbitkan ulang. Lihat invarian pembekuan di atas.
    linkAttempt: p.integer().default(0),
    methodCode: p.string().default('QRIS'),
    overdueNotifiedAt: p.datetime().nullable(),
    lastEventAt: p.datetime().nullable(),
    // Alasan pembatalan oleh Superadmin.
    cancelReason: p.text().nullable(),
  }),
});

export type OrderInvoice = InferEntity<typeof OrderInvoice>;
