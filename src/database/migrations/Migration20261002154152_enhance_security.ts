import { Migration } from '@mikro-orm/migrations';

export class Migration20261002154152_enhance_security extends Migration {

  override name = 'Migration20261002154152_enhance_security';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`user\` add \`token_version\` int not null default 0;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`user\` drop column \`token_version\`;`);
  }

}
