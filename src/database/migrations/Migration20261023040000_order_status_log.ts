import { Migration } from '@mikro-orm/migrations';

// Riwayat perubahan status pesanan beserta waktunya (SCM#16).
export class Migration20261023040000_order_status_log extends Migration {

  override name = 'Migration20261023040000_order_status_log';

  override up(): void | Promise<void> {
    this.addSql(`create table \`order_status_log\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`order_id\` varchar(36) not null, \`status\` enum('menunggu','diproses','dikirim','selesai','ditolak') not null, \`note\` text null, \`changed_by_id\` varchar(36) null, \`changed_at\` datetime(3) not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`order_status_log\` add index \`order_status_log_order_id_index\` (\`order_id\`);`);
    this.addSql(`alter table \`order_status_log\` add index \`order_status_log_changed_by_id_index\` (\`changed_by_id\`);`);
    this.addSql(`alter table \`order_status_log\` add index \`order_status_log_changed_at_index\` (\`changed_at\`);`);
    this.addSql(`alter table \`order_status_log\` add constraint \`order_status_log_order_id_foreign\` foreign key (\`order_id\`) references \`orders\` (\`id\`) on delete cascade;`);
    this.addSql(`alter table \`order_status_log\` add constraint \`order_status_log_changed_by_id_foreign\` foreign key (\`changed_by_id\`) references \`user\` (\`id\`) on delete set null;`);

    // Pesanan lama: catat saat dibuat, dan status terakhirnya pada waktu perubahan terakhir.
    this.addSql(`insert into \`order_status_log\` (\`id\`, \`created_at\`, \`updated_at\`, \`order_id\`, \`status\`, \`note\`, \`changed_by_id\`, \`changed_at\`) select uuid(), now(), now(), \`id\`, 'menunggu', null, \`created_by_id\`, \`created_at\` from \`orders\`;`);
    this.addSql(`insert into \`order_status_log\` (\`id\`, \`created_at\`, \`updated_at\`, \`order_id\`, \`status\`, \`note\`, \`changed_by_id\`, \`changed_at\`) select uuid(), now(), now(), \`id\`, \`status\`, \`rejection_reason\`, null, \`updated_at\` from \`orders\` where \`status\` <> 'menunggu';`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`order_status_log\`;`);
  }

}
