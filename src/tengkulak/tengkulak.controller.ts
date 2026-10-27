import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { TengkulakService } from './tengkulak.service';
import {
  CreateTengkulakDto,
  LookupTengkulakDto,
  SearchTengkulakDto,
  UpdateTengkulakDto,
} from './dto/create-tengkulak.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('tengkulak')
export class TengkulakController {
  constructor(private readonly tengkulakService: TengkulakService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR)
  @ApiOperation({
    summary:
      'Daftar & pencarian tengkulak. Superadmin: semua tengkulak & semua dapurnya. Dapur: bawaan yang terhubung ke dapur pemanggil, scope=semua untuk semua tengkulak.',
  })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: SearchTengkulakDto,
  ) {
    return this.tengkulakService.findAll(caller, dto);
  }

  @Get('areas')
  @Roles(UserRole.ADMIN, UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR)
  @ApiOperation({ summary: 'Daftar area operasional unik, untuk pilihan filter' })
  findAreas(@CurrentUser() caller: AuthenticatedUser) {
    return this.tengkulakService.findAreas(caller);
  }

  @Get('lookup')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Cari tengkulak by nomor HP di semua dapur (null kalau belum ada)' })
  lookup(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: LookupTengkulakDto,
  ) {
    return this.tengkulakService.lookupByPhone(caller, dto.phone);
  }

  @Post()
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Daftarkan tengkulak baru ke dapur pemanggil' })
  create(
    @CurrentUser() caller: AuthenticatedUser,
    @Body() dto: CreateTengkulakDto,
  ) {
    return this.tengkulakService.create(caller, dto);
  }

  @Patch(':tengkulakId')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Ubah data tengkulak yang terhubung ke dapur pemanggil' })
  update(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('tengkulakId', ParseUUIDPipe) tengkulakId: string,
    @Body() dto: UpdateTengkulakDto,
  ) {
    return this.tengkulakService.update(caller, tengkulakId, dto);
  }

  @Post(':tengkulakId/link-kitchen')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Hubungkan tengkulak yang sudah ada ke dapur pemanggil' })
  linkKitchen(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('tengkulakId', ParseUUIDPipe) tengkulakId: string,
  ) {
    return this.tengkulakService.linkToCallerKitchen(caller, tengkulakId);
  }
}
