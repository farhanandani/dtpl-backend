import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { PermintaanService } from './permintaan.service';
import { PenawaranService } from './penawaran.service';
import {
  CancelPermintaanDto,
  CreatePermintaanDto,
  PermintaanQueryDto,
  UpdatePermintaanDto,
} from './dto/permintaan.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';

// Permintaan kebutuhan dapur sebagai open tender (SCM#37). Akuntan Dapur mengelola, Kepala Dapur hanya melihat,
// Tengkulak melihat permintaan terbuka dari semua dapur. Superadmin tidak punya akses, sama seperti pesanan.
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('permintaan')
export class PermintaanController {
  constructor(
    private readonly permintaanService: PermintaanService,
    private readonly penawaranService: PenawaranService,
  ) {}

  @Get()
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({
    summary:
      'Dapur: permintaan dapurnya + jumlah penawaran. Tengkulak: permintaan terbuka dari semua dapur + penawarannya sendiri',
  })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: PermintaanQueryDto,
  ) {
    return this.permintaanService.findAll(caller, dto);
  }

  @Get(':id')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({ summary: 'Detail permintaan' })
  findOne(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.permintaanService.findOne(caller, id);
  }

  @Post()
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Buka permintaan untuk dapur pemanggil' })
  create(
    @CurrentUser() caller: AuthenticatedUser,
    @Body() dto: CreatePermintaanDto,
  ) {
    return this.permintaanService.create(caller, dto);
  }

  @Patch(':id')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({
    summary: 'Ubah permintaan yang terbuka dan belum mendapat penawaran',
  })
  update(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePermintaanDto,
  ) {
    return this.permintaanService.update(caller, id, dto);
  }

  @Patch(':id/cancel')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({
    summary: 'terbuka -> dibatalkan, dengan alasan, selama belum ada penawaran',
  })
  cancel(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelPermintaanDto,
  ) {
    return this.permintaanService.cancel(caller, id, dto);
  }

  @Get(':id/penawaran')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR)
  @ApiOperation({
    summary: 'Bandingkan semua penawaran yang masuk pada satu permintaan',
  })
  listOffers(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.permintaanService.listOffers(caller, id);
  }

  @Patch(':id/penawaran/:penawaranId/select')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({
    summary:
      'Pilih satu penawaran: permintaan terpenuhi, penawaran lain ditolak, pesanan terbentuk',
  })
  select(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('penawaranId', ParseUUIDPipe) penawaranId: string,
  ) {
    return this.penawaranService.select(caller, id, penawaranId);
  }
}
