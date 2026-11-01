import { Migration } from '@mikro-orm/migrations';

// Catatan kewajiban setoran ke tengkulak, lahir saat tagihan dapur lunas.
// Tanpa integrasi payout: transfernya manual oleh Superadmin.
export class Migration20261101110000_setoran_tengkulak extends Migration {
  override name = 'Migration20261101110000_setoran_tengkulak';

  override up(): void | Promise<void> {
    this.addSql(
      `create table \`setoran_tengkulak\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`invoice_id\` varchar(36) not null, \`tengkulak_id\` varchar(36) not null, \`amount\` numeric(15,2) not null, \`status\` enum('menunggu','sudah_ditransfer') not null default 'menunggu', \`settled_at\` datetime null, \`settled_by_id\` varchar(36) null, \`note\` text null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`,
    );
    this.addSql(
      `alter table \`setoran_tengkulak\` add unique \`setoran_tengkulak_invoice_id_unique\` (\`invoice_id\`);`,
    );
    this.addSql(
      `alter table \`setoran_tengkulak\` add index \`setoran_tengkulak_status_created_at_index\` (\`status\`, \`created_at\`);`,
    );
    this.addSql(
      `alter table \`setoran_tengkulak\` add index \`setoran_tengkulak_tengkulak_id_status_index\` (\`tengkulak_id\`, \`status\`);`,
    );
    this.addSql(
      `alter table \`setoran_tengkulak\` add index \`setoran_tengkulak_settled_by_id_index\` (\`settled_by_id\`);`,
    );
    this.addSql(
      `alter table \`setoran_tengkulak\` add constraint \`setoran_tengkulak_invoice_id_foreign\` foreign key (\`invoice_id\`) references \`order_invoice\` (\`id\`) on delete cascade;`,
    );
    this.addSql(
      `alter table \`setoran_tengkulak\` add constraint \`setoran_tengkulak_tengkulak_id_foreign\` foreign key (\`tengkulak_id\`) references \`tengkulak\` (\`id\`) on update cascade;`,
    );
    this.addSql(
      `alter table \`setoran_tengkulak\` add constraint \`setoran_tengkulak_settled_by_id_foreign\` foreign key (\`settled_by_id\`) references \`user\` (\`id\`) on delete set null;`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`setoran_tengkulak\`;`);
  }
}
