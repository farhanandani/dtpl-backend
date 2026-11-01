import { Migration } from '@mikro-orm/migrations';

// Alur pembayaran pindah dari pascabayar ke PRABAYAR: tagihan lahir saat tengkulak
// menerima pesanan, dan kelebihan bayar kembali sebagai saldo kredit dapur.
//
// Isinya: tabel buku besar kredit, kolom potongan kredit di tagihan, penanda tinjauan
// di setoran, dua jenis notifikasi baru, dan penyesuaian data berjalan.
export class Migration20261102090000_prabayar_kredit_dapur extends Migration {
  override name = 'Migration20261102090000_prabayar_kredit_dapur';

  override up(): void | Promise<void> {
    this.addSql(
      `create table \`kitchen_credit_entry\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`kitchen_id\` varchar(36) not null, \`order_id\` varchar(36) null, \`invoice_id\` varchar(36) null, \`amount\` numeric(15,2) not null, \`type\` enum('penerimaan_kurang','koreksi_sengketa','potong_tagihan') not null, \`note\` text null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`,
    );
    this.addSql(
      `alter table \`kitchen_credit_entry\` add index \`kitchen_credit_entry_kitchen_id_created_at_index\` (\`kitchen_id\`, \`created_at\`);`,
    );
    this.addSql(
      `alter table \`kitchen_credit_entry\` add index \`kitchen_credit_entry_order_id_index\` (\`order_id\`);`,
    );
    this.addSql(
      `alter table \`kitchen_credit_entry\` add index \`kitchen_credit_entry_invoice_id_index\` (\`invoice_id\`);`,
    );
    this.addSql(
      `alter table \`kitchen_credit_entry\` add constraint \`kitchen_credit_entry_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`) on delete cascade;`,
    );
    this.addSql(
      `alter table \`kitchen_credit_entry\` add constraint \`kitchen_credit_entry_order_id_foreign\` foreign key (\`order_id\`) references \`orders\` (\`id\`) on delete set null;`,
    );
    this.addSql(
      `alter table \`kitchen_credit_entry\` add constraint \`kitchen_credit_entry_invoice_id_foreign\` foreign key (\`invoice_id\`) references \`order_invoice\` (\`id\`) on delete set null;`,
    );

    this.addSql(
      `alter table \`order_invoice\` add \`credit_applied\` numeric(15,2) not null default 0;`,
    );
    this.addSql(
      `alter table \`setoran_tengkulak\` add \`needs_review\` tinyint(1) not null default false;`,
    );

    // Bawaan status tagihan ikut berubah. 'ditahan' hanya masuk akal untuk alur
    // pascabayar (tagihan lahir saat pesanan selesai, bisa langsung bersengketa);
    // tagihan prabayar lahir sebelum barang dikirim, jadi sengketa belum mungkin ada.
    // Anggota enum 'ditahan' DIPERTAHANKAN supaya baris warisan tetap sah.
    this.addSql(
      `alter table \`order_invoice\` modify \`status\` enum('ditahan','menunggu_pembayaran','lunas','batal') not null default 'menunggu_pembayaran';`,
    );
    // Tidak ada lagi kode yang melepaskan tagihan dari status 'ditahan':
    // sinkronkanTagihan() dicabut bersama aturan "sengketa hanya sebelum link terbit".
    // Baris yang tertinggal di status itu akan terkunci selamanya -- tidak bisa
    // diterbitkan link, tidak bisa dibayar -- jadi dilepaskan sekarang.
    this.addSql(
      `update \`order_invoice\` set \`status\` = 'menunggu_pembayaran' where \`status\` = 'ditahan';`,
    );

    // Enum MySQL harus didaftar ulang lengkap untuk menambah anggota.
    this.addSql(
      `alter table \`notification\` modify \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis','stok_menipis','sengketa_dibuka','sengketa_pesan','sengketa_usulan','sengketa_usulan_ditolak','sengketa_eskalasi','sengketa_selesai','tagihan_prabayar','tagihan_diterbitkan','tagihan_lunas','tagihan_jatuh_tempo','pembayaran_diterima') not null;`,
    );

