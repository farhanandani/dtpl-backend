import { BadRequestException } from '@nestjs/common';

export const DEFAULT_PERIOD_DAYS = 30;
export const MAX_PERIOD_DAYS = 366;
// Periode lebih panjang dari ini ditampilkan per bulan supaya grafik tidak terlalu rapat.
export const MAX_DAILY_POINTS = 62;

const DAY_MS = 24 * 60 * 60 * 1000;

export type Granularity = 'day' | 'month';

export interface DashboardPeriod {
  startDate: string;
  endDate: string;
  days: number;
  granularity: Granularity;
  // Batas waktu UTC: [from, to), dari tengah malam WIB.
  from: Date;
  to: Date;
  previous: { startDate: string; endDate: string; from: Date; to: Date };
}

// Tanggal hari ini di WIB, format YYYY-MM-DD.
export function todayInJakarta(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
    now,
  );
}

// Tengah malam WIB pada tanggal tsb, sebagai Date (UTC).
export function jakartaMidnight(date: string): Date {
  return new Date(`${date}T00:00:00+07:00`);
}

// Tanggal kalender dihitung lewat UTC supaya tidak terpengaruh zona waktu server.
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function diffDays(start: string, end: string): number {
  return Math.round(
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) /
      DAY_MS,
  );
}

// Periode ini dibandingkan dengan periode tepat sebelumnya dengan panjang yang sama.
export function resolvePeriod(
  query: { startDate?: string; endDate?: string },
  now = new Date(),
): DashboardPeriod {
  const endDate = query.endDate ?? todayInJakarta(now);
  const startDate =
    query.startDate ?? addDays(endDate, -(DEFAULT_PERIOD_DAYS - 1));

  if (startDate > endDate) {
    throw new BadRequestException(
      'Tanggal mulai tidak boleh setelah tanggal akhir',
    );
  }
  const days = diffDays(startDate, endDate) + 1;
  if (days > MAX_PERIOD_DAYS) {
    throw new BadRequestException(`Periode maksimal ${MAX_PERIOD_DAYS} hari`);
  }

  const previousEnd = addDays(startDate, -1);
  const previousStart = addDays(previousEnd, -(days - 1));

  return {
    startDate,
    endDate,
    days,
    granularity: days > MAX_DAILY_POINTS ? 'month' : 'day',
    from: jakartaMidnight(startDate),
    to: jakartaMidnight(addDays(endDate, 1)),
    previous: {
      startDate: previousStart,
      endDate: previousEnd,
      from: jakartaMidnight(previousStart),
      to: jakartaMidnight(startDate),
    },
  };
}

// Semua titik grafik dalam periode (hari: YYYY-MM-DD, bulan: YYYY-MM), supaya hari tanpa pesanan tetap muncul sebagai 0.
export function periodBuckets(
  period: Pick<DashboardPeriod, 'startDate' | 'endDate' | 'granularity'>,
): string[] {
  const buckets: string[] = [];
  if (period.granularity === 'day') {
    for (let d = period.startDate; d <= period.endDate; d = addDays(d, 1)) {
      buckets.push(d);
    }
    return buckets;
  }

  let [year, month] = period.startDate.split('-').map(Number);
  const last = period.endDate.slice(0, 7);
  for (;;) {
    const bucket = `${year}-${String(month).padStart(2, '0')}`;
    buckets.push(bucket);
    if (bucket >= last) break;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return buckets;
}

// Persentase perubahan dibanding periode sebelumnya; null kalau periode sebelumnya 0 (tidak bisa dibandingkan).
export function percentChange(
  current: number,
  previous: number,
): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
