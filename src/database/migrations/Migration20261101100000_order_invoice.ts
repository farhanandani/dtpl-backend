import { Migration } from '@mikro-orm/migrations';

// Tagihan QRIS per pesanan dan log mentah event webhook Sumopod yang diterima.
export class Migration20261101100000_order_invoice extends Migration {
  override name = 'Migration20261101100000_order_invoice';

  override up(): void | Promise<void> {
    this.addSql(
      `create table \`order_invoice\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`order_id\` varchar(36) not null, \`kitchen_id\` varchar(36) not null, \`invoice_number\` varchar(255) not null, \`goods_amount\` numeric(15,2) not null, \`fee_amount\` numeric(15,2) not null, \`total_amount\` numeric(15,2) not null, \`status\` enum('ditahan','menunggu_pembayaran','lunas','batal') not null default 'ditahan', \`due_at\` datetime not null, \`paid_at\` datetime null, \`paid_amount\` numeric(15,2) null, \`gateway_fee\` numeric(15,2) null, \`net_amount\` numeric(15,2) null, \`settled_at\` datetime null, \`needs_review\` tinyint(1) not null default false, \`gateway_payment_id\` varchar(255) null, \`gateway_order_id\` varchar(255) null, \`payment_url\` text null, \`payment_code\` varchar(255) null, \`payment_code_type\` varchar(255) null, \`payment_channel_used\` varchar(255) null, \`link_expires_at\` datetime null, \`link_attempt\` int not null default 0, \`method_code\` varchar(255) not null default 'QRIS', \`overdue_notified_at\` datetime null, \`last_event_at\` datetime null, \`cancel_reason\` text null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`,
    );
    this.addSql(
      `alter table \`order_invoice\` add unique \`order_invoice_order_id_unique\` (\`order_id\`);`,
    );
    this.addSql(
      `alter table \`order_invoice\` add unique \`order_invoice_invoice_number_unique\` (\`invoice_number\`);`,
    );
    this.addSql(
      `alter table \`order_invoice\` add index \`order_invoice_kitchen_id_status_index\` (\`kitchen_id\`, \`status\`);`,
    );
    this.addSql(
      `alter table \`order_invoice\` add index \`order_invoice_status_due_at_index\` (\`status\`, \`due_at\`);`,
    );
    this.addSql(
      `alter table \`order_invoice\` add index \`order_invoice_gateway_order_id_index\` (\`gateway_order_id\`);`,
    );
    this.addSql(
      `alter table \`order_invoice\` add constraint \`order_invoice_order_id_foreign\` foreign key (\`order_id\`) references \`orders\` (\`id\`) on delete cascade;`,
    );
    this.addSql(
      `alter table \`order_invoice\` add constraint \`order_invoice_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`) on delete cascade;`,
    );

    this.addSql(
      `create table \`payment_webhook_event\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`external_id\` varchar(255) not null, \`event_type\` varchar(255) not null, \`payload\` json not null, \`invoice_id\` varchar(36) null, \`processed_at\` datetime null, \`error\` text null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`,
    );
    this.addSql(
      `alter table \`payment_webhook_event\` add unique \`payment_webhook_event_external_id_unique\` (\`external_id\`);`,
    );
    this.addSql(
      `alter table \`payment_webhook_event\` add index \`payment_webhook_event_invoice_id_index\` (\`invoice_id\`);`,
    );
    this.addSql(
      `alter table \`payment_webhook_event\` add constraint \`payment_webhook_event_invoice_id_foreign\` foreign key (\`invoice_id\`) references \`order_invoice\` (\`id\`) on delete set null;`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table \`payment_webhook_event\` drop foreign key \`payment_webhook_event_invoice_id_foreign\`;`,
    );
    this.addSql(
      `alter table \`payment_webhook_event\` drop index \`payment_webhook_event_invoice_id_index\`;`,
    );
    this.addSql(
      `alter table \`payment_webhook_event\` drop index \`payment_webhook_event_external_id_unique\`;`,
    );
    this.addSql(`drop table if exists \`payment_webhook_event\`;`);

    this.addSql(
      `alter table \`order_invoice\` drop foreign key \`order_invoice_order_id_foreign\`;`,
    );
    this.addSql(
      `alter table \`order_invoice\` drop foreign key \`order_invoice_kitchen_id_foreign\`;`,
    );
    this.addSql(
      `alter table \`order_invoice\` drop index \`order_invoice_order_id_unique\`;`,
    );
    this.addSql(
      `alter table \`order_invoice\` drop index \`order_invoice_invoice_number_unique\`;`,
    );
    this.addSql(
      `alter table \`order_invoice\` drop index \`order_invoice_kitchen_id_status_index\`;`,
    );
    this.addSql(
      `alter table \`order_invoice\` drop index \`order_invoice_status_due_at_index\`;`,
    );
    this.addSql(
      `alter table \`order_invoice\` drop index \`order_invoice_gateway_order_id_index\`;`,
    );
    this.addSql(`drop table if exists \`order_invoice\`;`);
  }
}
