import { Migration } from '@mikro-orm/migrations';

// Open tender: permintaan kebutuhan dapur (SCM#37), penawaran tengkulak (SCM#38),
// dan pesanan yang terbentuk dari penawaran terpilih (orders.permintaan_id).
export class Migration20261028100000_permintaan_penawaran extends Migration {

  override name = 'Migration20261028100000_permintaan_penawaran';

  override up(): void | Promise<void> {
    this.addSql(`create table \`permintaan\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`request_number\` varchar(255) not null, \`status\` enum('terbuka','terpenuhi','dibatalkan','kedaluwarsa') not null default 'terbuka', \`kitchen_id\` varchar(36) not null, \`item_name\` varchar(255) not null, \`kategori_id\` varchar(36) not null, \`satuan_id\` varchar(36) not null, \`quantity\` int not null, \`min_quality\` text not null, \`needed_date\` date not null, \`offer_deadline\` date not null, \`note\` text null, \`cancellation_reason\` text null, \`closed_at\` datetime null, \`created_by_id\` varchar(36) null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`permintaan\` add unique \`permintaan_request_number_unique\` (\`request_number\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_status_index\` (\`status\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_kitchen_id_index\` (\`kitchen_id\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_kategori_id_index\` (\`kategori_id\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_satuan_id_index\` (\`satuan_id\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_needed_date_index\` (\`needed_date\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_offer_deadline_index\` (\`offer_deadline\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_created_by_id_index\` (\`created_by_id\`);`);
    this.addSql(`create table \`penawaran\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`permintaan_id\` varchar(36) not null, \`tengkulak_id\` varchar(36) not null, \`product_id\` varchar(36) not null, \`status\` enum('diajukan','dipilih','ditolak','ditarik') not null default 'diajukan', \`quantity\` int not null, \`unit_price\` numeric(15,2) not null, \`estimated_delivery_date\` date not null, \`note\` text null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`penawaran\` add index \`penawaran_permintaan_id_index\` (\`permintaan_id\`);`);
    this.addSql(`alter table \`penawaran\` add index \`penawaran_tengkulak_id_index\` (\`tengkulak_id\`);`);
    this.addSql(`alter table \`penawaran\` add index \`penawaran_product_id_index\` (\`product_id\`);`);
    this.addSql(`alter table \`penawaran\` add index \`penawaran_status_index\` (\`status\`);`);
    this.addSql(`alter table \`permintaan\` add constraint \`permintaan_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`);`);
    this.addSql(`alter table \`permintaan\` add constraint \`permintaan_kategori_id_foreign\` foreign key (\`kategori_id\`) references \`master_kategori\` (\`id\`);`);
    this.addSql(`alter table \`permintaan\` add constraint \`permintaan_satuan_id_foreign\` foreign key (\`satuan_id\`) references \`master_satuan\` (\`id\`);`);
    this.addSql(`alter table \`permintaan\` add constraint \`permintaan_created_by_id_foreign\` foreign key (\`created_by_id\`) references \`user\` (\`id\`) on delete set null;`);
    this.addSql(`alter table \`penawaran\` add constraint \`penawaran_permintaan_id_foreign\` foreign key (\`permintaan_id\`) references \`permintaan\` (\`id\`);`);
    this.addSql(`alter table \`penawaran\` add constraint \`penawaran_tengkulak_id_foreign\` foreign key (\`tengkulak_id\`) references \`tengkulak\` (\`id\`);`);
    this.addSql(`alter table \`penawaran\` add constraint \`penawaran_product_id_foreign\` foreign key (\`product_id\`) references \`product\` (\`id\`);`);
    this.addSql(`alter table \`orders\` add \`permintaan_id\` varchar(36) null;`);
    this.addSql(`alter table \`orders\` add constraint \`orders_permintaan_id_foreign\` foreign key (\`permintaan_id\`) references \`permintaan\` (\`id\`) on delete set null;`);
    this.addSql(`alter table \`orders\` add index \`orders_permintaan_id_index\` (\`permintaan_id\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`orders\` drop foreign key \`orders_permintaan_id_foreign\`;`);
    this.addSql(`alter table \`orders\` drop index \`orders_permintaan_id_index\`;`);
    this.addSql(`alter table \`orders\` drop column \`permintaan_id\`;`);
    this.addSql(`drop table if exists \`penawaran\`;`);
    this.addSql(`drop table if exists \`permintaan\`;`);
  }

}
