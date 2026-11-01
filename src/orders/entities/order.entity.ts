import { defineEntity, InferEntity } from '@mikro-orm/core';
import { BaseEntity } from '@App/common/base.entity';
import { BiayaLayananRule } from '@App/biaya-layanan/entities/biaya-layanan-rule.entity';
import { BiayaLayananType } from '@App/enum/biaya-layanan-type.enum';
import { OrderStatus } from '@App/enum/order-status.enum';
import { ReceiptCondition } from '@App/enum/receipt-condition.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Permintaan } from '@App/permintaan/entities/permintaan.entity';
import { Product } from '@App/products/entities/product.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { User } from '@App/users/entities/user.entity';

export const Order = defineEntity({
  name: 'Order',
  tableName: 'orders',
  extends: BaseEntity,
  properties: (p) => ({
    orderNumber: p.string().unique(),
    status: p.enum(() => OrderStatus).default(OrderStatus.MENUNGGU),
    kitchen: () => p.manyToOne(Kitchen).ref(),
    tengkulak: () => p.manyToOne(Tengkulak).ref(),
    product: () => p.manyToOne(Product).ref(),
    quantity: p.integer(),
    // Dikunci dari harga produk saat pesanan dibuat.
    unitPrice: p.decimal('number').precision(15).scale(2),
    totalPrice: p.decimal('number').precision(15).scale(2),
    deliveryDate: p.date(),
    note: p.text().nullable(),
    rejectionReason: p.text().nullable(),
    // Diisi dapur saat konfirmasi penerimaan (dikirim -> selesai).
    receivedQuantity: p.integer().nullable(),
    receiptCondition: p.enum(() => ReceiptCondition).nullable(),
    receiptNote: p.text().nullable(),
    // Akumulasi koreksi nilai dari sengketa. Nilai akhir = totalPrice - correctionAmount.
    correctionAmount: p.decimal('number').precision(15).scale(2).default(0),
    // Biaya layanan platform. Aturan dan tarifnya dibekukan saat pesanan dibuat, jadi
    // perubahan aturan tidak mengubah pesanan yang sudah ada. feeRule hanya jejak asal;
    // perhitungan selalu memakai feeType/feeValue di baris ini, tidak pernah dicari ulang.
    // feeAmount terisi saat tengkulak MENERIMA pesanan (bersamaan dengan lahirnya
    // tagihan prabayar), lalu dihitung ulang kalau barang diterima kurang atau sengketa
    // mengoreksi nilai. Angka di baris ini karena itu MENGIKUTI nilai akhir dan bisa
    // berubah; yang beku adalah salinannya di order_invoice.fee_amount, yaitu yang
    // benar-benar ditagihkan. Selisih keduanya kembali ke dapur sebagai saldo kredit.
    feeRule: () =>
      p.manyToOne(BiayaLayananRule).nullable().deleteRule('set null').ref(),
    feeType: p.enum(() => BiayaLayananType).nullable(),
    feeValue: p.decimal('number').precision(15).scale(2).nullable(),
    feeMinimum: p.decimal('number').precision(15).scale(2).nullable(),
    feeAmount: p.decimal('number').precision(15).scale(2).default(0),
    // Saat biaya layanan dibebankan (pesanan diterima tengkulak). Dasar periode laporan
    // pendapatan, karena updatedAt bergeser setiap pesanan disentuh. Tidak pernah
    // digeser oleh perhitungan ulang -- lihat hitungUlangBiayaLayanan.
    feeChargedAt: p.datetime().nullable(),
    createdBy: () => p.manyToOne(User).nullable().deleteRule('set null').ref(),
    // Diisi kalau pesanan terbentuk dari penawaran terpilih atas permintaan dapur (SCM#38).
    // Pesanan ini tidak memotong stok produk, karena barangnya disiapkan khusus untuk permintaan.
    permintaan: () => p.manyToOne(Permintaan).nullable().ref(),
  }),
});

export type Order = InferEntity<typeof Order>;
