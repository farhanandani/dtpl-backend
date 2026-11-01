import { InvoiceStatus } from '@App/enum/invoice-status.enum';
import { kunciIdempotensi, putuskanEvent } from './webhook-event.util';

const dasar = {
  eventType: 'payment.completed',
  statusTagihan: InvoiceStatus.MENUNGGU_PEMBAYARAN,
  nominalDibayar: 1_025_000,
  nominalTagihan: 1_025_000,
  waktuEvent: new Date('2026-10-31T03:00:00Z'),
  waktuEventTerakhir: null as Date | null,
};

describe('putuskanEvent', () => {
  it('payment.completed dengan nominal sama melunasi tanpa perlu ditinjau', () => {
    expect(putuskanEvent(dasar)).toEqual({ aksi: 'lunasi', perluTinjau: false });
  });

  it('payment.completed dengan nominal berbeda tetap melunasi tapi ditandai perlu tinjau', () => {
    // Kasus QR basi: dapur membayar nominal lama setelah nilai tagihan berubah.
    expect(putuskanEvent({ ...dasar, nominalDibayar: 1_000_000 })).toEqual({
      aksi: 'lunasi',
      perluTinjau: true,
    });
  });

  it('nominal dibayar yang tidak dilaporkan dianggap perlu ditinjau', () => {
    expect(putuskanEvent({ ...dasar, nominalDibayar: null })).toEqual({
      aksi: 'lunasi',
      perluTinjau: true,
    });
  });

  it('payment.expired pada tagihan menunggu pembayaran melepas link, tagihan tetap terutang', () => {
    expect(putuskanEvent({ ...dasar, eventType: 'payment.expired' })).toEqual({
      aksi: 'lepas_link',
    });
  });

  it('payment.failed juga melepas link', () => {
    expect(putuskanEvent({ ...dasar, eventType: 'payment.failed' })).toEqual({
      aksi: 'lepas_link',
    });
  });

  it('event apa pun pada tagihan yang sudah lunas diabaikan', () => {
    const lunas = { ...dasar, statusTagihan: InvoiceStatus.LUNAS };

    const kedaluwarsa = putuskanEvent({
      ...lunas,
      eventType: 'payment.expired',
    });
    expect(kedaluwarsa.aksi).toBe('abaikan');
    expect(kedaluwarsa).toHaveProperty('alasan', expect.stringContaining('final'));

    expect(putuskanEvent(lunas).aksi).toBe('abaikan');
  });

  it('event pada tagihan batal diabaikan', () => {
    const batal = putuskanEvent({
      ...dasar,
      statusTagihan: InvoiceStatus.BATAL,
    });
    expect(batal.aksi).toBe('abaikan');
    expect(batal).toHaveProperty('alasan', expect.stringContaining('final'));
  });

  it('payment.expired pada tagihan ditahan diabaikan', () => {
    // Tagihan ditahan belum pernah punya link, jadi tidak ada yang perlu dilepas.
    expect(
      putuskanEvent({
        ...dasar,
        eventType: 'payment.expired',
        statusTagihan: InvoiceStatus.DITAHAN,
      }).aksi,
    ).toBe('abaikan');
  });

  it('payment.test diabaikan tanpa menyentuh tagihan', () => {
    const hasil = putuskanEvent({ ...dasar, eventType: 'payment.test' });
    expect(hasil.aksi).toBe('abaikan');
    expect(hasil).toHaveProperty('alasan', expect.stringContaining('uji'));
  });

  it('event yang tidak dikenal diabaikan', () => {
    const hasil = putuskanEvent({ ...dasar, eventType: 'payment.refunded' });
    expect(hasil.aksi).toBe('abaikan');
    expect(hasil).toHaveProperty(
      'alasan',
      expect.stringContaining('tidak dikenal'),
    );
  });

  it('event yang lebih lama dari event terakhir diabaikan', () => {
    const hasil = putuskanEvent({
      ...dasar,
      waktuEvent: new Date('2026-10-31T03:00:00Z'),
      waktuEventTerakhir: new Date('2026-10-31T04:00:00Z'),
    });
    expect(hasil.aksi).toBe('abaikan');
    expect(hasil).toHaveProperty(
      'alasan',
      expect.stringContaining('lebih lama'),
    );
  });

  it('event dengan waktu sama dengan event terakhir tetap diproses', () => {
    const sama = new Date('2026-10-31T04:00:00Z');
    expect(
      putuskanEvent({ ...dasar, waktuEvent: sama, waktuEventTerakhir: sama }),
    ).toEqual({ aksi: 'lunasi', perluTinjau: false });
  });

  it('event tanpa waktu tetap diproses', () => {
    expect(
      putuskanEvent({
        ...dasar,
        waktuEvent: null,
        waktuEventTerakhir: new Date('2026-10-31T04:00:00Z'),
      }),
    ).toEqual({ aksi: 'lunasi', perluTinjau: false });
  });

  it('event tidak dikenal diabaikan lebih dulu daripada tagihan yang sudah final', () => {
    // Urutan pemeriksaan penting: alasannya harus menyebut jenis eventnya,
    // bukan status tagihannya, supaya log webhook bisa dipakai menelusuri.
    const hasil = putuskanEvent({
      ...dasar,
      eventType: 'payment.refunded',
      statusTagihan: InvoiceStatus.LUNAS,
    });
    expect(hasil).toHaveProperty(
      'alasan',
      expect.stringContaining('tidak dikenal'),
    );
  });
});

describe('kunciIdempotensi', () => {
  it('memakai svix-id kalau tersedia', () => {
    expect(
      kunciIdempotensi('msg_abc', { payment_id: 'p1' }, 'payment.completed'),
    ).toBe('msg_abc');
  });

  it('jatuh ke hash payload kalau svix-id tidak ada', () => {
    const a = kunciIdempotensi(
      undefined,
      { payment_id: 'p1', paid_at: 'x' },
      'payment.completed',
    );
    const b = kunciIdempotensi(
      undefined,
      { payment_id: 'p1', paid_at: 'x' },
      'payment.completed',
    );
    const c = kunciIdempotensi(
      undefined,
      { payment_id: 'p2', paid_at: 'x' },
      'payment.completed',
    );
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(64);
  });

  it('jenis event yang berbeda menghasilkan kunci yang berbeda', () => {
    // Satu pembayaran bisa mengirim beberapa jenis event; masing-masing harus
    // punya kunci sendiri supaya tidak saling membatalkan sebagai duplikat.
    const selesai = kunciIdempotensi(
      undefined,
      { payment_id: 'p1', paid_at: 'x' },
      'payment.completed',
    );
    const gagal = kunciIdempotensi(
      undefined,
      { payment_id: 'p1', paid_at: 'x' },
      'payment.failed',
    );
    expect(selesai).not.toBe(gagal);
  });

  it('svix-id kosong diperlakukan sebagai tidak ada', () => {
    expect(
      kunciIdempotensi('', { payment_id: 'p1', paid_at: 'x' }, 'payment.failed'),
    ).toHaveLength(64);
  });
});
