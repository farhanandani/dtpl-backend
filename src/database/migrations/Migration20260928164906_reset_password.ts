import { Migration } from '@mikro-orm/migrations';

export class Migration20260928164906_reset_password extends Migration {

  override name = 'Migration20260928164906_reset_password';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`user\` add \`reset_password_token_hash\` varchar(255) null, add \`reset_password_expires_at\` datetime null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`user\` drop column \`reset_password_token_hash\`, drop column \`reset_password_expires_at\`;`);
  }

}
