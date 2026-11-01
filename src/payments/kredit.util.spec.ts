import { InvoiceStatus } from '../enum/invoice-status.enum';
import {
  bolehKirim,
  hitungTagihanPrabayar,
  kreditRekonsiliasi,
  potonganKredit,
  saldoKredit,
  tagihanLangsungLunas,
} from './kredit.util';

describe('saldoKredit', () => {
  it('saldo adalah jumlah entri masuk dikurangi entri yang terpakai', () => {
    expect(
      saldoKredit([
        { amount: 150_000 },
        { amount: 50_000 },
        { amount: -120_000 },
      ]),
    ).toBe(80_000);
  });

  it('buku besar kosong berarti saldo nol', () => {
    expect(saldoKredit([])).toBe(0);
  });

  it('nilai yang dikembalikan MySQL sebagai string tetap terhitung', () => {
    // Kolom decimal bisa kembali sebagai string, dan '150000' + '-50000' tanpa Number()
    // akan menggabungkan string, bukan menjumlahkan.
    expect(
      saldoKredit([{ amount: '150000.50' }, { amount: '-50000.25' }]),
    ).toBe(100_000.25);
  });

  it('kredit yang habis terpakai menghasilkan nol persis', () => {
    expect(saldoKredit([{ amount: 75_000 }, { amount: -75_000 }])).toBe(0);
  });
});

describe('potonganKredit', () => {
  it('kredit lebih kecil dari tagihan dipakai seluruhnya', () => {
    expect(potonganKredit(80_000, 1_025_000)).toBe(80_000);
  });

  it('kredit lebih besar dari tagihan dipakai sebatas nilai tagihan', () => {
    // Sisanya tetap di buku besar untuk pesanan berikutnya, bukan hangus.
    expect(potonganKredit(1_500_000, 1_025_000)).toBe(1_025_000);
  });

  it('kredit sama besar dengan tagihan menutupnya persis', () => {
    expect(potonganKredit(1_025_000, 1_025_000)).toBe(1_025_000);
  });

  it('tanpa kredit tidak ada potongan', () => {
    expect(potonganKredit(0, 1_025_000)).toBe(0);
  });

  it('saldo negatif tidak menaikkan tagihan', () => {
    // Kelebihan kredit ditagih di luar sistem, bukan dengan membebani pesanan lain.
    expect(potonganKredit(-50_000, 1_025_000)).toBe(0);
  });

  it('tagihan bernilai nol tidak memakan kredit', () => {
    expect(potonganKredit(80_000, 0)).toBe(0);
  });
});

describe('tagihanLangsungLunas', () => {
  it('tagihan yang tertutup penuh kredit lunas tanpa gateway', () => {
    expect(tagihanLangsungLunas(0)).toBe(true);
  });

  it('tagihan bernilai nol juga lunas tanpa gateway', () => {
    // bolehTagihkan() menolak nominal nol, jadi tanpa ini pesanannya terkunci:
    // tidak bisa dibayar, dan karena itu tidak bisa dikirim.
    expect(tagihanLangsungLunas(-0.0)).toBe(true);
  });

  it('tagihan yang masih menyisakan nominal harus lewat gateway', () => {
    expect(tagihanLangsungLunas(1)).toBe(false);
    expect(tagihanLangsungLunas(945_000)).toBe(false);
  });
});

describe('kreditRekonsiliasi', () => {
  it('pesanan diterima utuh tidak menghasilkan kredit', () => {
    expect(
      kreditRekonsiliasi({
        ditagihkan: 1_025_000,
        seharusnya: 1_025_000,
        sudahDikredit: 0,
      }),
    ).toBe(0);
  });

  it('barang diterima kurang menghasilkan kredit sebesar selisihnya', () => {
    // Pesan 20 x Rp 50.000 + biaya Rp 25.000 = Rp 1.025.000 dibayar di muka.
    // Diterima 18 -> nilai Rp 900.000 + biaya Rp 22.500 = Rp 922.500.
    expect(
      kreditRekonsiliasi({
        ditagihkan: 1_025_000,
        seharusnya: 922_500,
        sudahDikredit: 0,
      }),
    ).toBe(102_500);
  });

  it('kredit yang sudah pernah diberikan tidak diberikan dua kali', () => {
    // Inilah jebakannya: sengketa saat pesanan masih dikirim sudah mengkredit
    // koreksinya, lalu complete() menghitung selisih yang SAMA dari tagihan beku.
    // Tanpa dikurangi, dapur dikredit dua kali atas satu kekurangan.
    expect(
      kreditRekonsiliasi({
        ditagihkan: 1_025_000,
        seharusnya: 922_500,
        sudahDikredit: 102_500,
      }),
    ).toBe(0);
  });

  it('kekurangan tambahan setelah kredit pertama hanya dikredit sisanya', () => {
    expect(
      kreditRekonsiliasi({
        ditagihkan: 1_025_000,
        seharusnya: 820_000,
        sudahDikredit: 102_500,
      }),
    ).toBe(102_500);
  });

  it('kredit yang sudah terlalu besar tidak ditarik kembali', () => {
    // Terjadi kalau terapkanPenerimaan memangkas koreksi sengketa yang sudah dikredit.
    // Platform menanggung selisihnya daripada membuat saldo dapur minus.
    expect(
      kreditRekonsiliasi({
        ditagihkan: 1_025_000,
        seharusnya: 1_000_000,
        sudahDikredit: 100_000,
      }),
    ).toBe(0);
  });

  it('pembulatan dua desimal tidak menyisakan pecahan sen', () => {
    expect(
      kreditRekonsiliasi({
        ditagihkan: 1_000_000.1,
        seharusnya: 999_999.9,
        sudahDikredit: 0,
      }),
    ).toBe(0.2);
  });
});

