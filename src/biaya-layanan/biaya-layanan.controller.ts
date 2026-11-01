import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';
import { BiayaLayananService } from './biaya-layanan.service';
import { PendapatanService } from './pendapatan.service';
import { CreateBiayaLayananRuleDto } from './dto/create-biaya-layanan-rule.dto';
import { UpdateBiayaLayananRuleDto } from './dto/update-biaya-layanan-rule.dto';
import { SetStatusBiayaLayananDto } from './dto/set-status-biaya-layanan.dto';
import {
  ListBiayaLayananQueryDto,
  PendapatanQueryDto,
} from './dto/biaya-layanan-query.dto';

// Pengelolaan aturan dan laporan pendapatan hanya untuk Superadmin (UserRole.ADMIN).
// Satu-satunya endpoint untuk dapur adalah GET /berlaku, sebagai sumber pratinjau biaya.
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('biaya-layanan')
export class BiayaLayananController {
  constructor(
    private readonly biayaLayananService: BiayaLayananService,
    private readonly pendapatanService: PendapatanService,
  ) {}

  // Rute statis harus dideklarasikan sebelum ':id', kalau tidak ParseUUIDPipe menolaknya.
  @Get('pendapatan')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Ringkasan pendapatan biaya layanan per dapur dan periode',
    description:
      'Angka agregat saja, tanpa isi pesanan. Hanya pesanan selesai yang dihitung, ' +
      'berdasarkan tanggal biaya dibebankan (WIB).',
  })
  pendapatan(@Query() query: PendapatanQueryDto) {
    return this.pendapatanService.ringkasan(query);
  }

  @Get('berlaku')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR)
  @ApiOperation({
    summary: 'Tarif biaya layanan yang berlaku untuk dapur pemanggil',
    description:
      'Dipakai untuk pratinjau biaya sebelum pesanan dibuat. Nilai yang mengikat tetap ' +
      'dihitung server saat pesanan dibuat dan saat pesanan diterima tengkulak.',
  })
  berlaku(@CurrentUser() caller: AuthenticatedUser) {
    return this.biayaLayananService.berlakuUntukPemanggil(caller);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Buat aturan biaya layanan' })
  create(@Body() dto: CreateBiayaLayananRuleDto) {
    return this.biayaLayananService.create(dto);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Daftar aturan biaya layanan (paginated)' })
  findAll(@Query() query: ListBiayaLayananQueryDto) {
    return this.biayaLayananService.findAll(query);
  }

  @Get(':ruleId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Detail satu aturan biaya layanan' })
  findOne(@Param('ruleId', ParseUUIDPipe) ruleId: string) {
    return this.biayaLayananService.findOne(ruleId);
  }

  @Patch(':ruleId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Ubah aturan biaya layanan' })
  update(
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Body() dto: UpdateBiayaLayananRuleDto,
  ) {
    return this.biayaLayananService.update(ruleId, dto);
  }

  @Patch(':ruleId/status')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Aktifkan atau nonaktifkan aturan biaya layanan',
    description:
      'Aturan yang sudah dipakai pesanan tidak bisa dihapus, tapi tetap bisa dinonaktifkan.',
  })
  setStatus(
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Body() dto: SetStatusBiayaLayananDto,
  ) {
    return this.biayaLayananService.setStatus(ruleId, dto.isActive);
  }

  @Delete(':ruleId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Hapus aturan biaya layanan',
    description: 'Ditolak kalau aturan sudah dipakai pesanan.',
  })
  remove(@Param('ruleId', ParseUUIDPipe) ruleId: string) {
    return this.biayaLayananService.remove(ruleId);
  }
}
