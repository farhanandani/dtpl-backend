import { Injectable } from '@nestjs/common';
import { EntityManager, FilterQuery } from '@mikro-orm/core';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { UserRole } from '@App/enum/role.enum';
import { KitchenCreditEntry } from './entities/kitchen-credit-entry.entity';
import { ListKreditQueryDto } from './dto/kredit.dto';
import { saldoKredit } from './kredit.util';

const KREDIT_POPULATE = ['kitchen', 'order', 'invoice'] as const;

@Injectable()
export class KreditService {
  constructor(private readonly em: EntityManager) {}

  /**
   * Saldo kredit dapur beserta riwayat entrinya.
   *
   * Dapur hanya melihat buku besarnya sendiri. Superadmin melihat semua, tapi WAJIB
   * memilih satu dapur untuk melihat saldo: menjumlahkan kredit lintas dapur
   * menghasilkan angka yang tidak berarti apa pun, karena saldo satu dapur tidak bisa
   * dipakai dapur lain.
   */
  async findAll(caller: AuthenticatedUser, query: ListKreditQueryDto) {
    const where: FilterQuery<KitchenCreditEntry> = {};
    let kitchenId: string | null = null;

    if (caller.roles.includes(UserRole.ADMIN)) {
      if (query.kitchenId) {
        kitchenId = query.kitchenId;
        where.kitchen = query.kitchenId;
      }
    } else {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      kitchenId = kitchen.id;
      where.kitchen = kitchen.id;
    }
    if (query.type) {
      where.type = query.type;
    }

    const [items, total] = await this.em.findAndCount(
      KitchenCreditEntry,
      where,
      {
        populate: KREDIT_POPULATE,
        orderBy: { createdAt: 'desc' },
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      },
    );

    return {
      // Saldo dihitung dari SELURUH buku besar dapur itu, bukan dari halaman ini dan
      // bukan dari hasil filter jenis: saldo yang disaring per jenis bukan saldo.
      saldo: kitchenId === null ? null : await this.saldo(kitchenId),
      items: items.map((e) => this.toResponse(e)),
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  private async saldo(kitchenId: string): Promise<number> {
    const entries = await this.em.find(KitchenCreditEntry, {
      kitchen: kitchenId,
    });
    return saldoKredit(entries);
  }

  // Butuh kitchen, order, invoice sudah di-populate.
  private toResponse(entry: KitchenCreditEntry) {
    const order = entry.order?.getEntity() ?? null;
    const invoice = entry.invoice?.getEntity() ?? null;
    return {
      id: entry.id,
      // Bertanda: positif kredit masuk, negatif kredit terpakai.
      amount: Number(entry.amount),
      type: entry.type,
      note: entry.note ?? null,
      kitchenId: entry.kitchen.id,
      kitchenName: entry.kitchen.getEntity().name,
      orderId: order?.id ?? null,
      orderNumber: order?.orderNumber ?? null,
      invoiceId: invoice?.id ?? null,
      invoiceNumber: invoice?.invoiceNumber ?? null,
      createdAt: entry.createdAt,
    };
  }
}
