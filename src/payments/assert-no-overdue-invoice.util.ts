import { EntityManager } from '@mikro-orm/core';
import { ConflictException } from '@nestjs/common';
import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { OrderInvoice } from './entities/order-invoice.entity';
import { tagihanTertunggak } from './overdue.util';

function formatRupiah(nilai: number): string {
  return `Rp ${nilai.toLocaleString('id-ID')}`;
}

/**
 * Menolak aksi pengadaan baru kalau dapur punya tagihan yang lewat jatuh tempo.
 *
 * Dipasang di tiga gerbang masuknya kewajiban baru: pembuatan pesanan katalog,
 * pemilihan penawaran tender, dan pembuatan permintaan tender. Permintaan tender
 * ikut diblokir supaya tengkulak tidak membuang tenaga menawar pada dapur yang
 * pemilihannya pasti gagal di ujung.
 *
 * **Jangan dipasang di `complete()`, `disputes.open()`, atau transisi tengkulak
 * mana pun.** Alasannya berubah sejak alur jadi prabayar, tapi kesimpulannya sama.
 * Tagihan pesanan ini sendiri sudah pasti lunas di titik `complete()` -- `ship()`
 * menuntutnya -- jadi tunggakan yang terdeteksi di situ selalu milik pesanan LAIN, dan
 * memblokir konfirmasi penerimaan tidak membantu menagihnya sama sekali: ia hanya
 * menahan barang yang sudah di tangan dapur, menunda kewajiban setoran ke tengkulak
 * yang sudah mengirim, dan menahan saldo kredit yang justru bisa dipakai melunasi
 * tagihan lain.
 *
 * Sengaja membaca tanpa lock. Satu race yang lolos hanya berarti satu pesanan
 * tambahan sempat masuk, sementara mengambil lock di sini menambah urutan
 * penguncian keempat di samping produk, pesanan, dan tagihan.
 */
export async function assertTidakAdaTunggakan(
  em: EntityManager,
  kitchenId: string,
  now: Date = new Date(),
): Promise<void> {
  const kandidat = await em.find(OrderInvoice, {
    kitchen: kitchenId,
    status: InvoiceStatus.MENUNGGU_PEMBAYARAN,
  });

  const tertunggak = tagihanTertunggak(
    kandidat.map((invoice) => ({
      id: invoice.id,
      status: invoice.status,
      dueAt: invoice.dueAt,
      totalAmount: Number(invoice.totalAmount),
    })),
    now,
  );
  if (tertunggak.length === 0) {
    return;
  }

  const total = tertunggak.reduce((jumlah, t) => jumlah + t.totalAmount, 0);
  throw new ConflictException(
    `Dapur Anda punya ${tertunggak.length} tagihan jatuh tempo senilai ${formatRupiah(total)}. ` +
      'Lunasi dulu sebelum membuat pesanan atau permintaan baru.',
  );
}
