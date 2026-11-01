import { EntityManager } from '@mikro-orm/core';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { KitchenCreditType } from '@App/enum/kitchen-credit-type.enum';
import { Order } from '@App/orders/entities/order.entity';
import { nilaiPesanan } from '@App/orders/order-fee.util';
import { OrderInvoice } from './entities/order-invoice.entity';
import { nomorTagihanDariPesanan } from './invoice-number.util';
import {
  catatKredit,
  kunciDapurUntukKredit,
  saldoKreditDapur,
} from './credit-ledger.util';
import { hitungTagihanPrabayar } from './kredit.util';

const MS_PER_HARI = 24 * 60 * 60 * 1000;

export type HasilTagihanPrabayar = {
  invoice: OrderInvoice;
  // Nominal yang dipotong dari saldo kredit dapur.
  creditApplied: number;
  // True kalau kredit (atau nilai nol) menutup seluruh tagihan sehingga tidak ada
  // yang perlu dibayar lewat gateway. Pemanggil memakainya untuk memberi tahu
  // tengkulak bahwa barang sudah bisa dikirim.
  lunasTanpaGateway: boolean;
};

/**
 * Menerbitkan tagihan PRABAYAR saat tengkulak menerima pesanan (menunggu -> diproses).
 *
 * Dipanggil dari hook `apply` transisi `diproses`, setelah biaya layanan dibebankan.
 * **Murni operasi database, tanpa I/O jaringan**: `transition()` memegang
 * PESSIMISTIC_WRITE pada baris pesanan, jadi satu round trip HTTP di sini akan menahan
 * lock selama berdetik-detik, dan kalau gateway berhasil tapi commit gagal ada QRIS
 * hidup untuk pesanan yang tidak pernah diterima. Link diterbitkan lewat permintaan
 * terpisah di luar transaksi (`POST /payments/tagihan/:id/link`).
 *
 * Berbentuk util yang menerima `em` (seperti `requireCallerKitchen` dan
 * `recordStockMovement`) supaya OrdersModule tidak perlu mengimpor PaymentsModule.
 *
 * Nilai barangnya adalah nilai yang DIPESAN (`nilaiPesanan`), bukan nilai akhir: di
 * titik ini barang belum dikirim, jadi belum ada jumlah yang diterima dan belum mungkin
 * ada sengketa. Dari sini nilainya BEKU selamanya -- kekurangan barang dan koreksi
 * sengketa diselesaikan sebagai kredit dapur, bukan dengan mengubah tagihan yang sudah
 * dibayar.
 *
 * Status awal karena itu hanya dua kemungkinan, dan cabang `ditahan` (sengketa belum
 * selesai) tidak relevan di sini.
 */
export async function buatTagihanPesanan(
  em: EntityManager,
  order: Order,
  dueDays: number,
  now: Date = new Date(),
): Promise<HasilTagihanPrabayar> {
  const goodsAmount = nilaiPesanan(order);
  const feeAmount = Number(order.feeAmount);

  // Baris dapur dikunci SEBELUM saldo dibaca: dua pesanan yang diterima bersamaan
  // tanpa ini sama-sama melihat saldo penuh dan memakai kredit yang sama dua kali.
  // Urutan lock global: sengketa -> pesanan (sudah dipegang transition) -> dapur ->
  // tagihan.
  await kunciDapurUntukKredit(em, order.kitchen.id);
  const saldo = await saldoKreditDapur(em, order.kitchen.id);

  const { creditApplied, totalAmount, lunasTanpaGateway, methodCode } =
    hitungTagihanPrabayar({ goodsAmount, feeAmount, saldoKredit: saldo });

  const invoice = em.create(OrderInvoice, {
    order,
    kitchen: order.kitchen,
    invoiceNumber: nomorTagihanDariPesanan(order.orderNumber),
    goodsAmount,
    feeAmount,
    creditApplied,
    totalAmount,
    status: lunasTanpaGateway
      ? InvoiceStatus.LUNAS
      : InvoiceStatus.MENUNGGU_PEMBAYARAN,
    // Dipatok ke waktu pesanan diterima tengkulak, bukan ke waktu link diterbitkan:
    // kalau penerbitan link yang dijadikan patokan, dapur bisa menunda tenggatnya
    // selamanya dengan tidak pernah meminta link.
    dueAt: new Date(now.getTime() + dueDays * MS_PER_HARI),
    // Tagihan yang tertutup kredit dicatat lunas TANPA gateway. Wajib, bukan
    // kemudahan: `bolehTagihkan()` menolak menerbitkan link untuk nominal nol, jadi
    // tanpa ini pesanannya terkunci -- tidak bisa dibayar, dan karena itu tidak bisa
    // dikirim. paidAmount 0 karena memang tidak ada uang yang masuk lewat gateway.
    methodCode,
    ...(lunasTanpaGateway ? { paidAt: now, paidAmount: 0 } : {}),
  });
  em.persist(invoice);

  if (creditApplied > 0) {
    catatKredit(em, {
      kitchenId: order.kitchen.id,
      amount: -creditApplied,
      type: KitchenCreditType.POTONG_TAGIHAN,
      note: `Memotong tagihan ${invoice.invoiceNumber} pesanan ${order.orderNumber}`,
      order,
      invoice,
    });
  }

  return { invoice, creditApplied, lunasTanpaGateway };
}
