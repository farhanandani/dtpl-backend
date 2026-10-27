import { BadRequestException } from '@nestjs/common';
import {
  percentChange,
  periodBuckets,
  resolvePeriod,
  todayInJakarta,
} from './dashboard-period.util';

describe('dashboard period', () => {
  // 27 Okt 2026 20:00 UTC = 28 Okt 2026 03:00 WIB.
  const now = new Date('2026-10-27T20:00:00Z');

  it('memakai tanggal WIB untuk hari ini', () => {
    expect(todayInJakarta(now)).toBe('2026-10-28');
  });

  it('bawaan 30 hari terakhir sampai hari ini, dibandingkan 30 hari sebelumnya', () => {
    const period = resolvePeriod({}, now);
    expect(period.startDate).toBe('2026-09-29');
    expect(period.endDate).toBe('2026-10-28');
    expect(period.days).toBe(30);
    expect(period.granularity).toBe('day');
    expect(period.previous).toMatchObject({
      startDate: '2026-08-30',
      endDate: '2026-09-28',
    });
  });

  it('batas waktu dihitung dari tengah malam WIB', () => {
    const period = resolvePeriod(
      { startDate: '2026-10-01', endDate: '2026-10-31' },
      now,
    );
    expect(period.from.toISOString()).toBe('2026-09-30T17:00:00.000Z');
    expect(period.to.toISOString()).toBe('2026-10-31T17:00:00.000Z');
    expect(period.previous.to).toEqual(period.from);
  });

  it('periode panjang dikelompokkan per bulan', () => {
    const period = resolvePeriod(
      { startDate: '2025-11-15', endDate: '2026-10-31' },
      now,
    );
    expect(period.granularity).toBe('month');
    const buckets = periodBuckets(period);
    expect(buckets[0]).toBe('2025-11');
    expect(buckets[buckets.length - 1]).toBe('2026-10');
    expect(buckets).toHaveLength(12);
  });

  it('titik harian mencakup semua tanggal, termasuk melewati akhir bulan', () => {
    expect(
      periodBuckets({
        startDate: '2026-02-27',
        endDate: '2026-03-02',
        granularity: 'day',
      }),
    ).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  });

  it('menolak tanggal mulai setelah tanggal akhir dan periode lebih dari 366 hari', () => {
    expect(() =>
      resolvePeriod({ startDate: '2026-10-10', endDate: '2026-10-01' }, now),
    ).toThrow(BadRequestException);
    expect(() =>
      resolvePeriod({ startDate: '2025-01-01', endDate: '2026-10-01' }, now),
    ).toThrow(BadRequestException);
  });

  it('persentase perubahan null kalau periode sebelumnya 0', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 200)).toBe(-75);
    expect(percentChange(10, 0)).toBeNull();
  });
});
