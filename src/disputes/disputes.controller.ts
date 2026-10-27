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
import { DisputesService } from './disputes.service';
import {
  DisputeMessageDto,
  DisputeResolutionDto,
  EscalateDisputeDto,
  ListDisputesDto,
  OpenDisputeDto,
} from './dto/dispute.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';

// Pihak sengketa: Akuntan Dapur dan tengkulak. Kepala Dapur hanya melihat.
// Superadmin hanya melihat dan memutus sengketa yang sudah dieskalasi.
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('disputes')
export class DisputesController {
  constructor(private readonly disputesService: DisputesService) {}

  @Get()
  @Roles(
    UserRole.AKUNTAN_DAPUR,
    UserRole.KEPALA_DAPUR,
    UserRole.TENGKULAK,
    UserRole.ADMIN,
  )
  @ApiOperation({
    summary: 'Daftar sengketa pemanggil (Superadmin: yang dieskalasi)',
  })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: ListDisputesDto,
  ) {
    return this.disputesService.findAll(caller, dto);
  }

  @Get(':disputeId')
  @Roles(
    UserRole.AKUNTAN_DAPUR,
    UserRole.KEPALA_DAPUR,
    UserRole.TENGKULAK,
    UserRole.ADMIN,
  )
  @ApiOperation({
    summary: 'Detail sengketa: isi pesanan, percakapan, usulan, dan putusan',
  })
  findOne(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
  ) {
    return this.disputesService.findOne(caller, disputeId);
  }

  @Post()
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({
    summary: 'Ajukan sengketa untuk pesanan berstatus dikirim atau selesai',
  })
  open(@CurrentUser() caller: AuthenticatedUser, @Body() dto: OpenDisputeDto) {
    return this.disputesService.open(caller, dto);
  }

  @Post(':disputeId/messages')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({ summary: 'Kirim tanggapan di percakapan sengketa' })
  postMessage(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
    @Body() dto: DisputeMessageDto,
  ) {
    return this.disputesService.postMessage(caller, disputeId, dto);
  }

  @Post(':disputeId/proposals')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({
    summary: 'Usulkan penyelesaian (menggantikan usulan yang masih menunggu)',
  })
  propose(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
    @Body() dto: DisputeResolutionDto,
  ) {
    return this.disputesService.propose(caller, disputeId, dto);
  }

  @Patch(':disputeId/proposals/:entryId/approve')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({
    summary: 'Setujui usulan pihak lawan: sengketa selesai',
  })
  approveProposal(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
  ) {
    return this.disputesService.approveProposal(caller, disputeId, entryId);
  }

  @Patch(':disputeId/proposals/:entryId/reject')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({ summary: 'Tolak usulan pihak lawan' })
  rejectProposal(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
  ) {
    return this.disputesService.rejectProposal(caller, disputeId, entryId);
  }

  @Patch(':disputeId/escalate')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({ summary: 'Minta Superadmin menengahi sengketa' })
  escalate(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
    @Body() dto: EscalateDisputeDto,
  ) {
    return this.disputesService.escalate(caller, disputeId, dto);
  }

  @Patch(':disputeId/decide')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Putusan Superadmin atas sengketa yang dieskalasi' })
  decide(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
    @Body() dto: DisputeResolutionDto,
  ) {
    return this.disputesService.decide(caller, disputeId, dto);
  }
}
