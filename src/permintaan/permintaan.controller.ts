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

// Permintaan kebutuhan dapur (SCM#37). Akuntan Dapur mengelola, Kepala Dapur hanya melihat,
// Tengkulak melihat permintaan terbuka dari semua dapur. Superadmin tidak punya akses, sama seperti pesanan.
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('permintaan')
export class PermintaanController {
  constructor(private readonly permintaanService: PermintaanService) {}

  @Get()
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({
    summary:
      'Permintaan dapur pemanggil / permintaan terbuka dari semua dapur untuk tengkulak',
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
  @ApiOperation({ summary: 'Buat permintaan kebutuhan untuk dapur pemanggil' })
  create(
    @CurrentUser() caller: AuthenticatedUser,
    @Body() dto: CreatePermintaanDto,
  ) {
    return this.permintaanService.create(caller, dto);
  }

  @Patch(':id')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Ubah permintaan yang masih terbuka' })
  update(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePermintaanDto,
  ) {
    return this.permintaanService.update(caller, id, dto);
  }

  @Patch(':id/fulfill')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'terbuka -> terpenuhi' })
  fulfill(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.permintaanService.fulfill(caller, id);
  }

  @Patch(':id/cancel')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'terbuka -> dibatalkan, dengan alasan' })
  cancel(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelPermintaanDto,
  ) {
    return this.permintaanService.cancel(caller, id, dto);
  }
}
