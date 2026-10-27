import { Migration } from '@mikro-orm/migrations';

// Jenis notifikasi baru: stok turun di bawah batas minimum.
export class Migration20261027150000_notification_stok_menipis extends Migration {

  override name = 'Migration20261027150000_notification_stok_menipis';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`notification\` modify \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis','stok_menipis') not null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`delete from \`notification\` where \`type\` = 'stok_menipis';`);
    this.addSql(`alter table \`notification\` modify \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis') not null;`);
  }

}
