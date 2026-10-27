import { Migration } from '@mikro-orm/migrations';

// Permintaan kebutuhan bahan pangan dari dapur (SCM#37).
export class Migration20261027100000_permintaan extends Migration {

  override name = 'Migration20261027100000_permintaan';

  override up(): void | Promise<void> {
    this.addSql(`create table \`permintaan\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`request_number\` varchar(255) not null, \`status\` enum('terbuka','terpenuhi','dibatalkan') not null default 'terbuka', \`kitchen_id\` varchar(36) not null, \`item_name\` varchar(255) not null, \`kategori_id\` varchar(36) not null, \`satuan_id\` varchar(36) not null, \`quantity\` int not null, \`needed_date\` date not null, \`note\` text null, \`cancellation_reason\` text null, \`closed_at\` datetime null, \`created_by_id\` varchar(36) null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`permintaan\` add unique \`permintaan_request_number_unique\` (\`request_number\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_status_index\` (\`status\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_kitchen_id_index\` (\`kitchen_id\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_kategori_id_index\` (\`kategori_id\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_satuan_id_index\` (\`satuan_id\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_needed_date_index\` (\`needed_date\`);`);
    this.addSql(`alter table \`permintaan\` add index \`permintaan_created_by_id_index\` (\`created_by_id\`);`);
    this.addSql(`alter table \`permintaan\` add constraint \`permintaan_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`);`);
    this.addSql(`alter table \`permintaan\` add constraint \`permintaan_kategori_id_foreign\` foreign key (\`kategori_id\`) references \`master_kategori\` (\`id\`);`);
    this.addSql(`alter table \`permintaan\` add constraint \`permintaan_satuan_id_foreign\` foreign key (\`satuan_id\`) references \`master_satuan\` (\`id\`);`);
    this.addSql(`alter table \`permintaan\` add constraint \`permintaan_created_by_id_foreign\` foreign key (\`created_by_id\`) references \`user\` (\`id\`) on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`permintaan\`;`);
  }

}
