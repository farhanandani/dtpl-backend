import { BadRequestException } from '@nestjs/common';
import { assertTenderDates, todayInJakarta } from './tender.util';

const shift = (days: number) => {
  const date = new Date(`${todayInJakarta()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

describe('assertTenderDates', () => {
  it('menerima batas waktu hari ini sampai tanggal dibutuhkan', () => {
    expect(() => assertTenderDates(shift(5), shift(0))).not.toThrow();
    expect(() => assertTenderDates(shift(5), shift(5))).not.toThrow();
  });

  it('menolak tanggal dibutuhkan atau batas waktu yang sudah lewat', () => {
    expect(() => assertTenderDates(shift(-1), shift(-1))).toThrow(
      'Tanggal dibutuhkan tidak boleh sebelum hari ini',
    );
    expect(() => assertTenderDates(shift(3), shift(-1))).toThrow(
      'Batas waktu penawaran tidak boleh sebelum hari ini',
    );
  });

  it('menolak batas waktu yang melewati tanggal dibutuhkan', () => {
    expect(() => assertTenderDates(shift(3), shift(4))).toThrow(
      BadRequestException,
    );
  });
});
