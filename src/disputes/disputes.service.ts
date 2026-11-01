import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, FilterQuery, LockMode } from '@mikro-orm/core';
import { OrderDispute } from './entities/order-dispute.entity';
import { OrderDisputeEntry } from './entities/order-dispute-entry.entity';
import {
  DisputeMessageDto,
  DisputeResolutionDto,
  EscalateDisputeDto,
  ListDisputesDto,
  OpenDisputeDto,
} from './dto/dispute.dto';
import { Order } from '@App/orders/entities/order.entity';
import {
  hitungUlangBiayaLayanan,
  nilaiAkhirPesanan,
} from '@App/orders/order-fee.util';
import { selaraskanKreditPesanan } from '@App/payments/credit-ledger.util';
import { selaraskanSetoran } from '@App/payments/create-setoran.util';
import { OrderInvoice } from '@App/payments/entities/order-invoice.entity';
import { KitchenCreditType } from '@App/enum/kitchen-credit-type.enum';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { User } from '@App/users/entities/user.entity';
import { DisputeEntryKind } from '@App/enum/dispute-entry-kind.enum';
import { DisputeParty } from '@App/enum/dispute-party.enum';
import { DisputeProposalStatus } from '@App/enum/dispute-proposal-status.enum';
import { DisputeReason } from '@App/enum/dispute-reason.enum';
import { DisputeResolution } from '@App/enum/dispute-resolution.enum';
import { DisputeStatus } from '@App/enum/dispute-status.enum';
import { NotificationType } from '@App/enum/notification-type.enum';
import { OrderStatus } from '@App/enum/order-status.enum';
import { UserRole } from '@App/enum/role.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import { getOrCreateTengkulakProfile } from '@App/common/utils/tengkulak-profile.util';
import { NotificationsService } from '@App/notifications/notifications.service';

const DISPUTE_POPULATE = [
  'order',
  'order.kitchen',
  'order.tengkulak',
  'order.product',
  'order.product.satuan',
] as const;

// Sengketa hanya untuk pesanan yang barangnya sudah dikirim.
const DISPUTABLE_ORDER_STATUSES = [OrderStatus.DIKIRIM, OrderStatus.SELESAI];

const REASON_LABEL: Record<DisputeReason, string> = {
  [DisputeReason.JUMLAH_KURANG]: 'jumlah kurang',
  [DisputeReason.KUALITAS_BURUK]: 'kualitas buruk',
  [DisputeReason.BARANG_SALAH]: 'barang salah',
  [DisputeReason.LAINNYA]: 'masalah lain',
};

const RESOLUTION_LABEL: Record<DisputeResolution, string> = {
  [DisputeResolution.KOREKSI_NILAI]: 'koreksi nilai',
  [DisputeResolution.RETUR_GANTI]: 'retur dan ganti barang',
  [DisputeResolution.TIDAK_DIKABULKAN]: 'tidak dikabulkan',
};

interface MutationContext {
  em: EntityManager;
  dispute: OrderDispute;
  order: Order;
  party: DisputeParty;
  names: { kitchen: string; tengkulak: string };
}

function otherParty(party: DisputeParty): DisputeParty {
  return party === DisputeParty.DAPUR
    ? DisputeParty.TENGKULAK
    : DisputeParty.DAPUR;
}

function formatRupiah(value: number): string {
  return `Rp${value.toLocaleString('id-ID')}`;
}

// Sisa nilai pesanan yang masih bisa dikoreksi.
function remainingValue(order: Order): number {
  return (
    Math.round(
      (Number(order.totalPrice) - Number(order.correctionAmount)) * 100,
    ) / 100
  );
}

@Injectable()
export class DisputesService {
  constructor(
    private readonly em: EntityManager,
    private readonly notificationsService: NotificationsService,
  ) {}

