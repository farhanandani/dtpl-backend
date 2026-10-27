import { Migration } from '@mikro-orm/migrations';

// Melanjutkan skema hasil migration 1-8 (initial_migration s.d. kitchen_kepala_dapur_nullable):
// tengkulak, produk & foto (berurutan), pesanan, riwayat stok, akuntan dapur, jenis satuan, dan pengunggah file.
// Sengaja tidak menyentuh user_kitchens, user.password, dan kitchen.kepala_dapur_id (tetap nullable).
export class Migration20261023020000_sync_schema_sprint2 extends Migration {

  override name = 'Migration20261023020000_sync_schema_sprint2';

  override up(): void | Promise<void> {
    this.addSql(`create table \`tengkulak\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`name\` varchar(255) not null, \`business_type\` varchar(255) null, \`phone\` varchar(255) null, \`address\` varchar(255) null, \`postal_code\` varchar(255) null, \`email\` varchar(255) null, \`user_id\` varchar(36) null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`tengkulak\` add unique \`tengkulak_phone_unique\` (\`phone\`);`);
    this.addSql(`alter table \`tengkulak\` add unique \`tengkulak_user_id_unique\` (\`user_id\`);`);

    this.addSql(`create table \`product\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`name\` varchar(255) not null, \`description\` text null, \`kategori_id\` varchar(36) not null, \`satuan_id\` varchar(36) not null, \`gram_per_unit\` numeric(12,2) null, \`price\` numeric(15,2) not null, \`stock\` int not null default 0, \`low_stock_threshold\` int null, \`is_visible\` tinyint(1) not null default true, \`tengkulak_id\` varchar(36) not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`product\` add index \`product_kategori_id_index\` (\`kategori_id\`);`);
    this.addSql(`alter table \`product\` add index \`product_satuan_id_index\` (\`satuan_id\`);`);
    this.addSql(`alter table \`product\` add index \`product_tengkulak_id_index\` (\`tengkulak_id\`);`);

    this.addSql(`create table \`tengkulak_kitchens\` (\`tengkulak_id\` varchar(36) not null, \`kitchen_id\` varchar(36) not null, primary key (\`tengkulak_id\`, \`kitchen_id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`tengkulak_kitchens\` add index \`tengkulak_kitchens_tengkulak_id_index\` (\`tengkulak_id\`);`);
    this.addSql(`alter table \`tengkulak_kitchens\` add index \`tengkulak_kitchens_kitchen_id_index\` (\`kitchen_id\`);`);

    this.addSql(`create table \`orders\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`order_number\` varchar(255) not null, \`status\` enum('menunggu','diproses','dikirim','selesai','ditolak') not null default 'menunggu', \`kitchen_id\` varchar(36) not null, \`tengkulak_id\` varchar(36) not null, \`product_id\` varchar(36) not null, \`quantity\` int not null, \`unit_price\` numeric(15,2) not null, \`total_price\` numeric(15,2) not null, \`delivery_date\` date not null, \`note\` text null, \`rejection_reason\` text null, \`created_by_id\` varchar(36) null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`orders\` add unique \`orders_order_number_unique\` (\`order_number\`);`);
    this.addSql(`alter table \`orders\` add index \`orders_kitchen_id_index\` (\`kitchen_id\`);`);
    this.addSql(`alter table \`orders\` add index \`orders_tengkulak_id_index\` (\`tengkulak_id\`);`);
    this.addSql(`alter table \`orders\` add index \`orders_product_id_index\` (\`product_id\`);`);
    this.addSql(`alter table \`orders\` add index \`orders_created_by_id_index\` (\`created_by_id\`);`);

    this.addSql(`create table \`stock_movement\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`product_id\` varchar(36) not null, \`type\` enum('stok_awal','panen','pesanan','pesanan_ditolak') not null, \`quantity\` int not null, \`stock_after\` int not null, \`note\` varchar(255) null, \`order_id\` varchar(36) null, \`created_by_id\` varchar(36) null, \`recorded_at\` datetime(3) not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`stock_movement\` add index \`stock_movement_product_id_index\` (\`product_id\`);`);
    this.addSql(`alter table \`stock_movement\` add index \`stock_movement_order_id_index\` (\`order_id\`);`);
    this.addSql(`alter table \`stock_movement\` add index \`stock_movement_created_by_id_index\` (\`created_by_id\`);`);
    this.addSql(`alter table \`stock_movement\` add index \`stock_movement_recorded_at_index\` (\`recorded_at\`);`);

    this.addSql(`create table \`kitchen_akuntan\` (\`kitchen_id\` varchar(36) not null, \`user_id\` varchar(36) not null, primary key (\`kitchen_id\`, \`user_id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`kitchen_akuntan\` add index \`kitchen_akuntan_kitchen_id_index\` (\`kitchen_id\`);`);
    this.addSql(`alter table \`kitchen_akuntan\` add index \`kitchen_akuntan_user_id_index\` (\`user_id\`);`);

    this.addSql(`create table \`product_photos\` (\`id\` int unsigned not null auto_increment primary key, \`product_id\` varchar(36) not null, \`files_id\` varchar(36) not null) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`product_photos\` add index \`product_photos_product_id_index\` (\`product_id\`);`);
    this.addSql(`alter table \`product_photos\` add index \`product_photos_files_id_index\` (\`files_id\`);`);

    this.addSql(`alter table \`tengkulak\` add constraint \`tengkulak_user_id_foreign\` foreign key (\`user_id\`) references \`user\` (\`id\`) on delete set null;`);

    this.addSql(`alter table \`product\` add constraint \`product_kategori_id_foreign\` foreign key (\`kategori_id\`) references \`master_kategori\` (\`id\`);`);
    this.addSql(`alter table \`product\` add constraint \`product_satuan_id_foreign\` foreign key (\`satuan_id\`) references \`master_satuan\` (\`id\`);`);
    this.addSql(`alter table \`product\` add constraint \`product_tengkulak_id_foreign\` foreign key (\`tengkulak_id\`) references \`tengkulak\` (\`id\`);`);
    this.addSql(`alter table \`product\` add constraint \`product_stock_non_negative\` check (stock >= 0);`);

    this.addSql(`alter table \`tengkulak_kitchens\` add constraint \`tengkulak_kitchens_tengkulak_id_foreign\` foreign key (\`tengkulak_id\`) references \`tengkulak\` (\`id\`) on update cascade on delete cascade;`);
    this.addSql(`alter table \`tengkulak_kitchens\` add constraint \`tengkulak_kitchens_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`) on update cascade on delete cascade;`);

    this.addSql(`alter table \`orders\` add constraint \`orders_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`);`);
    this.addSql(`alter table \`orders\` add constraint \`orders_tengkulak_id_foreign\` foreign key (\`tengkulak_id\`) references \`tengkulak\` (\`id\`);`);
    this.addSql(`alter table \`orders\` add constraint \`orders_product_id_foreign\` foreign key (\`product_id\`) references \`product\` (\`id\`);`);
    this.addSql(`alter table \`orders\` add constraint \`orders_created_by_id_foreign\` foreign key (\`created_by_id\`) references \`user\` (\`id\`) on delete set null;`);

    this.addSql(`alter table \`stock_movement\` add constraint \`stock_movement_product_id_foreign\` foreign key (\`product_id\`) references \`product\` (\`id\`) on delete cascade;`);
    this.addSql(`alter table \`stock_movement\` add constraint \`stock_movement_order_id_foreign\` foreign key (\`order_id\`) references \`orders\` (\`id\`) on delete set null;`);
    this.addSql(`alter table \`stock_movement\` add constraint \`stock_movement_created_by_id_foreign\` foreign key (\`created_by_id\`) references \`user\` (\`id\`) on delete set null;`);

    this.addSql(`alter table \`kitchen_akuntan\` add constraint \`kitchen_akuntan_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`) on update cascade on delete cascade;`);
    this.addSql(`alter table \`kitchen_akuntan\` add constraint \`kitchen_akuntan_user_id_foreign\` foreign key (\`user_id\`) references \`user\` (\`id\`) on update cascade on delete cascade;`);

    this.addSql(`alter table \`product_photos\` add constraint \`product_photos_product_id_foreign\` foreign key (\`product_id\`) references \`product\` (\`id\`) on update cascade on delete cascade;`);
    this.addSql(`alter table \`product_photos\` add constraint \`product_photos_files_id_foreign\` foreign key (\`files_id\`) references \`files\` (\`id\`) on update cascade on delete cascade;`);

    this.addSql(`alter table \`master_satuan\` add \`type\` enum('baku','turunan') not null default 'baku';`);

    this.addSql(`alter table \`files\` add \`uploaded_by_id\` varchar(36) null;`);
    this.addSql(`alter table \`files\` add constraint \`files_uploaded_by_id_foreign\` foreign key (\`uploaded_by_id\`) references \`user\` (\`id\`) on delete set null;`);
    this.addSql(`alter table \`files\` add index \`files_uploaded_by_id_index\` (\`uploaded_by_id\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`files\` drop foreign key \`files_uploaded_by_id_foreign\`;`);
    this.addSql(`alter table \`files\` drop index \`files_uploaded_by_id_index\`;`);
    this.addSql(`alter table \`files\` drop column \`uploaded_by_id\`;`);
    this.addSql(`alter table \`master_satuan\` drop column \`type\`;`);

    this.addSql(`drop table if exists \`product_photos\`;`);
    this.addSql(`drop table if exists \`kitchen_akuntan\`;`);
    this.addSql(`drop table if exists \`stock_movement\`;`);
    this.addSql(`drop table if exists \`orders\`;`);
    this.addSql(`drop table if exists \`tengkulak_kitchens\`;`);
    this.addSql(`drop table if exists \`product\`;`);
    this.addSql(`drop table if exists \`tengkulak\`;`);
  }

}
