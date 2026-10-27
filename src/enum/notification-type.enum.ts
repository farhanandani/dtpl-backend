// Jenis aktivitas rantai pasok yang dikirim sebagai notifikasi in-app.
export enum NotificationType {
  PESANAN_BARU = 'pesanan_baru',
  PESANAN_DIPROSES = 'pesanan_diproses',
  PESANAN_DITOLAK = 'pesanan_ditolak',
  PESANAN_DIKIRIM = 'pesanan_dikirim',
  PESANAN_SELESAI = 'pesanan_selesai',
  STOK_HABIS = 'stok_habis',
  STOK_MENIPIS = 'stok_menipis',
}
