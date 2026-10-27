import { Migration } from '@mikro-orm/migrations';

export class Migration20261002144401_create_master_data_kategori_and_sub_category extends Migration {

  override name = 'Migration20261002144401_create_master_data_kategori_and_sub_category';

  override up(): void | Promise<void> {
    this.addSql(`create table \`master_kategori\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`name\` varchar(255) not null, \`description\` varchar(255) null, \`icon\` varchar(255) not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`master_kategori\` add unique \`master_kategori_name_unique\` (\`name\`);`);

    this.addSql(`create table \`master_sub_kategori\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`name\` varchar(255) not null, \`description\` varchar(255) null, \`icon\` varchar(255) not null, \`kategori_id\` varchar(36) not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`master_sub_kategori\` add index \`master_sub_kategori_kategori_id_index\` (\`kategori_id\`);`);
    this.addSql(`alter table \`master_sub_kategori\` add unique \`master_sub_kategori_kategori_id_name_unique\` (\`kategori_id\`, \`name\`);`);

    this.addSql(`alter table \`master_sub_kategori\` add constraint \`master_sub_kategori_kategori_id_foreign\` foreign key (\`kategori_id\`) references \`master_kategori\` (\`id\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`master_sub_kategori\` drop foreign key \`master_sub_kategori_kategori_id_foreign\`;`);

    this.addSql(`drop table if exists \`master_kategori\`;`);
    this.addSql(`drop table if exists \`master_sub_kategori\`;`);
  }

}
