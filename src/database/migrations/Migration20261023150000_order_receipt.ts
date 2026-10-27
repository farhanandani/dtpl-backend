import { Migration } from '@mikro-orm/migrations';

// Konfirmasi penerimaan pesanan oleh dapur: jumlah diterima, kondisi, dan catatan (SCM#39).
export class Migration20261023150000_order_receipt extends Migration {

  override name = 'Migration20261023150000_order_receipt';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`orders\` add \`received_quantity\` int null, add \`receipt_condition\` enum('sesuai','tidak_sesuai') null, add \`receipt_note\` text null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`orders\` drop column \`received_quantity\`, drop column \`receipt_condition\`, drop column \`receipt_note\`;`);
  }

}
