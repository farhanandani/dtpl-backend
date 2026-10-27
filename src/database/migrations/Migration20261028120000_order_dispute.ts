import { Migration } from '@mikro-orm/migrations';

// Sengketa pesanan: sengketa, percakapan/usulan/putusan, koreksi nilai pesanan, dan jenis notifikasinya.
export class Migration20261028120000_order_dispute extends Migration {

  override name = 'Migration20261028120000_order_dispute';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`orders\` add \`correction_amount\` numeric(15,2) not null default 0;`);

    this.addSql(`create table \`order_dispute\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`order_id\` varchar(36) not null, \`status\` enum('terbuka','ditanggapi','eskalasi','selesai') not null default 'terbuka', \`reason\` enum('jumlah_kurang','kualitas_buruk','barang_salah','lainnya') not null, \`description\` text not null, \`opened_by_id\` varchar(36) null, \`opened_by_party\` enum('dapur','tengkulak','superadmin') not null, \`escalated_at\` datetime null, \`escalated_by_party\` enum('dapur','tengkulak','superadmin') null, \`resolution\` enum('koreksi_nilai','retur_ganti','tidak_dikabulkan') null, \`correction_amount\` numeric(15,2) null, \`resolution_note\` text null, \`resolved_by_superadmin\` tinyint(1) not null default false, \`resolved_at\` datetime null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`order_dispute\` add index \`order_dispute_order_id_index\` (\`order_id\`);`);
    this.addSql(`alter table \`order_dispute\` add index \`order_dispute_status_index\` (\`status\`);`);
    this.addSql(`alter table \`order_dispute\` add index \`order_dispute_opened_by_id_index\` (\`opened_by_id\`);`);
    this.addSql(`alter table \`order_dispute\` add constraint \`order_dispute_order_id_foreign\` foreign key (\`order_id\`) references \`orders\` (\`id\`) on delete cascade;`);
    this.addSql(`alter table \`order_dispute\` add constraint \`order_dispute_opened_by_id_foreign\` foreign key (\`opened_by_id\`) references \`user\` (\`id\`) on delete set null;`);

    this.addSql(`create table \`order_dispute_entry\` (\`id\` varchar(36) not null, \`created_at\` datetime not null, \`updated_at\` datetime not null, \`dispute_id\` varchar(36) not null, \`author_id\` varchar(36) null, \`author_party\` enum('dapur','tengkulak','superadmin') not null, \`kind\` enum('pesan','usulan','eskalasi','putusan') not null, \`message\` text null, \`resolution\` enum('koreksi_nilai','retur_ganti','tidak_dikabulkan') null, \`amount\` numeric(15,2) null, \`proposal_status\` enum('menunggu','disetujui','ditolak','dibatalkan') null, \`responded_by_id\` varchar(36) null, \`responded_at\` datetime null, \`posted_at\` datetime(3) not null, primary key (\`id\`)) default character set utf8mb4 engine = InnoDB;`);
    this.addSql(`alter table \`order_dispute_entry\` add index \`order_dispute_entry_dispute_id_index\` (\`dispute_id\`);`);
    this.addSql(`alter table \`order_dispute_entry\` add index \`order_dispute_entry_author_id_index\` (\`author_id\`);`);
    this.addSql(`alter table \`order_dispute_entry\` add index \`order_dispute_entry_responded_by_id_index\` (\`responded_by_id\`);`);
    this.addSql(`alter table \`order_dispute_entry\` add index \`order_dispute_entry_posted_at_index\` (\`posted_at\`);`);
    this.addSql(`alter table \`order_dispute_entry\` add constraint \`order_dispute_entry_dispute_id_foreign\` foreign key (\`dispute_id\`) references \`order_dispute\` (\`id\`) on delete cascade;`);
    this.addSql(`alter table \`order_dispute_entry\` add constraint \`order_dispute_entry_author_id_foreign\` foreign key (\`author_id\`) references \`user\` (\`id\`) on delete set null;`);
    this.addSql(`alter table \`order_dispute_entry\` add constraint \`order_dispute_entry_responded_by_id_foreign\` foreign key (\`responded_by_id\`) references \`user\` (\`id\`) on delete set null;`);

    this.addSql(`alter table \`notification\` modify \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis','stok_menipis','sengketa_dibuka','sengketa_pesan','sengketa_usulan','sengketa_usulan_ditolak','sengketa_eskalasi','sengketa_selesai') not null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`delete from \`notification\` where \`type\` like 'sengketa_%';`);
    this.addSql(`alter table \`notification\` modify \`type\` enum('pesanan_baru','pesanan_diproses','pesanan_ditolak','pesanan_dikirim','pesanan_selesai','stok_habis','stok_menipis') not null;`);
    this.addSql(`drop table if exists \`order_dispute_entry\`;`);
    this.addSql(`drop table if exists \`order_dispute\`;`);
    this.addSql(`alter table \`orders\` drop column \`correction_amount\`;`);
  }

}
