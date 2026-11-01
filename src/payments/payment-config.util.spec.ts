import {
  clampExpiresInHours,
  MAKS_EXPIRES_IN_HOURS,
  sanitizeRedirectUrl,
} from './payment-config.util';

describe('clampExpiresInHours', () => {
  it('batas maksimum gateway 24 jam dipaksakan', () => {
    expect(clampExpiresInHours(48)).toBe(24);
    expect(clampExpiresInHours(25)).toBe(24);
  });

  it('nilai di dalam rentang dibiarkan', () => {
    expect(clampExpiresInHours(1)).toBe(1);
    expect(clampExpiresInHours(24)).toBe(24);
    expect(clampExpiresInHours(6)).toBe(6);
  });

  it('nilai nol, negatif, bukan angka, atau tidak diisi jadi 24', () => {
    expect(clampExpiresInHours(0)).toBe(24);
    expect(clampExpiresInHours(-1)).toBe(24);
    expect(clampExpiresInHours(undefined)).toBe(24);
    expect(clampExpiresInHours(NaN)).toBe(24);
  });

  it('pecahan dibulatkan ke bawah', () => {
    expect(clampExpiresInHours(6.9)).toBe(6);
  });

  it('pecahan di bawah satu jam jadi 24, bukan nol', () => {
    // Math.floor(0.5) = 0, yang akan ditolak gateway.
    expect(clampExpiresInHours(0.5)).toBe(24);
  });

  it('batas maksimum diekspos supaya tidak ditulis ulang di tempat lain', () => {
    expect(MAKS_EXPIRES_IN_HOURS).toBe(24);
  });
});

describe('sanitizeRedirectUrl', () => {
  it('URL https dikembalikan apa adanya', () => {
    expect(
      sanitizeRedirectUrl('https://panenhub.digivow.com/billing/success'),
    ).toBe('https://panenhub.digivow.com/billing/success');
  });

  it('URL http dibuang: validator redirecturl gateway menolaknya', () => {
    // Terbukti dari lapangan: http:// ditolak 400 INVALID_REQUEST walau host-nya
    // domain nyata, dan kegagalan itu keluar ke pengguna sebagai 503.
    expect(
      sanitizeRedirectUrl('http://panenhub.digivow.com/billing/success'),
    ).toBeUndefined();
  });

  it('localhost dibuang walau https: ponsel yang memindai QRIS tak bisa menjangkaunya', () => {
    expect(
      sanitizeRedirectUrl('https://localhost:4049/billing/success'),
    ).toBeUndefined();
    expect(
      sanitizeRedirectUrl('https://127.0.0.1/billing/success'),
    ).toBeUndefined();
  });

  it('spasi dan carriage return di tepi dipangkas', () => {
    // Berkas env yang disunting di Windows atau lewat kolom teks Jenkins bisa
    // menyisakan \r, dan satu karakter itu sudah cukup membuat gateway menolak.
    expect(
      sanitizeRedirectUrl('  https://panenhub.digivow.com/billing/success\r'),
    ).toBe('https://panenhub.digivow.com/billing/success');
  });

  it('nilai kosong atau tidak diisi jadi undefined, bukan string kosong', () => {
    // String kosong tetap terkirim sebagai field dan ditolak gateway; undefined
    // membuat JSON.stringify membuang fieldnya sehingga default dashboard dipakai.
    expect(sanitizeRedirectUrl(undefined)).toBeUndefined();
    expect(sanitizeRedirectUrl('')).toBeUndefined();
    expect(sanitizeRedirectUrl('   ')).toBeUndefined();
  });

  it('teks yang bukan URL dibuang', () => {
    expect(
      sanitizeRedirectUrl('panenhub.digivow.com/billing/success'),
    ).toBeUndefined();
    expect(sanitizeRedirectUrl('bukan url')).toBeUndefined();
  });
});
