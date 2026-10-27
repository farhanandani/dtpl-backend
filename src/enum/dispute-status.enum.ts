// Status sengketa, terpisah dari status pesanan.
// terbuka -> ditanggapi (pihak lawan merespons) -> eskalasi (minta Superadmin) -> selesai.
export enum DisputeStatus {
  TERBUKA = 'terbuka',
  DITANGGAPI = 'ditanggapi',
  ESKALASI = 'eskalasi',
  SELESAI = 'selesai',
}
