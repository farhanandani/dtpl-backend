import { Migration } from '@mikro-orm/migrations';

export class Migration20261027090000_tengkulak_operational_area extends Migration {

  override name = 'Migration20261027090000_tengkulak_operational_area';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`tengkulak\` add \`operational_area\` varchar(255) null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`tengkulak\` drop column \`operational_area\`;`);
  }

}
