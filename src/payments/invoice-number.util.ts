/**
 * Menurunkan nomor tagihan dari nomor pesanan.
 * Pola: PO-YYMM-NNN → INV-YYMM-NNN
 *
 * Tidak memakai counter karena:
 * - Tagihan 1:1 dengan pesanan, jadi penurunan unik tanpa counter
 * - nextOrderNumber aman hanya karena create() punya retry 3x
 * - complete() lewat transition() tanpa retry — bentrok unique bisa jadi 500
 */
export function nomorTagihanDariPesanan(orderNumber: string): string {
  const pattern = /^PO-\d{4}-\d{3}$/;
  if (!pattern.test(orderNumber)) {
    throw new Error(
      `Nomor pesanan harus berpola PO-YYMM-NNN, diterima: ${orderNumber}`,
    );
  }
  return orderNumber.replace(/^PO-/, 'INV-');
}

/**
 * Menghasilkan order_id untuk gateway pembayaran dengan nomor percobaan.
 * Menyertakan linkAttempt agar link bisa diterbitkan ulang:
 * - Mengirim order_id yang sama dua kali akan ditolak gateway atau membangkitkan pembayaran lama
 * - Setiap percobaan harus punya order_id unik, jadi ditambahkan nomor percobaan
 */
export function gatewayOrderId(
  invoiceNumber: string,
  linkAttempt: number,
): string {
  return `${invoiceNumber}-${linkAttempt}`;
}
