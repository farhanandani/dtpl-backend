import { availableStock } from './available-stock.util';

// Data produk yang dibutuhkan untuk katalog publik, sudah dilepas dari entity
// supaya pemetaannya bisa diuji tanpa MikroORM.
export interface PublicCatalogSource {
  id: string;
  name: string;
  description: string | null | undefined;
  kategoriName: string;
  kategoriIcon: string;
  satuanName: string;
  satuanSymbol: string;
  satuanType: string;
  // MySQL bisa mengembalikan decimal sebagai string.
  gramPerUnit: number | string | null | undefined;
  price: number | string;
  stock: number;
  catalogStock: number | null | undefined;
  tengkulakName: string;
}

export interface PublicCatalogPhoto {
  id: string;
  url: string;
}

// Katalog untuk pengunjung yang belum login (landing page). Hanya field yang aman
// dilihat publik: tanpa alamat tengkulak, stok gudang, batas stok minimum, maupun
// tarif biaya layanan dapur. Harga yang dikirim adalah harga jual tengkulak.
export const toPublicCatalogItem = (
  source: PublicCatalogSource,
  photos: PublicCatalogPhoto[],
) => ({
  id: source.id,
  name: source.name,
  description: source.description ?? null,
  masterKategoriName: source.kategoriName,
  masterKategoriIcon: source.kategoriIcon,
  masterSatuanName: source.satuanName,
  masterSatuanSymbol: source.satuanSymbol,
  masterSatuanType: source.satuanType,
  gramPerUnit: source.gramPerUnit == null ? null : Number(source.gramPerUnit),
  price: Number(source.price),
  // Jumlah yang ditawarkan di katalog, bukan isi gudang tengkulak.
  stock: availableStock(source),
  photos,
  tengkulakName: source.tengkulakName,
});

export type PublicCatalogItem = ReturnType<typeof toPublicCatalogItem>;
