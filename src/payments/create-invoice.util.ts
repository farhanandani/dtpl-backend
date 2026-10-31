import { EntityManager } from '@mikro-orm/core';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { OrderDispute } from '@App/disputes/entities/order-dispute.entity';
import { DisputeStatus } from '@App/enum/dispute-status.enum';
import { Order } from '@App/orders/entities/order.entity';
import { nilaiAkhirPesanan } from '@App/orders/order-fee.util';
import { OrderInvoice } from './entities/order-invoice.entity';
import { nomorTagihanDariPesanan } from './invoice-number.util';

const MS_PER_HARI = 24 * 60 * 60 * 1000;

/**
 * Menerbitkan tagihan untuk pesanan yang baru selesai.
 *
 * Dipanggil dari hook `apply` transisi `selesai`, setelah biaya layanan dihitung.
 * **Murni operasi database, tanpa I/O jaringan**: `transition()` memegang
 * PESSIMISTIC_WRITE pada baris pesanan, jadi satu round trip HTTP di sini akan
 * menahan lock selama berdetik-detik, dan kalau gateway berhasil tapi commit gagal
 * ada QRIS hidup untuk pesanan yang tidak selesai. Link diterbitkan lewat
 * permintaan terpisah di luar transaksi.
 *
 * Berbentuk util yang menerima `em` (seperti `requireCallerKitchen` dan
 * `recordStockMovement`) supaya OrdersModule tidak perlu mengimpor PaymentsModule.
 *
 * Status awalnya ditentukan ada-tidaknya sengketa yang belum selesai, BUKAN oleh
 * penerbitan link: kalau penerbitan link yang dijadikan pemicu, dapur bisa
 * menghindari blokir tunggakan selamanya dengan tidak pernah meminta link.
 */
export async function buatTagihanPesanan(
  em: EntityManager,
  order: Order,
  dueDays: number,
): Promise<OrderInvoice> {
  const sengketaBelumSelesai = await em.count(OrderDispute, {
    order: order.id,
    status: { $ne: DisputeStatus.SELESAI },
  });

  const goodsAmount = nilaiAkhirPesanan(order);
  const feeAmount = Number(order.feeAmount);
  const dibebankanPada = order.feeChargedAt ?? new Date();

  const invoice = em.create(OrderInvoice, {
    order,
    kitchen: order.kitchen,
    invoiceNumber: nomorTagihanDariPesanan(order.orderNumber),
    goodsAmount,
    feeAmount,
    totalAmount: Math.round((goodsAmount + feeAmount) * 100) / 100,
    status:
      sengketaBelumSelesai > 0
        ? InvoiceStatus.DITAHAN
        : InvoiceStatus.MENUNGGU_PEMBAYARAN,
    // Dipatok ke waktu pesanan selesai, bukan ke waktu link diterbitkan.
    dueAt: new Date(dibebankanPada.getTime() + dueDays * MS_PER_HARI),
  });
  em.persist(invoice);
  return invoice;
}
