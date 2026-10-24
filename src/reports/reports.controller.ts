import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { ReportQueryDto } from './dto/report-query.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';

// Superadmin tidak punya akses, sama seperti pesanan.
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get()
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({
    summary: 'Laporan pembelian (dapur) atau penjualan (tengkulak)',
    description:
      'Total transaksi dan rincian per produk dari pesanan selesai dalam rentang tanggal',
  })
  getReport(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: ReportQueryDto,
  ) {
    return this.reportsService.getReport(caller, dto);
  }
}
