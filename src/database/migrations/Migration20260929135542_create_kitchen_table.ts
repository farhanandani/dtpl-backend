import { Migration } from '@mikro-orm/migrations';

export class Migration20260929135542_create_kitchen_table extends Migration {

  override name = 'Migration20260929135542_create_kitchen_table';

  override up(): void | Promise<void> {
    this.addSql(`create table \`kitchen\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`name\` varchar(255) not null, \`address\` varchar(255) not null, \`kepala_dapur_id\` varchar(36) not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`kitchen\` add unique \`kitchen_kepala_dapur_id_unique\` (\`kepala_dapur_id\`);`);

    this.addSql(`alter table \`kitchen\` add constraint \`kitchen_kepala_dapur_id_foreign\` foreign key (\`kepala_dapur_id\`) references \`user\` (\`id\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`kitchen\`;`);
  }

}
