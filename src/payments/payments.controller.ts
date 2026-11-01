import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBearerAuth,
  ApiExcludeEndpoint,
  ApiOperation,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';
import { PaymentsService } from './payments.service';
import { SetoranService } from './setoran.service';
import { KreditService } from './kredit.service';
import { BatalkanTagihanDto, ListTagihanQueryDto } from './dto/payments.dto';
import { ListSetoranQueryDto, TandaiTransferDto } from './dto/setoran.dto';
import { ListKreditQueryDto } from './dto/kredit.dto';

/**
 * Endpoint webhook gateway: `POST /api/billing/webhook/sumopod`.
 *
 * Sengaja TANPA JwtAuthGuard: yang memanggil adalah Sumopod, bukan pengguna.
 * Otentikasinya lewat tanda tangan di dalam body, dan ThrottlerGuard membatasi
 * penyalahgunaan dari luar. Dipisah ke controller sendiri supaya tidak ada guard
 * tingkat kelas yang perlu dikecualikan untuk satu route.
 *
 * Prefix `api/billing` ditulis literal karena aplikasi ini tidak memakai
 * setGlobalPrefix -- seluruh endpoint lain ada di root (`/orders`, `/catalog`).
 * Path ini dipatok dari luar: ia yang didaftarkan di dashboard Sumopod.
 */
@Controller('api/billing')
export class PaymentsWebhookController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('webhook/sumopod')
  @UseGuards(ThrottlerGuard)
  // Batas global (5 per menit) disetel untuk login dan terlalu ketat di sini:
  // semua kiriman Sumopod datang dari satu IP, jadi kiriman keenam dalam satu
  // menit akan 429. Gateway memang mengirim ulang, tapi lonjakan wajar (beberapa
  // dapur membayar bersamaan) tidak boleh ditolak sebagai satu kelompok.
  // Otentikasi sebenarnya ada pada tanda tangan di body, bukan pada rate limit.
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiExcludeEndpoint()
  webhook(@Req() req: RawBodyRequest<Request>) {
    // Verifikasi dihitung dari byte asli: satu karakter whitespace yang diformat
    // ulang sudah merusak tanda tangannya.
    return this.paymentsService.tanganiWebhook(
      req.rawBody,
      req.headers as Record<string, string | undefined>,
    );
  }
}

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('payments/tagihan')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Daftar tagihan (paginated)',
    description:
      'Dapur hanya melihat tagihan dapurnya. Superadmin melihat semua dan bisa memfilter per dapur.',
  })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() query: ListTagihanQueryDto,
  ) {
    return this.paymentsService.findAll(caller, query);
  }

  @Get(':invoiceId')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.ADMIN)
  @ApiOperation({ summary: 'Detail satu tagihan' })
  findOne(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.paymentsService.findOne(caller, invoiceId);
  }

  @Post(':invoiceId/link')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({
    summary: 'Terbitkan atau perbarui kode pembayaran QRIS',
    description:
      'Ditolak kalau tagihan sudah lunas, sudah dibatalkan, atau bernilai 0 (mis. tertutup penuh saldo kredit, yang langsung ditandai lunas). ' +
      'Nominalnya beku sejak tagihan lahir, jadi kode bisa diterbitkan ulang berkali-kali tanpa mengubah apa pun, dan sengketa tetap bisa diajukan setelahnya.',
  })
  terbitkanLink(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.paymentsService.terbitkanLink(caller, invoiceId);
  }

  @Patch(':invoiceId/batal')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Batalkan tagihan',
    description: 'Ditolak kalau tagihan sudah lunas atau sudah dibatalkan.',
  })
  batalkan(
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() dto: BatalkanTagihanDto,
  ) {
    return this.paymentsService.batalkan(invoiceId, dto);
  }
}

/**
 * Kewajiban setoran ke tengkulak. Hanya Superadmin: transfernya dilakukan manual
 * dari dashboard Sumopod, sistem hanya mencatat apa yang terutang dan mana yang
 * sudah dikirim.
 */
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('payments/setoran')
export class SetoranController {
  constructor(private readonly setoranService: SetoranService) {}

  @Get()
  @ApiOperation({
    summary: 'Daftar kewajiban setoran ke tengkulak (paginated)',
    description:
      'Menyertakan ringkasan total yang masih menunggu dan yang sudah ditransfer.',
  })
  findAll(@Query() query: ListSetoranQueryDto) {
    return this.setoranService.findAll(query);
  }

  @Patch(':setoranId/tandai-transfer')
  @ApiOperation({
    summary: 'Tandai setoran sudah ditransfer ke tengkulak',
    description: 'Ditolak kalau setoran sudah pernah ditandai.',
  })
  tandaiTransfer(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('setoranId', ParseUUIDPipe) setoranId: string,
    @Body() dto: TandaiTransferDto,
  ) {
    return this.setoranService.tandaiTransfer(caller, setoranId, dto);
  }
}

/**
 * Saldo kredit dapur: kelebihan bayar prabayar yang otomatis memotong tagihan pesanan
 * berikutnya. Dapur melihat buku besarnya sendiri, Superadmin bisa memfilter per dapur.
 */
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('payments/kredit')
export class KreditController {
  constructor(private readonly kreditService: KreditService) {}

  @Get()
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Saldo dan riwayat kredit dapur (paginated)',
    description:
      'Saldo adalah jumlah seluruh entri: positif kredit masuk, negatif kredit terpakai. ' +
      'Untuk Superadmin, `saldo` bernilai null kecuali `kitchenId` diisi -- menjumlahkan kredit lintas dapur tidak berarti apa pun.',
  })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() query: ListKreditQueryDto,
  ) {
    return this.kreditService.findAll(caller, query);
  }
}
