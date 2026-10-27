import { Migration } from '@mikro-orm/migrations';

// Permintaan hubung dapur ke tengkulak yang harus disetujui tengkulak.
export class Migration20261028090000_tengkulak_link_request extends Migration {

  override name = 'Migration20261028090000_tengkulak_link_request';

  override up(): void | Promise<void> {
    this.addSql(`create table \`tengkulak_link_request\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`tengkulak_id\` varchar(36) not null, \`kitchen_id\` varchar(36) not null, \`requested_by_id\` varchar(36) null, \`status\` enum('menunggu','diterima','ditolak') not null default 'menunggu', \`responded_at\` datetime null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`tengkulak_link_request\` add index \`tengkulak_link_request_tengkulak_id_index\` (\`tengkulak_id\`);`);
    this.addSql(`alter table \`tengkulak_link_request\` add index \`tengkulak_link_request_kitchen_id_index\` (\`kitchen_id\`);`);
    this.addSql(`alter table \`tengkulak_link_request\` add index \`tengkulak_link_request_requested_by_id_index\` (\`requested_by_id\`);`);
    this.addSql(`alter table \`tengkulak_link_request\` add index \`tengkulak_link_request_status_index\` (\`status\`);`);
    this.addSql(`alter table \`tengkulak_link_request\` add constraint \`tengkulak_link_request_tengkulak_id_foreign\` foreign key (\`tengkulak_id\`) references \`tengkulak\` (\`id\`) on delete cascade;`);
    this.addSql(`alter table \`tengkulak_link_request\` add constraint \`tengkulak_link_request_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`) on delete cascade;`);
    this.addSql(`alter table \`tengkulak_link_request\` add constraint \`tengkulak_link_request_requested_by_id_foreign\` foreign key (\`requested_by_id\`) references \`user\` (\`id\`) on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`tengkulak_link_request\`;`);
  }

}
