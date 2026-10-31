import {
  clampExpiresInHours,
  MAKS_EXPIRES_IN_HOURS,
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
