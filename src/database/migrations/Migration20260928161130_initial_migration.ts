import { Migration } from '@mikro-orm/migrations';

export class Migration20260928161130_initial_migration extends Migration {

  override name = 'Migration20260928161130_initial_migration';

  override up(): void | Promise<void> {
    this.addSql(`create table \`files\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`file_name\` varchar(255) not null, \`original_file_name\` varchar(255) not null, \`extension\` varchar(255) not null, \`bucket\` varchar(255) not null, \`object_key\` varchar(255) not null, \`mime_type\` varchar(255) not null, \`size\` bigint not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);

    this.addSql(`create table \`role\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`name\` enum('admin','tengkulak','akuntan_dapur','kepala_dapur') not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`role\` add unique \`role_name_unique\` (\`name\`);`);

    this.addSql(`create table \`user\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`email\` varchar(255) not null, \`password\` varchar(255) not null, \`name\` varchar(255) not null, \`refresh_token_hash\` varchar(255) null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`user\` add unique \`user_email_unique\` (\`email\`);`);

    this.addSql(`create table \`user_roles\` (\`user_id\` varchar(36) not null, \`role_id\` varchar(36) not null, primary key (\`user_id\`, \`role_id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`user_roles\` add index \`user_roles_user_id_index\` (\`user_id\`);`);
    this.addSql(`alter table \`user_roles\` add index \`user_roles_role_id_index\` (\`role_id\`);`);

    this.addSql(`alter table \`user_roles\` add constraint \`user_roles_user_id_foreign\` foreign key (\`user_id\`) references \`user\` (\`id\`) on update cascade on delete cascade;`);
    this.addSql(`alter table \`user_roles\` add constraint \`user_roles_role_id_foreign\` foreign key (\`role_id\`) references \`role\` (\`id\`) on update cascade on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`user_roles\` drop foreign key \`user_roles_role_id_foreign\`;`);
    this.addSql(`alter table \`user_roles\` drop foreign key \`user_roles_user_id_foreign\`;`);

    this.addSql(`drop table if exists \`files\`;`);
    this.addSql(`drop table if exists \`role\`;`);
    this.addSql(`drop table if exists \`user\`;`);
    this.addSql(`drop table if exists \`user_roles\`;`);
  }

}
