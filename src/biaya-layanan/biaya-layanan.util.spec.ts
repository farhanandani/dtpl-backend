import { BiayaLayananScope } from '@App/enum/biaya-layanan-scope.enum';
import { BiayaLayananType } from '@App/enum/biaya-layanan-type.enum';
import {
  hargaKatalogDenganBiaya,
  hitungBiayaLayanan,
  KandidatAturan,
  pilihAturan,
  validasiAturan,
} from './biaya-layanan.util';

const DAPUR_A = 'kitchen-a';
const DAPUR_B = 'kitchen-b';

function aturan(overrides: Partial<KandidatAturan> = {}): KandidatAturan {
  return {
    id: 'rule-1',
    scope: BiayaLayananScope.SEMUA_DAPUR,
    kitchenId: null,
    calculationType: BiayaLayananType.PERSENTASE,
    value: 2.5,
    minimumFee: 0,
    isActive: true,
    createdAt: new Date('2026-10-01T00:00:00Z'),
    ...overrides,
  };
}

const umum = aturan({ id: 'umum', value: 2.5 });
const khususA = aturan({
  id: 'khusus-a',
  scope: BiayaLayananScope.DAPUR_TERTENTU,
  kitchenId: DAPUR_A,
  value: 1,
});

describe('pilihAturan', () => {
  it('aturan dapur tertentu mengalahkan aturan semua dapur', () => {
    expect(pilihAturan([umum, khususA], DAPUR_A)?.id).toBe('khusus-a');
  });

  it('dapur lain tetap memakai aturan semua dapur', () => {
    expect(pilihAturan([umum, khususA], DAPUR_B)?.id).toBe('umum');
  });

  it('aturan khusus yang nonaktif diabaikan', () => {
    const nonaktif = { ...khususA, isActive: false };
    expect(pilihAturan([umum, nonaktif], DAPUR_A)?.id).toBe('umum');
  });

  it('tanpa aturan aktif mana pun hasilnya null', () => {
    expect(pilihAturan([{ ...umum, isActive: false }], DAPUR_A)).toBeNull();
    expect(pilihAturan([], DAPUR_A)).toBeNull();
  });

  it('kalau ada dua aturan aktif pada sasaran sama, yang terbaru dipakai', () => {
    const lama = aturan({
      id: 'lama',
      createdAt: new Date('2026-09-01T00:00:00Z'),
    });
    const baru = aturan({
      id: 'baru',
      createdAt: new Date('2026-10-20T00:00:00Z'),
    });
    expect(pilihAturan([lama, baru], DAPUR_A)?.id).toBe('baru');
    // Urutan masukan tidak boleh mengubah hasil.
    expect(pilihAturan([baru, lama], DAPUR_A)?.id).toBe('baru');
  });
});

describe('hitungBiayaLayanan', () => {
  const persentase = { feeType: BiayaLayananType.PERSENTASE, feeValue: 2.5 };
  const tetap = { feeType: BiayaLayananType.TETAP, feeValue: 5000 };

  it('persentase dihitung dari nilai barang', () => {
    expect(hitungBiayaLayanan(1_000_000, persentase)).toBe(25_000);
  });

  it('tarif tetap tidak terpengaruh nilai barang', () => {
    expect(hitungBiayaLayanan(1_000_000, tetap)).toBe(5000);
    expect(hitungBiayaLayanan(400_000, tetap)).toBe(5000);
  });

  it('dibulatkan ke rupiah bulat karena QRIS tidak menerima sen', () => {
    expect(hitungBiayaLayanan(1_000_333, persentase)).toBe(25_008);
    expect(hitungBiayaLayanan(1_000_001, persentase)).toBe(25_000);
  });

  it('pesanan tanpa aturan tidak dikenai biaya', () => {
    expect(
      hitungBiayaLayanan(1_000_000, { feeType: null, feeValue: null }),
    ).toBe(0);
    expect(
      hitungBiayaLayanan(1_000_000, {
        feeType: BiayaLayananType.PERSENTASE,
        feeValue: null,
      }),
    ).toBe(0);
  });

  it('nilai barang nol atau negatif tidak dikenai biaya', () => {
    expect(hitungBiayaLayanan(0, persentase)).toBe(0);
    expect(hitungBiayaLayanan(-5000, persentase)).toBe(0);
  });

  it('biaya tidak pernah melebihi nilai barangnya sendiri', () => {
    expect(hitungBiayaLayanan(3000, tetap)).toBe(3000);
  });

  it('tarif desimal dari MySQL yang berbentuk string tetap terbaca', () => {
    expect(
      hitungBiayaLayanan(1_000_000, {
        feeType: BiayaLayananType.PERSENTASE,
        feeValue: '2.50',
      }),
    ).toBe(25_000);
  });
});

