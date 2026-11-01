import { InvoiceStatus } from '../enum/invoice-status.enum';
import {
  bolehTagihkan,
  bolehTerbitkanLink,
  nilaiTagihanBeku,
  tagihanJadiBisaDibayar,
  TagihanRingkas,
  tagihanTertunggak,
} from './overdue.util';

const NOW = new Date('2026-10-31T03:00:00Z');
const KEMARIN = new Date('2026-10-30T03:00:00Z');
const BESOK = new Date('2026-11-01T03:00:00Z');
const t = (
  status: InvoiceStatus,
  dueAt: Date,
  id = 'inv-1',
  totalAmount = 1_025_000,
): TagihanRingkas => ({
  id,
  status,
  dueAt,
  totalAmount,
});

describe('tagihanTertunggak', () => {
  it('tagihan menunggu pembayaran yang lewat jatuh tempo tertunggak', () => {
    expect(
      tagihanTertunggak([t(InvoiceStatus.MENUNGGU_PEMBAYARAN, KEMARIN)], NOW),
    ).toHaveLength(1);
  });

  it('belum lewat jatuh tempo tidak tertunggak', () => {
    expect(
      tagihanTertunggak([t(InvoiceStatus.MENUNGGU_PEMBAYARAN, BESOK)], NOW),
    ).toHaveLength(0);
  });

  it('jatuh tempo tepat sekarang belum tertunggak', () => {
    expect(tagihanTertunggak([t(InvoiceStatus.MENUNGGU_PEMBAYARAN, NOW)], NOW))
      .toHaveLength(0);
  });

  it('tagihan ditahan tidak pernah tertunggak walau lewat jatuh tempo', () => {
    // Dapur tidak bisa membayar selama sengketa berjalan.
    expect(tagihanTertunggak([t(InvoiceStatus.DITAHAN, KEMARIN)], NOW))
      .toHaveLength(0);
  });

  it('tagihan lunas dan batal tidak tertunggak', () => {
    const campuran = [
      t(InvoiceStatus.LUNAS, KEMARIN, 'inv-lunas'),
      t(InvoiceStatus.BATAL, KEMARIN, 'inv-batal'),
    ];
    expect(tagihanTertunggak(campuran, NOW)).toHaveLength(0);
  });

  it('mengembalikan hanya yang tertunggak dari daftar campuran', () => {
    const campuran = [
      t(InvoiceStatus.MENUNGGU_PEMBAYARAN, KEMARIN, 'inv-tertunggak'),
      t(InvoiceStatus.MENUNGGU_PEMBAYARAN, BESOK, 'inv-belum'),
      t(InvoiceStatus.DITAHAN, KEMARIN, 'inv-ditahan'),
      t(InvoiceStatus.LUNAS, KEMARIN, 'inv-lunas'),
    ];
    const hasil = tagihanTertunggak(campuran, NOW);
    expect(hasil).toHaveLength(1);
    expect(hasil[0].id).toBe('inv-tertunggak');
  });

  it('daftar kosong menghasilkan daftar kosong', () => {
    expect(tagihanTertunggak([], NOW)).toHaveLength(0);
  });
});

describe('tagihanTertunggak dan tagihan bernilai nol', () => {
  it('tagihan bernilai 0 tidak pernah dianggap tertunggak', () => {
    // Pesanan yang diterima 0 unit menghasilkan tagihan Rp 0. Kalau ia ikut
    // memblokir, dapur terkunci: bolehTagihkan() menolak menerbitkan linknya,
    // jadi tidak ada cara melunasinya selain pembatalan Superadmin.
    expect(
      tagihanTertunggak(
        [t(InvoiceStatus.MENUNGGU_PEMBAYARAN, KEMARIN, 'inv-nol', 0)],
        NOW,
      ),
    ).toHaveLength(0);
  });

  it('tagihan bernilai 0 dan tagihan bernilai nyata dipisah dengan benar', () => {
    const hasil = tagihanTertunggak(
      [
        t(InvoiceStatus.MENUNGGU_PEMBAYARAN, KEMARIN, 'inv-nol', 0),
        t(InvoiceStatus.MENUNGGU_PEMBAYARAN, KEMARIN, 'inv-nyata', 50_000),
      ],
      NOW,
    );
    expect(hasil).toHaveLength(1);
    expect(hasil[0].id).toBe('inv-nyata');
  });

  it('nilai negatif juga tidak memblokir', () => {
    expect(
      tagihanTertunggak(
        [t(InvoiceStatus.MENUNGGU_PEMBAYARAN, KEMARIN, 'inv-minus', -1)],
        NOW,
      ),
    ).toHaveLength(0);
  });
});

