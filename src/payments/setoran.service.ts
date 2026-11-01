import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, FilterQuery } from '@mikro-orm/core';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { jakartaMidnight, addDays } from '@App/dashboard/dashboard-period.util';
import { SetoranStatus } from '@App/enum/setoran-status.enum';
import { User } from '@App/users/entities/user.entity';
import { SetoranTengkulak } from './entities/setoran-tengkulak.entity';
import { ListSetoranQueryDto, TandaiTransferDto } from './dto/setoran.dto';

const SETORAN_POPULATE = [
  'tengkulak',
  'invoice',
  'invoice.order',
  'settledBy',
] as const;

@Injectable()
export class SetoranService {
  constructor(private readonly em: EntityManager) {}

  /**
   * Daftar kewajiban setoran untuk Superadmin, beserta ringkasan berapa yang masih
   * terutang dan berapa yang sudah ditransfer.
   */
  async findAll(query: ListSetoranQueryDto) {
    if (query.startDate && query.endDate && query.startDate > query.endDate) {
      throw new BadRequestException(
        'Tanggal mulai tidak boleh setelah tanggal akhir',
      );
    }

    const where: FilterQuery<SetoranTengkulak> = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.tengkulakId) {
      where.tengkulak = query.tengkulakId;
    }
    if (query.startDate || query.endDate) {
      // Batas setengah terbuka dari tengah malam WIB, sama dengan laporan lain.
      where.createdAt = {
        ...(query.startDate ? { $gte: jakartaMidnight(query.startDate) } : {}),
        ...(query.endDate
          ? { $lt: jakartaMidnight(addDays(query.endDate, 1)) }
          : {}),
      };
    }

    const [items, total] = await this.em.findAndCount(SetoranTengkulak, where, {
      populate: SETORAN_POPULATE,
      orderBy: { createdAt: 'desc' },
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
    });

    // Ringkasan dihitung dari seluruh hasil filter, bukan cuma halaman ini.
    const semua = await this.em.find(SetoranTengkulak, where, {
      fields: ['status', 'amount'],
    });
    const ringkasan = semua.reduce(
      (acc, s) => {
        const nilai = Number(s.amount);
        if ((s.status as SetoranStatus) === SetoranStatus.SUDAH_DITRANSFER) {
          acc.totalSudahDitransfer += nilai;
        } else {
          acc.totalMenunggu += nilai;
        }
        return acc;
      },
      { totalMenunggu: 0, totalSudahDitransfer: 0 },
    );

    return {
      items: items.map((s) => this.toResponse(s)),
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
      summary: {
        totalMenunggu: Math.round(ringkasan.totalMenunggu * 100) / 100,
        totalSudahDitransfer:
          Math.round(ringkasan.totalSudahDitransfer * 100) / 100,
      },
    };
  }

  /**
   * Menandai satu kewajiban sudah ditransfer. Transfernya sendiri dilakukan
   * Superadmin di luar sistem; ini hanya pencatatannya.
   */
  async tandaiTransfer(
    caller: AuthenticatedUser,
    setoranId: string,
    dto: TandaiTransferDto,
  ) {
    const setoran = await this.findOrFail(setoranId);
    if ((setoran.status as SetoranStatus) === SetoranStatus.SUDAH_DITRANSFER) {
      throw new ConflictException(
        'Setoran ini sudah ditandai sudah ditransfer.',
      );
    }

    setoran.status = SetoranStatus.SUDAH_DITRANSFER;
    setoran.settledAt = new Date();
    setoran.settledBy = this.em.getReference(User, caller.userId, {
      wrapped: true,
    });
    if (dto.note !== undefined) {
      setoran.note = dto.note ?? null;
    }
    await this.em.persist(setoran).flush();

    return this.toResponse(await this.findOrFail(setoranId));
  }

  private async findOrFail(setoranId: string): Promise<SetoranTengkulak> {
    const setoran = await this.em.findOne(
      SetoranTengkulak,
      { id: setoranId },
      { populate: SETORAN_POPULATE },
    );
    if (!setoran) {
      throw new NotFoundException('Setoran tidak ditemukan');
    }
    return setoran;
  }

  // Butuh tengkulak, invoice, invoice.order, settledBy sudah di-populate.
  private toResponse(setoran: SetoranTengkulak) {
    const tengkulak = setoran.tengkulak.getEntity();
    const invoice = setoran.invoice.getEntity();
    const order = invoice.order.getEntity();
    return {
      id: setoran.id,
      status: setoran.status,
      amount: Number(setoran.amount),
      // Koreksi sengketa menurunkan nilai barang setelah dana ditransfer: kelebihannya
      // tidak bisa ditarik lewat sistem, Superadmin yang menagihnya. Lihat `note`.
      needsReview: setoran.needsReview,
      tengkulakId: tengkulak.id,
      tengkulakName: tengkulak.name,
      tengkulakPhone: tengkulak.phone ?? null,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      orderNumber: order.orderNumber,
      invoicePaidAt: invoice.paidAt ?? null,
      // Dana baru cair T+2 di Sumopod; sebelum tanggal ini uangnya belum bisa ditarik.
      invoiceSettledAt: invoice.settledAt ?? null,
      settledAt: setoran.settledAt ?? null,
      settledByName: setoran.settledBy?.getEntity().name ?? null,
      note: setoran.note ?? null,
      createdAt: setoran.createdAt,
      updatedAt: setoran.updatedAt,
    };
  }
}