  // Dapur dan tengkulak melihat sengketa pesanannya; Superadmin hanya yang sudah dieskalasi.
  async findAll(caller: AuthenticatedUser, dto: ListDisputesDto) {
    const where: FilterQuery<OrderDispute> = {};
    if (caller.roles.includes(UserRole.ADMIN)) {
      where.escalatedAt = { $ne: null };
    } else if (this.isDapur(caller)) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      where.order = { kitchen: kitchen.id };
    } else {
      const tengkulak = await this.callerTengkulak(caller);
      where.order = { tengkulak: tengkulak.id };
    }
    if (dto.status) {
      where.status = dto.status;
    }
    if (dto.orderId) {
      where.order = { ...(where.order as object), id: dto.orderId };
    }

    const [items, total] = await this.em.findAndCount(OrderDispute, where, {
      populate: DISPUTE_POPULATE,
      orderBy: { updatedAt: 'desc' },
      limit: dto.limit,
      offset: (dto.page - 1) * dto.limit,
    });
    return {
      items: items.map((d) => this.serializeSummary(d)),
      meta: {
        total,
        page: dto.page,
        limit: dto.limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / dto.limit),
      },
    };
  }

  async findOne(caller: AuthenticatedUser, disputeId: string) {
    const dispute = await this.em.findOne(
      OrderDispute,
      { id: disputeId },
      { populate: DISPUTE_POPULATE, refresh: true },
    );
    if (!dispute) {
      throw new NotFoundException('Sengketa tidak ditemukan');
    }
    const party = await this.resolveParty(
      this.em,
      caller,
      dispute.order.getEntity(),
    );
    if (party === DisputeParty.SUPERADMIN && !dispute.escalatedAt) {
      throw new ForbiddenException(
        'Sengketa ini belum dieskalasi ke Superadmin',
      );
    }

    const entries = await this.em.find(
      OrderDisputeEntry,
      { dispute: dispute.id },
      {
        populate: ['author', 'respondedBy'],
        orderBy: { postedAt: 'asc' },
        refresh: true,
      },
    );
    return {
      ...this.serializeSummary(dispute),
      myParty: party,
      order: this.serializeOrder(dispute.order.getEntity()),
      entries: entries.map((e) => ({
        id: e.id,
        kind: e.kind,
        authorParty: e.authorParty,
        authorName: e.author?.getEntity().name ?? null,
        message: e.message,
        resolution: e.resolution ?? null,
        amount: e.amount ?? null,
        proposalStatus: e.proposalStatus ?? null,
        respondedByName: e.respondedBy?.getEntity().name ?? null,
        respondedAt: e.respondedAt ?? null,
        postedAt: e.postedAt,
      })),
    };
  }

  async open(caller: AuthenticatedUser, dto: OpenDisputeDto) {
    const disputeId = await this.em.transactional(async (em) => {
      // Baris pesanan dikunci supaya dua pengajuan bersamaan tidak sama-sama lolos cek.
      const order = await em.findOne(
        Order,
        { id: dto.orderId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (!order) {
        throw new NotFoundException('Pesanan tidak ditemukan');
      }
      const party = await this.resolveParty(em, caller, order);

      if (!DISPUTABLE_ORDER_STATUSES.includes(order.status)) {
        throw new BadRequestException(
          'Sengketa hanya bisa diajukan untuk pesanan berstatus Dikirim atau Selesai',
        );
      }
      // TIDAK ada lagi pembatasan "sengketa hanya sebelum kode pembayaran terbit".
      // Dengan alur prabayar, kode pembayaran SELALU terbit sebelum barang datang,
      // jadi aturan itu akan mematikan sengketa sepenuhnya. Nilai tagihan tetap aman
      // karena ia memang tidak pernah lagi diubah: koreksi sengketa kini berujung
      // pada saldo kredit dapur, bukan pada pengurangan tagihan.
      const unresolved = await em.count(OrderDispute, {
        order: order.id,
        status: { $ne: DisputeStatus.SELESAI },
      });
      if (unresolved > 0) {
        throw new BadRequestException(
          'Pesanan ini masih punya sengketa yang belum selesai',
        );
      }

      const dispute = em.create(OrderDispute, {
        order,
        status: DisputeStatus.TERBUKA,
        reason: dto.reason,
        description: dto.description,
        openedBy: em.getReference(User, caller.userId),
        openedByParty: party,
      });
      em.persist(dispute);

      const names = await this.partyNames(em, order);
      await this.notify(em, order, [otherParty(party)], caller, {
        type: NotificationType.SENGKETA_DIBUKA,
        title: 'Sengketa pesanan diajukan',
        message: `${this.partyName(party, names)} mengajukan sengketa ${REASON_LABEL[dto.reason]} pada pesanan ${order.orderNumber}: ${dto.description}`,
      });
      await em.flush();
      return dispute.id;
    });
    return this.findOne(caller, disputeId);
  }

  postMessage(
    caller: AuthenticatedUser,
    disputeId: string,
    dto: DisputeMessageDto,
  ) {
    return this.mutate(caller, disputeId, async (ctx) => {
      this.addEntry(ctx, caller, {
        kind: DisputeEntryKind.PESAN,
        message: dto.message,
      });
      this.markResponded(ctx);
      await this.notify(ctx.em, ctx.order, [otherParty(ctx.party)], caller, {
        type: NotificationType.SENGKETA_PESAN,
        title: 'Tanggapan baru pada sengketa',
        message: `${this.partyName(ctx.party, ctx.names)} menanggapi sengketa pesanan ${ctx.order.orderNumber}: ${dto.message}`,
      });
    });
  }

  propose(
    caller: AuthenticatedUser,
    disputeId: string,
    dto: DisputeResolutionDto,
  ) {
    return this.mutate(caller, disputeId, async (ctx) => {
      const amount = this.validatedAmount(ctx.order, dto);
      // Usulan baru menggantikan usulan yang masih menunggu (anggap sebagai tawaran balik).
      await this.cancelPendingProposals(ctx.em, ctx.dispute);
      this.addEntry(ctx, caller, {
        kind: DisputeEntryKind.USULAN,
        message: dto.note,
        resolution: dto.resolution,
        amount,
        proposalStatus: DisputeProposalStatus.MENUNGGU,
      });
      this.markResponded(ctx);
      await this.notify(ctx.em, ctx.order, [otherParty(ctx.party)], caller, {
        type: NotificationType.SENGKETA_USULAN,
        title: 'Usulan penyelesaian sengketa',
        message: `${this.partyName(ctx.party, ctx.names)} mengusulkan ${this.describeResolution(dto.resolution, amount)} untuk sengketa pesanan ${ctx.order.orderNumber}. Setujui atau tolak usulan ini.`,
      });
    });
  }

  approveProposal(
    caller: AuthenticatedUser,
    disputeId: string,
    entryId: string,
  ) {
    return this.mutate(caller, disputeId, async (ctx) => {
      const proposal = await this.findPendingProposal(ctx, entryId);
      // Nilai pesanan bisa sudah berubah sejak usulan dibuat, jadi dicek ulang.
      const amount = this.validatedAmount(ctx.order, {
        resolution: proposal.resolution!,
        amount: proposal.amount ?? undefined,
      });
      proposal.proposalStatus = DisputeProposalStatus.DISETUJUI;
      proposal.respondedBy = ctx.em.getReference(User, caller.userId, {
        wrapped: true,
      });
      proposal.respondedAt = new Date();

      await this.resolve(ctx, {
        resolution: proposal.resolution!,
        amount,
        note: proposal.message ?? null,
        bySuperadmin: false,
      });
      await this.notify(ctx.em, ctx.order, [otherParty(ctx.party)], caller, {
        type: NotificationType.SENGKETA_SELESAI,
        title: 'Sengketa selesai disepakati',
        message: `${this.partyName(ctx.party, ctx.names)} menyetujui usulan ${this.describeResolution(proposal.resolution!, amount)}. Sengketa pesanan ${ctx.order.orderNumber} selesai.`,
      });
    });
  }

  rejectProposal(
    caller: AuthenticatedUser,
    disputeId: string,
    entryId: string,
  ) {
    return this.mutate(caller, disputeId, async (ctx) => {
      const proposal = await this.findPendingProposal(ctx, entryId);
      proposal.proposalStatus = DisputeProposalStatus.DITOLAK;
      proposal.respondedBy = ctx.em.getReference(User, caller.userId, {
        wrapped: true,
      });
      proposal.respondedAt = new Date();
      this.markResponded(ctx);
      await this.notify(ctx.em, ctx.order, [otherParty(ctx.party)], caller, {
        type: NotificationType.SENGKETA_USULAN_DITOLAK,
        title: 'Usulan penyelesaian ditolak',
        message: `${this.partyName(ctx.party, ctx.names)} menolak usulan ${this.describeResolution(proposal.resolution!, proposal.amount ?? null)} pada sengketa pesanan ${ctx.order.orderNumber}.`,
      });
    });
  }

  escalate(
    caller: AuthenticatedUser,
    disputeId: string,
    dto: EscalateDisputeDto,
  ) {
    return this.mutate(caller, disputeId, async (ctx) => {
      if (ctx.dispute.status === DisputeStatus.ESKALASI) {
        throw new BadRequestException('Sengketa ini sudah dieskalasi');
      }
      ctx.dispute.status = DisputeStatus.ESKALASI;
      ctx.dispute.escalatedAt = new Date();
      ctx.dispute.escalatedByParty = ctx.party;
      this.addEntry(ctx, caller, {
        kind: DisputeEntryKind.ESKALASI,
        message: dto.reason,
      });
      await this.notify(
        ctx.em,
        ctx.order,
        [otherParty(ctx.party), DisputeParty.SUPERADMIN],
        caller,
        {
          type: NotificationType.SENGKETA_ESKALASI,
          title: 'Sengketa dieskalasi ke Superadmin',
          message: `${this.partyName(ctx.party, ctx.names)} meminta Superadmin menengahi sengketa pesanan ${ctx.order.orderNumber} (${ctx.names.kitchen} dan ${ctx.names.tengkulak}). Alasan: ${dto.reason}`,
        },
      );
    });
  }

  decide(
    caller: AuthenticatedUser,
    disputeId: string,
    dto: DisputeResolutionDto,
  ) {
    return this.mutate(caller, disputeId, async (ctx) => {
      if (ctx.dispute.status !== DisputeStatus.ESKALASI) {
        throw new BadRequestException(
          'Superadmin hanya dapat memutus sengketa yang sudah dieskalasi',
        );
      }
      const amount = this.validatedAmount(ctx.order, dto);
      this.addEntry(ctx, caller, {
        kind: DisputeEntryKind.PUTUSAN,
        message: dto.note,
        resolution: dto.resolution,
        amount,
      });
      await this.resolve(ctx, {
        resolution: dto.resolution,
        amount,
        note: dto.note,
        bySuperadmin: true,
      });
      await this.notify(
        ctx.em,
        ctx.order,
        [DisputeParty.DAPUR, DisputeParty.TENGKULAK],
        caller,
        {
          type: NotificationType.SENGKETA_SELESAI,
          title: 'Putusan Superadmin atas sengketa',
          message: `Superadmin memutus sengketa pesanan ${ctx.order.orderNumber}: ${this.describeResolution(dto.resolution, amount)}. ${dto.note}`,
        },
      );
    });
  }

  // Aksi yang mengubah sengketa: kunci sengketa dan pesanannya, pastikan pemanggil pihak yang sah,
  // lalu jalankan `apply` di transaksi yang sama.
  private async mutate(
    caller: AuthenticatedUser,
    disputeId: string,
    apply: (ctx: MutationContext) => Promise<void>,
  ) {
    await this.em.transactional(async (em) => {
      const dispute = await em.findOne(
        OrderDispute,
        { id: disputeId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (!dispute) {
        throw new NotFoundException('Sengketa tidak ditemukan');
      }
      const order = await em.findOneOrFail(
        Order,
        { id: dispute.order.id },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      const party = await this.resolveParty(em, caller, order);
      if (party === DisputeParty.SUPERADMIN && !dispute.escalatedAt) {
        throw new ForbiddenException(
          'Sengketa ini belum dieskalasi ke Superadmin',
        );
      }
      if (dispute.status === DisputeStatus.SELESAI) {
        throw new BadRequestException('Sengketa ini sudah selesai');
      }

      const names = await this.partyNames(em, order);
      await apply({ em, dispute, order, party, names });
      await em.flush();
    });
    return this.findOne(caller, disputeId);
  }

  // Dapur pemilik pesanan, tengkulak penyedia, atau Superadmin. Selain itu pesanan dianggap tidak ada.
  private async resolveParty(
    em: EntityManager,
    caller: AuthenticatedUser,
    order: Order,
  ): Promise<DisputeParty> {
    if (caller.roles.includes(UserRole.ADMIN)) {
      return DisputeParty.SUPERADMIN;
    }
    if (this.isDapur(caller)) {
      const kitchen = await requireCallerKitchen(em, caller.userId);
      if (order.kitchen.id !== kitchen.id) {
        throw new NotFoundException('Pesanan tidak ditemukan');
      }
      return DisputeParty.DAPUR;
    }
    const tengkulak = await em.findOneOrFail(Tengkulak, {
      id: order.tengkulak.id,
    });
    if (tengkulak.user?.id !== caller.userId) {
      throw new NotFoundException('Pesanan tidak ditemukan');
    }
    return DisputeParty.TENGKULAK;
  }

  private isDapur(caller: AuthenticatedUser): boolean {
    return (
      caller.roles.includes(UserRole.AKUNTAN_DAPUR) ||
      caller.roles.includes(UserRole.KEPALA_DAPUR)
    );
  }

  private async callerTengkulak(caller: AuthenticatedUser) {
    const user = await this.em.findOneOrFail(User, { id: caller.userId });
    const tengkulak = await getOrCreateTengkulakProfile(this.em, user);
    await this.em.flush();
    return tengkulak;
  }

  private async partyNames(em: EntityManager, order: Order) {
    const [kitchen, tengkulak] = await Promise.all([
      em.findOneOrFail(Kitchen, { id: order.kitchen.id }),
      em.findOneOrFail(Tengkulak, { id: order.tengkulak.id }),
    ]);
    return { kitchen: kitchen.name, tengkulak: tengkulak.name };
  }

  private partyName(
    party: DisputeParty,
    names: { kitchen: string; tengkulak: string },
  ): string {
    if (party === DisputeParty.DAPUR) return names.kitchen;
    if (party === DisputeParty.TENGKULAK) return names.tengkulak;
    return 'Superadmin';
  }

  // Sengketa yang baru diajukan dianggap ditanggapi begitu pihak lawan merespons.
  private markResponded(ctx: MutationContext) {
    if (
      ctx.dispute.status === DisputeStatus.TERBUKA &&
      ctx.party !== ctx.dispute.openedByParty
    ) {
      ctx.dispute.status = DisputeStatus.DITANGGAPI;
    }
  }

  // Nilai koreksi wajib dan tidak boleh melebihi sisa nilai pesanan; bentuk lain tanpa nilai.
  private validatedAmount(
    order: Order,
    dto: { resolution: DisputeResolution; amount?: number },
  ): number | null {
    if (dto.resolution !== DisputeResolution.KOREKSI_NILAI) {
      return null;
    }
    if (!dto.amount || dto.amount <= 0) {
      throw new BadRequestException('Nilai koreksi harus lebih dari 0');
    }
    const remaining = remainingValue(order);
    if (dto.amount > remaining) {
      throw new BadRequestException(
        `Nilai koreksi tidak boleh melebihi sisa nilai pesanan (${formatRupiah(remaining)})`,
      );
    }
    return dto.amount;
  }

  private describeResolution(
    resolution: DisputeResolution,
    amount: number | null,
  ): string {
    return resolution === DisputeResolution.KOREKSI_NILAI && amount
      ? `${RESOLUTION_LABEL[resolution]} ${formatRupiah(amount)}`
      : RESOLUTION_LABEL[resolution];
  }

  private async findPendingProposal(ctx: MutationContext, entryId: string) {
    const proposal = await ctx.em.findOne(OrderDisputeEntry, {
      id: entryId,
      dispute: ctx.dispute.id,
      kind: DisputeEntryKind.USULAN,
    });
    if (!proposal) {
      throw new NotFoundException('Usulan tidak ditemukan');
    }
    if (proposal.proposalStatus !== DisputeProposalStatus.MENUNGGU) {
      throw new BadRequestException(
        'Usulan ini sudah tidak menunggu tanggapan',
      );
    }
    if (proposal.authorParty === ctx.party) {
      throw new ForbiddenException(
        'Usulan hanya dapat ditanggapi oleh pihak lawan',
      );
    }
    return proposal;
  }

  private async cancelPendingProposals(
    em: EntityManager,
    dispute: OrderDispute,
  ) {
    const pending = await em.find(OrderDisputeEntry, {
      dispute: dispute.id,
      kind: DisputeEntryKind.USULAN,
      proposalStatus: DisputeProposalStatus.MENUNGGU,
    });
    for (const entry of pending) {
      entry.proposalStatus = DisputeProposalStatus.DIBATALKAN;
    }
  }

  // Menutup sengketa. Koreksi nilai mengurangi nilai akhir pesanan; status pesanan tidak disentuh.
  private async resolve(
    ctx: MutationContext,
    result: {
      resolution: DisputeResolution;
      amount: number | null;
      note: string | null;
      bySuperadmin: boolean;
    },
  ) {
    await this.cancelPendingProposals(ctx.em, ctx.dispute);
    if (result.amount) {
      ctx.order.correctionAmount =
        Math.round((Number(ctx.order.correctionAmount) + result.amount) * 100) /
        100;
      // Biaya layanan mengikuti nilai akhir pesanan, jadi ikut dihitung ulang dengan
      // tarif yang sudah dibekukan pada pesanan. Dibebankan sejak pesanan DITERIMA
      // tengkulak (alur prabayar), jadi patokannya feeChargedAt -- bukan status
      // `selesai` seperti pada alur pascabayar dulu, yang kini melewatkan seluruh
      // sengketa atas pesanan berstatus `dikirim`.
      if (ctx.order.feeChargedAt) {
        hitungUlangBiayaLayanan(ctx.order);
      }
      await this.terapkanEfekUang(ctx);
    }
    ctx.dispute.status = DisputeStatus.SELESAI;
    ctx.dispute.resolution = result.resolution;
    ctx.dispute.correctionAmount = result.amount;
    ctx.dispute.resolutionNote = result.note;
    ctx.dispute.resolvedBySuperadmin = result.bySuperadmin;
    ctx.dispute.resolvedAt = new Date();
  }

  /**
   * Efek uang dari koreksi nilai sengketa.
   *
   * Tagihan TIDAK diturunkan. Dengan alur prabayar, setiap pesanan yang bisa disengketakan
   * (`dikirim` atau `selesai`) sudah melewati gerbang `ship()` yang menuntut tagihannya
   * lunas -- jadi uangnya sudah masuk dan kodenya sudah terbit. Yang bisa dilakukan
   * adalah mengembalikan selisihnya sebagai saldo kredit dapur, dan menahan agar
   * platform tidak menyetor ke tengkulak lebih dari nilai barang yang sah.
   *
   * `correctionAmount` tetap ditulis ke pesanan: laporan dan dashboard memakainya
   * sebagai definisi nilai akhir.
   *
   * Urutan lock: sengketa -> pesanan (keduanya sudah dipegang `mutate()`) -> tagihan.
   */
  private async terapkanEfekUang(ctx: MutationContext) {
    const invoice = await ctx.em.findOne(OrderInvoice, {
      order: ctx.order.id,
    });
    // Pesanan lama dari sebelum alur prabayar bisa belum punya tagihan. Tidak ada
    // yang bisa dikembalikan, dan koreksinya tetap tercatat di pesanan.
    if (!invoice) {
      return;
    }

    await selaraskanKreditPesanan(
      ctx.em,
      ctx.order,
      invoice,
      KitchenCreditType.KOREKSI_SENGKETA,
      `Koreksi sengketa pesanan ${ctx.order.orderNumber}`,
    );
    // Setoran baru ada kalau pesanannya sudah selesai; untuk pesanan `dikirim` ini
    // no-op, dan nilai setorannya nanti dihitung dari nilai akhir yang sudah terkoreksi.
    await selaraskanSetoran(ctx.em, invoice, nilaiAkhirPesanan(ctx.order));
  }

  private addEntry(
    ctx: MutationContext,
    caller: AuthenticatedUser,
    data: {
      kind: DisputeEntryKind;
      message: string;
      resolution?: DisputeResolution;
      amount?: number | null;
      proposalStatus?: DisputeProposalStatus;
    },
  ) {
    ctx.em.persist(
      ctx.em.create(OrderDisputeEntry, {
        dispute: ctx.dispute,
        author: ctx.em.getReference(User, caller.userId),
        authorParty: ctx.party,
        kind: data.kind,
        message: data.message,
        resolution: data.resolution ?? null,
        amount: data.amount ?? null,
        proposalStatus: data.proposalStatus ?? null,
      }),
    );
  }

  private notify(
    em: EntityManager,
    order: Order,
    to: DisputeParty[],
    caller: AuthenticatedUser,
    content: { type: NotificationType; title: string; message: string },
  ) {
    return this.notificationsService.notifyDispute(
      em,
      order,
      to,
      caller.userId,
      content,
    );
  }

  // Butuh order, order.kitchen, order.tengkulak, order.product sudah di-populate.
  private serializeSummary(dispute: OrderDispute) {
    const order = dispute.order.getEntity();
    return {
      id: dispute.id,
      status: dispute.status,
      reason: dispute.reason,
      description: dispute.description,
      openedByParty: dispute.openedByParty,
      escalatedAt: dispute.escalatedAt ?? null,
      escalatedByParty: dispute.escalatedByParty ?? null,
      resolution: dispute.resolution ?? null,
      correctionAmount: dispute.correctionAmount ?? null,
      resolutionNote: dispute.resolutionNote ?? null,
      resolvedBySuperadmin: dispute.resolvedBySuperadmin,
      resolvedAt: dispute.resolvedAt ?? null,
      orderId: order.id,
      orderNumber: order.orderNumber,
      kitchenName: order.kitchen.getEntity().name,
      tengkulakName: order.tengkulak.getEntity().name,
      productName: order.product.getEntity().name,
      createdAt: dispute.createdAt,
      updatedAt: dispute.updatedAt,
    };
  }

  // Isi pesanan yang relevan untuk menilai sengketa. Untuk Superadmin hanya terlihat lewat sini.
  private serializeOrder(order: Order) {
    const product = order.product.getEntity();
    const deliveryDate = order.deliveryDate as unknown;
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      kitchenName: order.kitchen.getEntity().name,
      tengkulakName: order.tengkulak.getEntity().name,
      productName: product.name,
      satuanSymbol: product.satuan.getEntity().symbol,
      quantity: order.quantity,
      unitPrice: order.unitPrice,
      totalPrice: order.totalPrice,
      correctionAmount: order.correctionAmount,
      finalPrice: remainingValue(order),
      deliveryDate:
        deliveryDate instanceof Date
          ? deliveryDate.toISOString().slice(0, 10)
          : String(deliveryDate),
      receivedQuantity: order.receivedQuantity ?? null,
      receiptCondition: order.receiptCondition ?? null,
      receiptNote: order.receiptNote ?? null,
    };
  }
}
