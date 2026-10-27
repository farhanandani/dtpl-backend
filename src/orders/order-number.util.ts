import { EntityManager } from '@mikro-orm/core';
import { Order } from './entities/order.entity';

// Format PO-YYMM-NNN, urut per bulan (bulan WIB). Bisa bentrok kalau dua pesanan dibuat bersamaan;
// pemanggil mencoba ulang saat UniqueConstraintViolationException.
export async function nextOrderNumber(em: EntityManager): Promise<string> {
  const [year, month] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
  })
    .format(new Date())
    .split('-');
  const prefix = `PO-${year.slice(2)}${month}-`;

  const last = await em.findOne(
    Order,
    { orderNumber: { $like: `${prefix}%` } },
    { orderBy: { orderNumber: 'desc' } },
  );
  const next = last
    ? parseInt(last.orderNumber.slice(prefix.length), 10) + 1
    : 1;
  return `${prefix}${String(next).padStart(3, '0')}`;
}