describe('hitungTagihanPrabayar', () => {
  // Pesan 20 x Rp 50.000 = Rp 1.000.000, biaya layanan 2,5% = Rp 25.000.
  const PESANAN = { goodsAmount: 1_000_000, feeAmount: 25_000 };

  it('tagihan lahir dengan nilai PESANAN penuh plus biaya layanan', () => {
    expect(hitungTagihanPrabayar({ ...PESANAN, saldoKredit: 0 })).toEqual({
      bruto: 1_025_000,
      creditApplied: 0,
      totalAmount: 1_025_000,
      lunasTanpaGateway: false,
      methodCode: 'QRIS',
    });
  });

  it('saldo kredit memotong tagihan berikutnya', () => {
    expect(hitungTagihanPrabayar({ ...PESANAN, saldoKredit: 102_500 })).toEqual(
      {
        bruto: 1_025_000,
        creditApplied: 102_500,
        totalAmount: 922_500,
        lunasTanpaGateway: false,
        methodCode: 'QRIS',
      },
    );
  });

  it('kredit yang menutup seluruh tagihan membuatnya langsung lunas tanpa gateway', () => {
    // Wajib: bolehTagihkan() menolak nominal nol, jadi tanpa penandaan lunas ini
    // pesanannya terkunci -- tidak bisa dibayar, dan karena itu tidak bisa dikirim.
    expect(
      hitungTagihanPrabayar({ ...PESANAN, saldoKredit: 1_025_000 }),
    ).toEqual({
      bruto: 1_025_000,
      creditApplied: 1_025_000,
      totalAmount: 0,
      lunasTanpaGateway: true,
      methodCode: 'KREDIT',
    });
  });

  it('kredit lebih besar dari tagihan tidak terpakai seluruhnya', () => {
    const hasil = hitungTagihanPrabayar({ ...PESANAN, saldoKredit: 3_000_000 });
    expect(hasil.creditApplied).toBe(1_025_000);
    expect(hasil.totalAmount).toBe(0);
    // Sisa Rp 1.975.000 tetap di buku besar untuk pesanan sesudahnya.
  });

  it('tagihan yang nilainya memang nol dibedakan dari yang tertutup kredit', () => {
    // Keduanya lunas tanpa gateway, tapi hanya yang tertutup kredit mengurangi saldo.
    expect(
      hitungTagihanPrabayar({
        goodsAmount: 0,
        feeAmount: 0,
        saldoKredit: 0,
      }),
    ).toEqual({
      bruto: 0,
      creditApplied: 0,
      totalAmount: 0,
      lunasTanpaGateway: true,
      methodCode: 'NIHIL',
    });
  });

  it('pesanan tanpa aturan biaya layanan tetap ditagih nilai barangnya', () => {
    const hasil = hitungTagihanPrabayar({
      goodsAmount: 1_000_000,
      feeAmount: 0,
      saldoKredit: 0,
    });
    expect(hasil.totalAmount).toBe(1_000_000);
    expect(hasil.lunasTanpaGateway).toBe(false);
  });

  it('bruto adalah yang DITAGIHKAN, bukan yang tersisa setelah potongan', () => {
    // Dipakai kreditRekonsiliasi sebagai dasar `ditagihkan`: potongan kredit adalah
    // cara membayar, bukan pengurangan kewajiban. Mencampurnya membuat dapur
    // dikredit ulang atas kredit yang sudah dipakainya.
    const hasil = hitungTagihanPrabayar({ ...PESANAN, saldoKredit: 500_000 });
    expect(hasil.bruto).toBe(1_025_000);
    expect(hasil.totalAmount).toBe(525_000);
  });
});

describe('bolehKirim', () => {
  it('hanya tagihan lunas yang membuka pengiriman', () => {
    expect(bolehKirim(InvoiceStatus.LUNAS)).toBe(true);
  });

  it('tagihan yang belum dibayar menutup pengiriman', () => {
    expect(bolehKirim(InvoiceStatus.MENUNGGU_PEMBAYARAN)).toBe(false);
    expect(bolehKirim(InvoiceStatus.DITAHAN)).toBe(false);
    expect(bolehKirim(InvoiceStatus.BATAL)).toBe(false);
  });

  it('pesanan tanpa tagihan tidak bisa dikirim', () => {
    // Pesanan lama dari sebelum alur prabayar. Jawabannya tetap tidak boleh,
    // bukan "lolos karena tidak ada yang bisa diperiksa".
    expect(bolehKirim(null)).toBe(false);
  });
});
