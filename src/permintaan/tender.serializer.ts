import { Penawaran } from './entities/penawaran.entity';
import { Permintaan } from './entities/permintaan.entity';
import { dateOnly } from './tender.util';
import {
  hitungBiayaLayanan,
  TarifBiayaLayanan,
} from '@App/biaya-layanan/biaya-layanan.util';

// Butuh populate: kitchen, kategori, satuan, createdBy.
export function serializePermintaan(permintaan: Permintaan) {
  const kitchen = permintaan.kitchen.getEntity();
  const kategori = permintaan.kategori.getEntity();
  const satuan = permintaan.satuan.getEntity();
  return {
    id: permintaan.id,
    requestNumber: permintaan.requestNumber,
    status: permintaan.status,
    itemName: permintaan.itemName,
    kategori: { id: kategori.id, name: kategori.name },
    satuan: { id: satuan.id, name: satuan.name, symbol: satuan.symbol },
    quantity: permintaan.quantity,
    minQuality: permintaan.minQuality,
    neededDate: dateOnly(permintaan.neededDate),
    offerDeadline: dateOnly(permintaan.offerDeadline),
    note: permintaan.note,
    cancellationReason: permintaan.cancellationReason,
    // Alamat ditampilkan supaya tengkulak bisa menilai jarak pengiriman.
    kitchen: { id: kitchen.id, name: kitchen.name, address: kitchen.address },
    createdByName: permintaan.createdBy?.getEntity().name ?? null,
    createdAt: permintaan.createdAt,
    updatedAt: permintaan.updatedAt,
    closedAt: permintaan.closedAt ?? null,
  };
}

/**
 * Butuh populate: tengkulak, product.
 *
 * `tarif` hanya diisi untuk tampilan dapur (perbandingan penawaran), supaya dapur tahu
 * berapa yang benar-benar akan dibayar sebelum memilih. Jangan diisi untuk tampilan
 * tengkulak: biaya layanan tidak boleh terlihat oleh tengkulak.
 */
export function serializePenawaran(
  penawaran: Penawaran,
  tarif?: TarifBiayaLayanan,
) {
  const tengkulak = penawaran.tengkulak.getEntity();
  const product = penawaran.product.getEntity();
  const totalPrice =
    Math.round(penawaran.unitPrice * penawaran.quantity * 100) / 100;
  const biayaLayanan = tarif ? hitungBiayaLayanan(totalPrice, tarif) : 0;
  return {
    id: penawaran.id,
    permintaanId: penawaran.permintaan.id,
    status: penawaran.status,
    tengkulak: {
      id: tengkulak.id,
      name: tengkulak.name,
      phone: tengkulak.phone ?? null,
      address: tengkulak.address ?? null,
    },
    product: { id: product.id, name: product.name },
    quantity: penawaran.quantity,
    unitPrice: penawaran.unitPrice,
    totalPrice,
    ...(tarif
      ? {
          // Perkiraan; nilai yang mengikat dihitung saat pesanan dibuat dan selesai.
          biayaLayanan,
          totalDibayar: Math.round((totalPrice + biayaLayanan) * 100) / 100,
        }
      : {}),
    estimatedDeliveryDate: dateOnly(penawaran.estimatedDeliveryDate),
    note: penawaran.note,
    createdAt: penawaran.createdAt,
    updatedAt: penawaran.updatedAt,
  };
}
