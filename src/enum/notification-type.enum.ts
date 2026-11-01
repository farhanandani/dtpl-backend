// Jenis aktivitas rantai pasok yang dikirim sebagai notifikasi in-app.
export enum NotificationType {
  PESANAN_BARU = 'pesanan_baru',
  PESANAN_DIPROSES = 'pesanan_diproses',
  PESANAN_DITOLAK = 'pesanan_ditolak',
  PESANAN_DIKIRIM = 'pesanan_dikirim',
  PESANAN_SELESAI = 'pesanan_selesai',
  STOK_HABIS = 'stok_habis',
  STOK_MENIPIS = 'stok_menipis',
  SENGKETA_DIBUKA = 'sengketa_dibuka',
  SENGKETA_PESAN = 'sengketa_pesan',
  SENGKETA_USULAN = 'sengketa_usulan',
  SENGKETA_USULAN_DITOLAK = 'sengketa_usulan_ditolak',
  SENGKETA_ESKALASI = 'sengketa_eskalasi',
  SENGKETA_SELESAI = 'sengketa_selesai',
  TAGIHAN_DITERBITKAN = 'tagihan_diterbitkan',
  TAGIHAN_LUNAS = 'tagihan_lunas',
  TAGIHAN_JATUH_TEMPO = 'tagihan_jatuh_tempo',
}
