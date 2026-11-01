// Status tagihan pesanan. Tidak ada 'kedaluwarsa': link QRIS yang mati bukan berarti
// tagihan tidak lagi terutang -- kata itu terbaca sebaliknya. Link mati hanya membuat
// linkAttempt bertambah saat diminta link baru, status tetap menunggu_pembayaran.
export enum InvoiceStatus {
  // WARISAN alur pascabayar: tagihan yang lahir saat pesanan selesai sementara masih
  // ada sengketa berjalan. Tagihan prabayar tidak pernah memakai status ini -- di titik
  // pesanan diterima tengkulak, sengketa belum mungkin ada. Anggotanya dipertahankan
  // supaya baris lama tetap sah.
  DITAHAN = 'ditahan',
  // Tagihan terutang. Status awal tagihan prabayar; link QRIS boleh diterbitkan,
  // diterbitkan ulang, atau belum diterbitkan sama sekali tanpa mengubah status ini.
  MENUNGGU_PEMBAYARAN = 'menunggu_pembayaran',
  LUNAS = 'lunas',
  // Dibatalkan Superadmin, lihat cancelReason.
  BATAL = 'batal',
}
