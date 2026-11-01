// Asal-usul satu entri saldo kredit dapur. Jenisnya menerangkan SEBAB, tanda nominalnya
// yang menerangkan arah: positif berarti kredit masuk, negatif berarti kredit terpakai.
// Satu jenis karena itu bisa muncul di dua arah -- `potong_tagihan` bernilai negatif saat
// memotong tagihan dan positif saat potongan itu dikembalikan karena tagihannya dibatalkan.
export enum KitchenCreditType {
  // Barang diterima kurang dari yang dipesan, sementara dapur sudah membayar penuh di muka.
  PENERIMAAN_KURANG = 'penerimaan_kurang',
  // Koreksi nilai dari sengketa yang diputus setelah tagihan prabayar dibayar.
  KOREKSI_SENGKETA = 'koreksi_sengketa',
  // Kredit dipakai memotong tagihan prabayar pesanan berikutnya.
  POTONG_TAGIHAN = 'potong_tagihan',
}
