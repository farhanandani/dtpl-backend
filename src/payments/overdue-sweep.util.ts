import { EntityManager } from '@mikro-orm/core';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { NotificationType } from '@App/enum/notification-type.enum';
import { NotificationsService } from '@App/notifications/notifications.service';
import { OrderInvoice } from './entities/order-invoice.entity';

// Sweep dipicu gateway-nya sendiri, bukan oleh seseorang. Lihat catatan di
// payments.service.ts: string kosong tidak cocok dengan id user mana pun, jadi
// seluruh akun dapur tetap diberi tahu.
const TANPA_PELAKU = '';

function rupiah(nilai: number): string {
  return `Rp ${nilai.toLocaleString('id-ID')}`;
}

/**
 * Memberi tahu dapur bahwa tagihannya sudah lewat jatuh tempo.
 *
 * Repo ini tidak punya `@nestjs/schedule` dan tidak punya cron, jadi pola yang
 * dipakai adalah lazy sweep seperti `expireOverduePermintaan`: dipanggil di awal
 * handler yang relevan, sehingga keadaannya selalu terkini tanpa penjadwal.
 *
 * **Status tagihan tidak diubah.** Jatuh tempo diturunkan dari `dueAt`, bukan
 * disimpan sebagai status — tagihan yang jatuh tempo tetap terutang. Yang disimpan
 * hanya `overdueNotifiedAt`, supaya pemberitahuannya terkirim sekali per tagihan
 * dan tidak mengulang di setiap pemanggilan handler.
 *
 * Mengembalikan jumlah notifikasi yang dibuat.
 */
export async function sweepTagihanJatuhTempo(
  em: EntityManager,
  notifications: NotificationsService,
  now: Date = new Date(),
): Promise<number> {
  const jatuhTempo = await em.find(
    OrderInvoice,
    {
      status: InvoiceStatus.MENUNGGU_PEMBAYARAN,
      dueAt: { $lt: now },
      overdueNotifiedAt: null,
    },
    { populate: ['order'] },
  );
  if (jatuhTempo.length === 0) {
    return 0;
  }

  for (const invoice of jatuhTempo) {
    await notifications.notifyTagihan(
      em,
      invoice.order.getEntity(),
      TANPA_PELAKU,
      {
        type: NotificationType.TAGIHAN_JATUH_TEMPO,
        title: 'Tagihan jatuh tempo',
        message:
          `Tagihan ${invoice.invoiceNumber} sebesar ${rupiah(Number(invoice.totalAmount))} sudah lewat jatuh tempo. ` +
          'Selama belum dilunasi, dapur tidak bisa membuat pesanan atau permintaan baru.',
      },
    );
    invoice.overdueNotifiedAt = now;
    em.persist(invoice);
  }

  await em.flush();
  return jatuhTempo.length;
}
