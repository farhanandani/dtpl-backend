import { Migration } from '@mikro-orm/migrations';

// Jenis notifikasi tagihan pembayaran. Enum MySQL harus didaftar ulang lengkap.
export class Migration20261101090000_notification_tagihan extends Migration {
  override name = 'Migration20261101090000_notification_tagihan';

  override up(): void | Promise<void> {
    this.addSql(
      `alter table \`notification\` modify \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis','stok_menipis','sengketa_dibuka','sengketa_pesan','sengketa_usulan','sengketa_usulan_ditolak','sengketa_eskalasi','sengketa_selesai','tagihan_diterbitkan','tagihan_lunas','tagihan_jatuh_tempo') not null;`,
    );
  }

  override down(): void | Promise<void> {
    // Baris bertipe baru dihapus dulu, kalau tidak enum lama jadi tidak valid.
    this.addSql(
      `delete from \`notification\` where \`type\` like 'tagihan_%';`,
    );
    this.addSql(
      `alter table \`notification\` modify \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis','stok_menipis','sengketa_dibuka','sengketa_pesan','sengketa_usulan','sengketa_usulan_ditolak','sengketa_eskalasi','sengketa_selesai') not null;`,
    );
  }
}
