export enum LinkRequestStatus {
  // Dikirim Akuntan Dapur, menunggu jawaban tengkulak.
  MENUNGGU = 'menunggu',
  // Tengkulak setuju: tengkulak terhubung ke dapur dan bisa menerima pesanannya.
  DITERIMA = 'diterima',
  DITOLAK = 'ditolak',
}