    // --- Data berjalan ---
    //
    // Pesanan yang sekarang berstatus 'diproses' atau 'dikirim' lahir di alur
    // pascabayar, jadi belum punya tagihan. Dibiarkan begitu, keduanya MACET:
    // ship() menolak pesanan tanpa tagihan lunas, dan complete() menolak pesanan
    // tanpa tagihan. Jadi tagihan prabayarnya dibuatkan di sini.
    //
    // Biaya layanannya ikut dibebankan, meniru hitungBiayaLayanan() persis: bulatkan
    // biaya, ambil yang terbesar dengan minimum yang juga dibulatkan, lalu cap pada
    // floor(nilai barang). ROUND MySQL dan Math.round JS sama untuk nilai positif,
    // dan nilai barang di sini selalu positif. Dilakukan lebih dulu supaya
    // order_invoice bisa menyalin fee_amount yang sudah terisi.
    this.addSql(
      `update \`orders\` o set o.\`fee_amount\` = case when o.\`fee_type\` is null or o.\`fee_value\` is null or o.\`fee_value\` <= 0 then 0 else least(greatest(round(case when o.\`fee_type\` = 'persentase' then o.\`unit_price\` * o.\`quantity\` * o.\`fee_value\` / 100 else o.\`fee_value\` end), round(coalesce(o.\`fee_minimum\`, 0))), floor(o.\`unit_price\` * o.\`quantity\`)) end, o.\`fee_charged_at\` = utc_timestamp() where o.\`status\` in ('diproses','dikirim') and o.\`fee_charged_at\` is null;`,
    );

    // Nomor tagihan diturunkan dari nomor pesanan (PO-YYMM-NNN -> INV-YYMM-NNN),
    // sama dengan nomorTagihanDariPesanan(). Jatuh tempo 7 hari dari sekarang, bukan
    // dari tanggal pesanan: memberi tenggat yang sudah lewat untuk tagihan yang baru
    // pertama kali terlihat dapur akan langsung memblokir pengadaannya.
    //
    // credit_applied 0: buku besar kredit baru lahir di migrasi ini, jadi belum ada
    // dapur yang punya saldo. Pesanan 'dikirim' ikut dibuatkan tagihan menunggu
    // pembayaran -- barangnya memang sudah jalan, tapi membiarkannya tanpa tagihan
    // berarti tengkulak tidak akan pernah dicatat berhak atas setorannya.
    this.addSql(
      `insert into \`order_invoice\` (\`id\`, \`created_at\`, \`updated_at\`, \`order_id\`, \`kitchen_id\`, \`invoice_number\`, \`goods_amount\`, \`fee_amount\`, \`credit_applied\`, \`total_amount\`, \`status\`, \`due_at\`, \`method_code\`, \`link_attempt\`, \`needs_review\`) select uuid(), utc_timestamp(), utc_timestamp(), o.\`id\`, o.\`kitchen_id\`, replace(o.\`order_number\`, 'PO-', 'INV-'), round(o.\`unit_price\` * o.\`quantity\`, 2), o.\`fee_amount\`, 0, round(o.\`unit_price\` * o.\`quantity\` + o.\`fee_amount\`, 2), 'menunggu_pembayaran', date_add(utc_timestamp(), interval 7 day), 'QRIS', 0, false from \`orders\` o left join \`order_invoice\` i on i.\`order_id\` = o.\`id\` where o.\`status\` in ('diproses','dikirim') and i.\`id\` is null;`,
    );
  }

  override down(): void | Promise<void> {
    // Baris bertipe baru dihapus dulu, kalau tidak enum lama jadi tidak valid.
    this.addSql(
      `delete from \`notification\` where \`type\` in ('tagihan_prabayar','pembayaran_diterima');`,
    );
    this.addSql(
      `alter table \`notification\` modify \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis','stok_menipis','sengketa_dibuka','sengketa_pesan','sengketa_usulan','sengketa_usulan_ditolak','sengketa_eskalasi','sengketa_selesai','tagihan_diterbitkan','tagihan_lunas','tagihan_jatuh_tempo') not null;`,
    );

    // Tagihan yang lahir dari backfill dibuang: pesanannya belum selesai, jadi di
    // alur pascabayar ia memang tidak boleh punya tagihan.
    this.addSql(
      `delete i from \`order_invoice\` i join \`orders\` o on o.\`id\` = i.\`order_id\` where o.\`status\` in ('diproses','dikirim');`,
    );
    this.addSql(
      `alter table \`order_invoice\` modify \`status\` enum('ditahan','menunggu_pembayaran','lunas','batal') not null default 'ditahan';`,
    );

    this.addSql(
      `alter table \`setoran_tengkulak\` drop column \`needs_review\`;`,
    );
    this.addSql(
      `alter table \`order_invoice\` drop column \`credit_applied\`;`,
    );

    this.addSql(
      `alter table \`kitchen_credit_entry\` drop foreign key \`kitchen_credit_entry_kitchen_id_foreign\`;`,
    );
    this.addSql(
      `alter table \`kitchen_credit_entry\` drop foreign key \`kitchen_credit_entry_order_id_foreign\`;`,
    );
    this.addSql(
      `alter table \`kitchen_credit_entry\` drop foreign key \`kitchen_credit_entry_invoice_id_foreign\`;`,
    );
    this.addSql(`drop table if exists \`kitchen_credit_entry\`;`);
  }
}
