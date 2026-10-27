import { Migration } from '@mikro-orm/migrations';

export class Migration20261022090100_kitchen_kepala_dapur_nullable extends Migration {

  override name = 'Migration20261022090100_kitchen_kepala_dapur_nullable';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`kitchen\` drop foreign key \`kitchen_kepala_dapur_id_foreign\`;`);
    this.addSql(`alter table \`kitchen\` modify \`kepala_dapur_id\` varchar(36) null;`);
    this.addSql(`alter table \`kitchen\` add constraint \`kitchen_kepala_dapur_id_foreign\` foreign key (\`kepala_dapur_id\`) references \`user\` (\`id\`) on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`kitchen\` drop foreign key \`kitchen_kepala_dapur_id_foreign\`;`);
    this.addSql(`alter table \`kitchen\` modify \`kepala_dapur_id\` varchar(36) not null;`);
    this.addSql(`alter table \`kitchen\` add constraint \`kitchen_kepala_dapur_id_foreign\` foreign key (\`kepala_dapur_id\`) references \`user\` (\`id\`);`);
  }

}
