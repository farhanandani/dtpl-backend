import { toPublicCatalogItem } from './public-catalog.util';
import type { PublicCatalogSource } from './public-catalog.util';

const sumber = (
  ubah: Partial<PublicCatalogSource> = {},
): PublicCatalogSource => ({
  id: 'produk-1',
  name: 'Bayam Hijau',
  description: 'Dipetik pagi',
  kategoriName: 'Sayuran',
  kategoriIcon: 'leaf',
  satuanName: 'Ikat',
  satuanSymbol: 'ikat',
  satuanType: 'turunan',
  gramPerUnit: '250.00',
  price: '3500.00',
  stock: 120,
  catalogStock: null,
  tengkulakName: 'Tani Makmur',
  ...ubah,
});

describe('toPublicCatalogItem', () => {
  it('hanya mengirim field yang aman untuk publik', () => {
    const item = toPublicCatalogItem(sumber(), []);

    expect(Object.keys(item).sort()).toEqual(
      [
        'description',
        'gramPerUnit',
        'id',
        'masterKategoriIcon',
        'masterKategoriName',
        'masterSatuanName',
        'masterSatuanSymbol',
        'masterSatuanType',
        'name',
        'photos',
        'price',
        'stock',
        'tengkulakName',
      ].sort(),
    );
  });

  it('mengubah decimal string dari MySQL menjadi angka', () => {
    const item = toPublicCatalogItem(sumber(), []);

    expect(item.price).toBe(3500);
    expect(item.gramPerUnit).toBe(250);
  });

  it('gramPerUnit kosong tetap null', () => {
    expect(
      toPublicCatalogItem(sumber({ gramPerUnit: null }), []).gramPerUnit,
    ).toBeNull();
    expect(
      toPublicCatalogItem(sumber({ gramPerUnit: undefined }), []).gramPerUnit,
    ).toBeNull();
  });

  it('stok yang terlihat adalah jumlah di katalog, bukan isi gudang', () => {
    expect(
      toPublicCatalogItem(sumber({ stock: 100, catalogStock: 50 }), []).stock,
    ).toBe(50);
    expect(
      toPublicCatalogItem(sumber({ stock: 100, catalogStock: null }), []).stock,
    ).toBe(100);
  });

  it('deskripsi kosong menjadi null', () => {
    expect(
      toPublicCatalogItem(sumber({ description: undefined }), []).description,
    ).toBeNull();
  });

  it('meneruskan foto apa adanya', () => {
    const photos = [
      { id: 'foto-1', url: 'https://storage.example/foto-1?sig=abc' },
    ];

    expect(toPublicCatalogItem(sumber(), photos).photos).toEqual(photos);
  });
});
