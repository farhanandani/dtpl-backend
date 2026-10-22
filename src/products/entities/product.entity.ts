import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { Files } from '@App/files/entities/file.entity';
import { MasterKategori } from '@App/master-kategori/entities/master-kategori.entity';
import { MasterSatuan } from '@App/master-satuan/entities/master-satuan.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';

export const Product = defineEntity({
  name: 'Product',
  tableName: 'product',
  extends: BaseEntity,
  // Pengaman terakhir di level DB: stok tidak pernah boleh negatif.
  checks: [{ name: 'product_stock_non_negative', expression: 'stock >= 0' }],
  properties: (p) => ({
    name: p.string(),
    description: p.text().nullable(),
    kategori: () => p.manyToOne(MasterKategori).ref(),
    satuan: () => p.manyToOne(MasterSatuan).ref(),
    // Berapa gram untuk 1 satuan, hanya untuk satuan turunan.
    gramPerUnit: p.decimal('number').precision(12).scale(2).nullable(),
    price: p.decimal('number').precision(15).scale(2),
    stock: p.integer().default(0),
    // Batas stok minimum yang ditentukan tengkulak. Peringatan muncul kalau stock < batas ini; null = tanpa peringatan.
    lowStockThreshold: p.integer().nullable(),
    isVisible: p.boolean().default(true),
    tengkulak: () => p.manyToOne(Tengkulak).ref(),
    // fixedOrder: urutan foto disimpan, foto pertama jadi gambar utama.
    photos: () =>
      p.manyToMany(Files).owner().pivotTable('product_photos').fixedOrder(),
  }),
});

export type Product = InferEntity<typeof Product>;
