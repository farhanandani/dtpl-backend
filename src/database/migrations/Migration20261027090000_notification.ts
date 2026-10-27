import { Migration } from '@mikro-orm/migrations';

// Notifikasi in-app untuk aktivitas pesanan dan stok habis, satu baris per penerima.
export class Migration20261027090000_notification extends Migration {

  override name = 'Migration20261027090000_notification';

  override up(): void | Promise<void> {
    this.addSql(`create table \`notification\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`recipient_id\` varchar(36) not null, \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis') not null, \`title\` varchar(255) not null, \`message\` text not null, \`order_id\` varchar(36) null, \`product_id\` varchar(36) null, \`is_read\` tinyint(1) not null default false, \`read_at\` datetime null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`notification\` add index \`notification_recipient_id_index\` (\`recipient_id\`);`);
    this.addSql(`alter table \`notification\` add index \`notification_order_id_index\` (\`order_id\`);`);
    this.addSql(`alter table \`notification\` add index \`notification_product_id_index\` (\`product_id\`);`);
    this.addSql(`alter table \`notification\` add index \`notification_recipient_id_is_read_created_at_index\` (\`recipient_id\`, \`is_read\`, \`created_at\`);`);
    this.addSql(`alter table \`notification\` add constraint \`notification_recipient_id_foreign\` foreign key (\`recipient_id\`) references \`user\` (\`id\`) on delete cascade;`);
    this.addSql(`alter table \`notification\` add constraint \`notification_order_id_foreign\` foreign key (\`order_id\`) references \`orders\` (\`id\`) on delete set null;`);
    this.addSql(`alter table \`notification\` add constraint \`notification_product_id_foreign\` foreign key (\`product_id\`) references \`product\` (\`id\`) on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`notification\`;`);
  }

}
