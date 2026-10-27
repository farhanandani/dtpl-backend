import { Migration } from '@mikro-orm/migrations';

export class Migration20261002143211_create_master_data_satuan extends Migration {

  override name = 'Migration20261002143211_create_master_data_satuan';

  override up(): void | Promise<void> {
    this.addSql(`create table \`master_satuan\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`name\` varchar(255) not null, \`symbol\` varchar(255) not null, \`description\` varchar(255) null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`master_satuan\` add unique \`master_satuan_name_unique\` (\`name\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`master_satuan\`;`);
  }

}