describe('hitungBiayaLayanan dengan biaya minimum', () => {
  // Platform menyerap biaya gateway QRIS (0,7% + Rp 300), jadi pesanan kecil butuh
  // batas bawah supaya marginnya tidak negatif.
  const tarif = {
    feeType: BiayaLayananType.PERSENTASE,
    feeValue: 2.5,
    feeMinimum: 500,
  };

  it('biaya minimum dipakai kalau persentase menghasilkan lebih kecil', () => {
    // 2,5% dari Rp 10.000 = Rp 250, di bawah minimum
    expect(hitungBiayaLayanan(10_000, tarif)).toBe(500);
  });

  it('persentase dipakai kalau sudah di atas minimum', () => {
    expect(hitungBiayaLayanan(1_000_000, tarif)).toBe(25_000);
  });

  it('persentase menyamai minimum di Rp 20.000, lalu mengambil alih di atasnya', () => {
    // 2,5% dari Rp 20.000 = Rp 500, persis sama dengan minimum
    expect(hitungBiayaLayanan(20_000, tarif)).toBe(500);
    expect(hitungBiayaLayanan(20_400, tarif)).toBe(510);
  });

  it('margin platform tidak negatif lagi untuk pesanan kecil', () => {
    const nilaiBarang = 10_000;
    const biaya = hitungBiayaLayanan(nilaiBarang, tarif);
    const ditagih = nilaiBarang + biaya;
    // Biaya gateway QRIS yang dilaporkan Sumopod: 0,7% + Rp 300.
    const biayaGateway = Math.round(ditagih * 0.007) + 300;
    const margin = ditagih - biayaGateway - nilaiBarang;
    expect(margin).toBeGreaterThan(0);
  });

  it('minimum nol atau tidak diisi berarti tanpa batas bawah', () => {
    expect(hitungBiayaLayanan(10_000, { ...tarif, feeMinimum: 0 })).toBe(250);
    expect(
      hitungBiayaLayanan(10_000, { feeType: tarif.feeType, feeValue: 2.5 }),
    ).toBe(250);
  });

  it('minimum tidak pernah melebihi nilai barangnya sendiri', () => {
    expect(hitungBiayaLayanan(300, tarif)).toBe(300);
  });

  it('pesanan tanpa aturan tetap bebas biaya walau ada minimum', () => {
    expect(
      hitungBiayaLayanan(10_000, {
        feeType: null,
        feeValue: null,
        feeMinimum: 500,
      }),
    ).toBe(0);
  });
});

describe('hargaKatalogDenganBiaya', () => {
  const persentase = { feeType: BiayaLayananType.PERSENTASE, feeValue: 2.5 };
  const tetap = { feeType: BiayaLayananType.TETAP, feeValue: 5000 };
  const tanpaAturan = { feeType: null, feeValue: null };

  it('harga satuan ditambah persentase biaya layanan', () => {
    expect(hargaKatalogDenganBiaya(50_000, persentase)).toBe(51_250);
  });

  it('dibulatkan ke rupiah bulat', () => {
    expect(hargaKatalogDenganBiaya(17_500, persentase)).toBe(17_938);
  });

  it('tarif tetap tidak bisa dibakar ke harga satuan, harga dikembalikan apa adanya', () => {
    expect(hargaKatalogDenganBiaya(50_000, tetap)).toBe(50_000);
  });

  it('tanpa aturan harga tidak berubah', () => {
    expect(hargaKatalogDenganBiaya(50_000, tanpaAturan)).toBe(50_000);
  });

  it('harga desimal dari MySQL yang berbentuk string tetap terbaca', () => {
    expect(hargaKatalogDenganBiaya('50000.00', persentase)).toBe(51_250);
  });

  it('harga nol atau negatif menghasilkan nol', () => {
    expect(hargaKatalogDenganBiaya(0, persentase)).toBe(0);
    expect(hargaKatalogDenganBiaya(-100, persentase)).toBe(0);
  });

  it('harga katalog x jumlah bisa berbeda dari tagihan, jadi tidak boleh dipakai untuk total', () => {
    // Inilah alasan frontend harus menghitung total dari basePrice, bukan dari harga katalog.
    const hargaKatalog = hargaKatalogDenganBiaya(17_500, persentase);
    const totalDariHargaKatalog = hargaKatalog * 20;
    const nilaiBarang = 17_500 * 20;
    const tagihanSebenarnya =
      nilaiBarang + hitungBiayaLayanan(nilaiBarang, persentase);
    expect(totalDariHargaKatalog).toBe(358_760);
    expect(tagihanSebenarnya).toBe(358_750);
    expect(totalDariHargaKatalog).not.toBe(tagihanSebenarnya);
  });
});

