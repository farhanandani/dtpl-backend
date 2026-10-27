// Open tender: terbuka -> terpenuhi (dapur memilih satu penawaran), terbuka -> dibatalkan (sebelum ada penawaran),
// atau terbuka -> kedaluwarsa (batas waktu penawaran lewat tanpa penawaran yang dipilih).
export enum PermintaanStatus {
  TERBUKA = 'terbuka',
  TERPENUHI = 'terpenuhi',
  DIBATALKAN = 'dibatalkan',
  KEDALUWARSA = 'kedaluwarsa',
}