describe('bolehTerbitkanLink', () => {
  it('hanya tagihan menunggu pembayaran yang boleh diterbitkan link', () => {
    expect(bolehTerbitkanLink(InvoiceStatus.MENUNGGU_PEMBAYARAN)).toBe(true);
    expect(bolehTerbitkanLink(InvoiceStatus.DITAHAN)).toBe(false);
    expect(bolehTerbitkanLink(InvoiceStatus.LUNAS)).toBe(false);
    expect(bolehTerbitkanLink(InvoiceStatus.BATAL)).toBe(false);
  });
});

describe('bolehTagihkan', () => {
  it('tagihan bernilai nol tidak boleh ditagihkan ke gateway', () => {
    expect(bolehTagihkan(InvoiceStatus.MENUNGGU_PEMBAYARAN, 0)).toBe(false);
    expect(bolehTagihkan(InvoiceStatus.MENUNGGU_PEMBAYARAN, -1)).toBe(false);
  });

  it('tagihan bernilai positif dan menunggu pembayaran boleh ditagihkan', () => {
    expect(bolehTagihkan(InvoiceStatus.MENUNGGU_PEMBAYARAN, 1_025_000)).toBe(
      true,
    );
  });

  it('status yang tidak boleh diterbitkan link juga tidak boleh ditagihkan', () => {
    expect(bolehTagihkan(InvoiceStatus.DITAHAN, 1_025_000)).toBe(false);
    expect(bolehTagihkan(InvoiceStatus.LUNAS, 1_025_000)).toBe(false);
  });
});

describe('tagihanJadiBisaDibayar', () => {
  it('tagihan ditahan jadi bisa dibayar setelah sengketa terakhir selesai', () => {
    expect(tagihanJadiBisaDibayar(InvoiceStatus.DITAHAN, 0)).toBe(true);
  });

  it('masih ada sengketa belum selesai berarti tetap ditahan', () => {
    expect(tagihanJadiBisaDibayar(InvoiceStatus.DITAHAN, 1)).toBe(false);
    expect(tagihanJadiBisaDibayar(InvoiceStatus.DITAHAN, 3)).toBe(false);
  });

  it('sengketa yang sedang diselesaikan kalau ikut dihitung membuat tagihan terkunci selamanya', () => {
    // Inilah bug yang pernah terjadi: hitungannya query database, jadi sengketa
    // yang sedang diselesaikan masih berstatus belum selesai di DB. Kalau ia ikut
    // terhitung, hasilnya selalu 1 dan tagihan tidak pernah lepas dari ditahan.
    const ikutTerhitung = 1;
    const sudahDikecualikan = 0;
    expect(tagihanJadiBisaDibayar(InvoiceStatus.DITAHAN, ikutTerhitung)).toBe(
      false,
    );
    expect(
      tagihanJadiBisaDibayar(InvoiceStatus.DITAHAN, sudahDikecualikan),
    ).toBe(true);
  });

  it('status selain ditahan tidak terpengaruh', () => {
    expect(tagihanJadiBisaDibayar(InvoiceStatus.MENUNGGU_PEMBAYARAN, 0)).toBe(
      false,
    );
    expect(tagihanJadiBisaDibayar(InvoiceStatus.LUNAS, 0)).toBe(false);
    expect(tagihanJadiBisaDibayar(InvoiceStatus.BATAL, 0)).toBe(false);
  });
});

describe('nilaiTagihanBeku', () => {
  it('nilai beku begitu link pernah diterbitkan', () => {
    expect(nilaiTagihanBeku(0)).toBe(false);
    expect(nilaiTagihanBeku(1)).toBe(true);
  });
});
