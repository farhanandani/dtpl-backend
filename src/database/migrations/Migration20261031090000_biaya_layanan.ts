import { Migration } from '@mikro-orm/migrations';

// Biaya layanan platform: aturan yang diatur Superadmin, dan tarif yang dibekukan
// pada setiap pesanan beserta biaya yang dibebankan saat pesanan selesai.

// Aturan bawaan 2,5% untuk semua dapur. Tanpa baris ini, pesanan yang dibuat sebelum
// Superadmin membuat aturan akan terbekukan tanpa tarif dan tidak pernah dikenai biaya.
// id dipatok supaya down() bisa menghapus tepat baris ini.
const DEFAULT_RULE_ID = '0199a7c0-5b2e-7a10-9f3d-0c1e2f3a4b50';
export class Migration20261031090000_biaya_layanan extends Migration {
  override name = 'Migration20261031090000_biaya_layanan';

  override up(): void | Promise<void> {
    this.addSql(
      `create table \`biaya_layanan_rule\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`name\` varchar(255) not null, \`scope\` enum('semua_dapur','dapur_tertentu') not null, \`kitchen_id\` varchar(36) null, \`calculation_type\` enum('persentase','tetap') not null, \`value\` numeric(15,2) not null, \`minimum_fee\` numeric(15,2) not null default 0, \`is_active\` tinyint(1) not null default true, \`description\` text null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`,
    );
    this.addSql(
      `alter table \`biaya_layanan_rule\` add index \`biaya_layanan_rule_scope_is_active_index\` (\`scope\`, \`is_active\`);`,
    );
    this.addSql(
      `alter table \`biaya_layanan_rule\` add index \`biaya_layanan_rule_kitchen_id_is_active_index\` (\`kitchen_id\`, \`is_active\`);`,
    );
    this.addSql(
      `alter table \`biaya_layanan_rule\` add constraint \`biaya_layanan_rule_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`) on delete cascade;`,
    );

    // Pesanan lama sengaja dibiarkan fee_type/fee_value null dan fee_amount 0: membekukan
    // tarif ke belakang sama dengan mengarang pendapatan yang tidak pernah ditagih.
    this.addSql(
      `alter table \`orders\` add \`fee_rule_id\` varchar(36) null, add \`fee_type\` enum('persentase','tetap') null, add \`fee_value\` numeric(15,2) null, add \`fee_minimum\` numeric(15,2) null, add \`fee_amount\` numeric(15,2) not null default 0, add \`fee_charged_at\` datetime null;`,
    );
    this.addSql(
      `alter table \`orders\` add index \`orders_fee_rule_id_index\` (\`fee_rule_id\`);`,
    );
    this.addSql(
      `alter table \`orders\` add index \`orders_fee_charged_at_index\` (\`fee_charged_at\`);`,
    );
    this.addSql(
      `alter table \`orders\` add constraint \`orders_fee_rule_id_foreign\` foreign key (\`fee_rule_id\`) references \`biaya_layanan_rule\` (\`id\`) on delete set null;`,
    );

    this.addSql(
      `insert into \`biaya_layanan_rule\` (\`id\`, \`created_at\`, \`updated_at\`, \`name\`, \`scope\`, \`kitchen_id\`, \`calculation_type\`, \`value\`, \`minimum_fee\`, \`is_active\`, \`description\`) values ('${DEFAULT_RULE_ID}', UTC_TIMESTAMP(), UTC_TIMESTAMP(), 'Biaya layanan standar', 'semua_dapur', null, 'persentase', 2.50, 500.00, true, 'Tarif bawaan 2,5% dari nilai barang, minimum Rp 500 per transaksi supaya biaya gateway QRIS (0,7% + Rp 300) tidak membuat margin negatif.');`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table \`orders\` drop foreign key \`orders_fee_rule_id_foreign\`;`,
    );
    this.addSql(
      `alter table \`orders\` drop index \`orders_fee_rule_id_index\`;`,
    );
    this.addSql(
      `alter table \`orders\` drop index \`orders_fee_charged_at_index\`;`,
    );
    this.addSql(
      `alter table \`orders\` drop column \`fee_rule_id\`, drop column \`fee_type\`, drop column \`fee_value\`, drop column \`fee_minimum\`, drop column \`fee_amount\`, drop column \`fee_charged_at\`;`,
    );
    this.addSql(
      `delete from \`biaya_layanan_rule\` where \`id\` = '${DEFAULT_RULE_ID}';`,
    );
    this.addSql(`drop table if exists \`biaya_layanan_rule\`;`);
  }
}