describe('validasiAturan', () => {
  const dasar = {
    scope: BiayaLayananScope.SEMUA_DAPUR,
    calculationType: BiayaLayananType.PERSENTASE,
    value: 2.5,
  };

  it('menerima aturan persentase yang sah', () => {
    expect(validasiAturan(dasar)).toBeNull();
    expect(validasiAturan({ ...dasar, value: 100 })).toBeNull();
  });

  it('menolak persentase lebih dari 100', () => {
    expect(validasiAturan({ ...dasar, value: 101 })).toContain(
      'lebih dari 100',
    );
    expect(validasiAturan({ ...dasar, value: 150 })).toContain(
      'lebih dari 100',
    );
  });

  it('menolak nilai nol atau negatif', () => {
    expect(validasiAturan({ ...dasar, value: 0 })).toContain('lebih dari 0');
    expect(validasiAturan({ ...dasar, value: -1 })).toContain('lebih dari 0');
    expect(
      validasiAturan({
        ...dasar,
        calculationType: BiayaLayananType.TETAP,
        value: 0,
      }),
    ).toContain('lebih dari 0');
    expect(
      validasiAturan({
        ...dasar,
        calculationType: BiayaLayananType.TETAP,
        value: -5000,
      }),
    ).toContain('lebih dari 0');
  });

  it('menolak lebih dari 2 angka desimal', () => {
    expect(validasiAturan({ ...dasar, value: 2.555 })).toContain(
      '2 angka desimal',
    );
  });

  it('menolak aturan dapur tertentu tanpa dapur', () => {
    expect(
      validasiAturan({ ...dasar, scope: BiayaLayananScope.DAPUR_TERTENTU }),
    ).toContain('wajib memilih dapur');
    expect(
      validasiAturan({
        ...dasar,
        scope: BiayaLayananScope.DAPUR_TERTENTU,
        kitchenId: null,
      }),
    ).toContain('wajib memilih dapur');
  });

  it('menerima aturan dapur tertentu yang menyebut dapur', () => {
    expect(
      validasiAturan({
        ...dasar,
        scope: BiayaLayananScope.DAPUR_TERTENTU,
        kitchenId: DAPUR_A,
      }),
    ).toBeNull();
  });

  it('menolak aturan semua dapur yang terikat ke satu dapur', () => {
    expect(validasiAturan({ ...dasar, kitchenId: DAPUR_A })).toContain(
      'tidak boleh terikat',
    );
  });

  it('menolak biaya minimum negatif', () => {
    expect(validasiAturan({ ...dasar, minimumFee: -1 })).toContain(
      'tidak boleh negatif',
    );
  });

  it('menerima biaya minimum nol dan positif', () => {
    expect(validasiAturan({ ...dasar, minimumFee: 0 })).toBeNull();
    expect(validasiAturan({ ...dasar, minimumFee: 500 })).toBeNull();
  });

  it('menolak biaya minimum lebih dari 2 angka desimal', () => {
    expect(validasiAturan({ ...dasar, minimumFee: 500.555 })).toContain(
      '2 angka desimal',
    );
  });

  it('tarif tetap besar tetap sah, batas 100 hanya untuk persentase', () => {
    expect(
      validasiAturan({
        ...dasar,
        calculationType: BiayaLayananType.TETAP,
        value: 25_000,
      }),
    ).toBeNull();
  });
});
