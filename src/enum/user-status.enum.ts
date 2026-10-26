export enum UserStatus {
  MENUNGGU_AKTIVASI = 'menunggu_aktivasi',
  AKTIF = 'aktif',
  // Dinonaktifkan Superadmin: tidak bisa login, sesi yang berjalan langsung diputus.
  NONAKTIF = 'nonaktif',
}
