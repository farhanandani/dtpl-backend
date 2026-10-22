// menunggu -> diproses -> dikirim -> selesai, atau menunggu -> ditolak.
export enum OrderStatus {
  MENUNGGU = 'menunggu',
  DIPROSES = 'diproses',
  DIKIRIM = 'dikirim',
  SELESAI = 'selesai',
  DITOLAK = 'ditolak',
}
