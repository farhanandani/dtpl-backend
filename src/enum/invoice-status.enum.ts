// Status tagihan pesanan. Tidak ada 'kedaluwarsa': link QRIS yang mati bukan berarti
// tagihan tidak lagi terutang -- kata itu terbaca sebaliknya. Link mati hanya membuat
// linkAttempt bertambah saat diminta link baru, status tetap menunggu_pembayaran.
export enum InvoiceStatus {
  // Dibuat saat pesanan selesai, sebelum link pembayaran diterbitkan.
  DITAHAN = 'ditahan',
  // Link QRIS sudah diterbitkan, menunggu pembayaran tengkulak/dapur.
  MENUNGGU_PEMBAYARAN = 'menunggu_pembayaran',
  LUNAS = 'lunas',
  // Dibatalkan Superadmin, lihat cancelReason.
  BATAL = 'batal',
}
