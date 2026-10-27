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
import { PenawaranService } from './penawaran.service';
import {
  CreatePenawaranDto,
  PenawaranQueryDto,
  UpdatePenawaranDto,
} from './dto/penawaran.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';

// Penawaran tengkulak atas permintaan dapur (SCM#38). Hanya tengkulak; dapur membandingkan dan memilih
// lewat /permintaan/:id/penawaran.
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TENGKULAK)
@Controller('penawaran')
export class PenawaranController {
  constructor(private readonly penawaranService: PenawaranService) {}

  @Get()
  @ApiOperation({
    summary:
      'Penawaran milik tengkulak pemanggil (Diajukan, Dipilih, Ditolak, Ditarik)',
  })
  findMine(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: PenawaranQueryDto,
  ) {
    return this.penawaranService.findMine(caller, dto);
  }

  @Post()
  @ApiOperation({ summary: 'Ajukan penawaran untuk permintaan yang terbuka' })
  create(
    @CurrentUser() caller: AuthenticatedUser,
    @Body() dto: CreatePenawaranDto,
  ) {
    return this.penawaranService.create(caller, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Revisi penawaran selama permintaan masih terbuka' })
  update(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePenawaranDto,
  ) {
    return this.penawaranService.update(caller, id, dto);
  }

  @Patch(':id/withdraw')
  @ApiOperation({ summary: 'Tarik penawaran selama permintaan masih terbuka' })
  withdraw(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.penawaranService.withdraw(caller, id);
  }
}
