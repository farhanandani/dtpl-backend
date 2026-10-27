import { Migration } from '@mikro-orm/migrations';

export class Migration20261022090000_user_activation_and_kitchens extends Migration {

  override name = 'Migration20261022090000_user_activation_and_kitchens';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`user\` modify \`password\` varchar(255) null;`);
    this.addSql(`alter table \`user\` add \`status\` enum('menunggu_aktivasi','aktif') not null default 'aktif', add \`activation_token_hash\` varchar(255) null, add \`activation_expires_at\` datetime null;`);

    this.addSql(`create table \`user_kitchens\` (\`user_id\` varchar(36) not null, \`kitchen_id\` varchar(36) not null, primary key (\`user_id\`, \`kitchen_id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`user_kitchens\` add index \`user_kitchens_user_id_index\` (\`user_id\`);`);
    this.addSql(`alter table \`user_kitchens\` add index \`user_kitchens_kitchen_id_index\` (\`kitchen_id\`);`);

    this.addSql(`alter table \`user_kitchens\` add constraint \`user_kitchens_user_id_foreign\` foreign key (\`user_id\`) references \`user\` (\`id\`) on update cascade on delete cascade;`);
    this.addSql(`alter table \`user_kitchens\` add constraint \`user_kitchens_kitchen_id_foreign\` foreign key (\`kitchen_id\`) references \`kitchen\` (\`id\`) on update cascade on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`user_kitchens\` drop foreign key \`user_kitchens_user_id_foreign\`;`);
    this.addSql(`alter table \`user_kitchens\` drop foreign key \`user_kitchens_kitchen_id_foreign\`;`);

    this.addSql(`drop table if exists \`user_kitchens\`;`);

    this.addSql(`alter table \`user\` drop column \`status\`, drop column \`activation_token_hash\`, drop column \`activation_expires_at\`;`);
    this.addSql(`alter table \`user\` modify \`password\` varchar(255) not null;`);
  }

}
