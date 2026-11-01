import { EntityManager, FilterQuery } from '@mikro-orm/core';
import { BadRequestException } from '@nestjs/common';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { DisputeStatus } from '@App/enum/dispute-status.enum';
import { OrderDispute } from '@App/disputes/entities/order-dispute.entity';
import { Order } from '@App/orders/entities/order.entity';
import { nilaiAkhirPesanan } from '@App/orders/order-fee.util';
import { OrderInvoice } from './entities/order-invoice.entity';
import { nilaiTagihanBeku, tagihanJadiBisaDibayar } from './overdue.util';

/**
 * Menyelaraskan tagihan dengan nilai pesanan setelah sengketa diselesaikan.
 *
 * **Urutan lock global yang wajib: sengketa → pesanan → tagihan.** Fungsi ini
 * dipanggil dari dalam transaksi sengketa yang sudah memegang lock sengketa dan
 * pesanan, lalu membaca tagihan terakhir. Handler webhook mengikuti urutan yang
 * sama (pesanan dulu, tagihan kemudian); membaliknya di salah satu sisi membuat
 * keduanya saling deadlock di MySQL.
 *
 * Mengembalikan `null` kalau pesanan belum pernah selesai sehingga belum punya
 * tagihan — sengketa boleh dibuka saat pesanan masih `dikirim`.
 */
export async function sinkronkanTagihan(
  em: EntityManager,
  order: Order,
  // Id sengketa yang sedang diselesaikan. WAJIB diisi dari jalur penyelesaian
  // sengketa: hitungan di bawah adalah query database, jadi sengketa itu masih
  // berstatus belum selesai di DB meskipun sudah diubah di memori. Tanpa
  // dikecualikan, tagihan tidak akan pernah lepas dari status ditahan.
  kecualikanSengketaId?: string,
): Promise<OrderInvoice | null> {
  const invoice = await em.findOne(OrderInvoice, { order: order.id });
  if (!invoice) {
    return null;
  }

  // Link QRIS yang sudah terbit tidak bisa dicabut, jadi nilainya tidak boleh
  // bergerak lagi. Sengketa baru sudah ditolak di titik ini (assertSengketaMasihBoleh),
  // tapi sengketa yang dibuka sebelum link terbit masih bisa sampai ke sini.
  if (nilaiTagihanBeku(invoice.linkAttempt)) {
    return invoice;
  }

  const goodsAmount = nilaiAkhirPesanan(order);
  const feeAmount = Number(order.feeAmount);
  invoice.goodsAmount = goodsAmount;
  invoice.feeAmount = feeAmount;
  invoice.totalAmount = Math.round((goodsAmount + feeAmount) * 100) / 100;

  // Tagihan yang ditahan jadi bisa dibayar begitu sengketa terakhir selesai.
  // Ini yang membuat statusnya bergerak tanpa perlu aksi dapur, sehingga tenggat
  // pembayaran tetap berlaku.
  const where: FilterQuery<OrderDispute> = {
    order: order.id,
    status: { $ne: DisputeStatus.SELESAI },
  };
  if (kecualikanSengketaId) {
    where.id = { $ne: kecualikanSengketaId };
  }
  const masihAda = await em.count(OrderDispute, where);
  if (tagihanJadiBisaDibayar(invoice.status, masihAda)) {
    invoice.status = InvoiceStatus.MENUNGGU_PEMBAYARAN;
  }

  em.persist(invoice);
  return invoice;
}

/**
 * Menolak pengajuan sengketa baru setelah tagihan pesanan diterbitkan.
 *
 * Alasannya bukan administratif: QRIS yang sudah terbit tidak bisa dicabut, jadi
 * dapur bisa membayar nominal yang sedang kita ubah. Urutannya dibalik supaya
 * aman — dapur memeriksa barang dan menyelesaikan sengketa dulu, baru meminta
 * kode pembayaran.
 */
export async function assertSengketaMasihBoleh(
  em: EntityManager,
  orderId: string,
): Promise<void> {
  const invoice = await em.findOne(OrderInvoice, { order: orderId });
  if (invoice && nilaiTagihanBeku(invoice.linkAttempt)) {
    throw new BadRequestException(
      'Tagihan pesanan ini sudah diterbitkan, jadi sengketa tidak bisa diajukan lagi. ' +
        'Ajukan sengketa sebelum meminta kode pembayaran.',
    );
  }
}
