// diajukan -> dipilih (dapur memilih, jadi pesanan), diajukan -> ditolak (penawaran lain dipilih atau permintaan kedaluwarsa),
// atau diajukan -> ditarik (oleh tengkulak, selama permintaan masih terbuka).
export enum PenawaranStatus {
  DIAJUKAN = 'diajukan',
  DIPILIH = 'dipilih',
  DITOLAK = 'ditolak',
  DITARIK = 'ditarik',
}
