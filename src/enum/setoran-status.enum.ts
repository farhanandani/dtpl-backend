// Kewajiban platform meneruskan nilai barang ke tengkulak. Transfernya dilakukan
// manual oleh Superadmin di luar sistem, jadi sistem hanya mencatat statusnya.
export enum SetoranStatus {
  MENUNGGU = 'menunggu',
  SUDAH_DITRANSFER = 'sudah_ditransfer',
}
