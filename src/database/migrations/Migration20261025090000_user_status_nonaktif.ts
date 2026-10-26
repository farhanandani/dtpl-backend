import { Migration } from '@mikro-orm/migrations';

export class Migration20261025090000_user_status_nonaktif extends Migration {

  override name = 'Migration20261025090000_user_status_nonaktif';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`user\` modify \`status\` enum('menunggu_aktivasi','aktif','nonaktif') not null default 'aktif';`);
  }

  override down(): void | Promise<void> {
    // Akun nonaktif dikembalikan ke aktif supaya enum lama tetap valid.
    this.addSql(`update \`user\` set \`status\` = 'aktif' where \`status\` = 'nonaktif';`);
    this.addSql(`alter table \`user\` modify \`status\` enum('menunggu_aktivasi','aktif') not null default 'aktif';`);
  }

}
