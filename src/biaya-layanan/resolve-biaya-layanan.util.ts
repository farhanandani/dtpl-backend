import { EntityManager } from '@mikro-orm/core';
import { BiayaLayananScope } from '@App/enum/biaya-layanan-scope.enum';
import { BiayaLayananType } from '@App/enum/biaya-layanan-type.enum';
import { BiayaLayananRule } from './entities/biaya-layanan-rule.entity';
import { KandidatAturan, pilihAturan } from './biaya-layanan.util';

export type SnapshotBiayaLayanan = {
  feeRule: BiayaLayananRule | null;
  feeType: BiayaLayananType | null;
  feeValue: number | null;
  feeMinimum: number | null;
};

export function toKandidat(rule: BiayaLayananRule): KandidatAturan {
  return {
    id: rule.id,
    scope: rule.scope,
    kitchenId: rule.kitchen?.id ?? null,
    calculationType: rule.calculationType,
    value: Number(rule.value),
    minimumFee: Number(rule.minimumFee),
    isActive: rule.isActive,
    createdAt: rule.createdAt,
  };
}

/**
 * Aturan biaya layanan yang berlaku untuk sebuah dapur saat ini.
 *
 * Dipanggil tepat sekali, yaitu ketika pesanan dibuat; hasilnya dibekukan ke pesanan.
 * Jangan dipanggil lagi saat pesanan diterima, selesai, atau saat sengketa diselesaikan, karena
 * perubahan aturan tidak boleh mengubah pesanan yang sudah ada.
 *
 * Fungsi ini sengaja berbentuk util yang menerima `em` (seperti requireCallerKitchen
 * dan availableStock) supaya modul Orders dan Permintaan tidak perlu saling mengimpor
 * modul Biaya Layanan.
 */
export async function resolveBiayaLayanan(
  em: EntityManager,
  kitchenId: string,
): Promise<SnapshotBiayaLayanan> {
  const rules = await em.find(BiayaLayananRule, {
    isActive: true,
    $or: [
      { scope: BiayaLayananScope.SEMUA_DAPUR },
      { scope: BiayaLayananScope.DAPUR_TERTENTU, kitchen: kitchenId },
    ],
  });

  const terpilih = pilihAturan(rules.map(toKandidat), kitchenId);
  if (!terpilih) {
    return { feeRule: null, feeType: null, feeValue: null, feeMinimum: null };
  }

  return {
    feeRule: em.getReference(BiayaLayananRule, terpilih.id),
    feeType: terpilih.calculationType,
    feeValue: terpilih.value,
    feeMinimum: terpilih.minimumFee,
  };
}
