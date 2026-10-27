import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';

// Setiap user hanya bisa melihat dan mengubah notifikasinya sendiri.
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Notifikasi aktivitas rantai pasok milik pemanggil, terbaru dulu',
  })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: ListNotificationsDto,
  ) {
    return this.notificationsService.findAll(caller, dto);
  }

  @Get('unread-count')
  @ApiOperation({
    summary: 'Jumlah notifikasi yang belum dibaca (untuk badge)',
  })
  countUnread(@CurrentUser() caller: AuthenticatedUser) {
    return this.notificationsService.countUnread(caller);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Tandai semua notifikasi sudah dibaca' })
  markAllAsRead(@CurrentUser() caller: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(caller);
  }

  @Patch(':notificationId/read')
  @ApiOperation({ summary: 'Tandai satu notifikasi sudah dibaca' })
  markAsRead(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
  ) {
    return this.notificationsService.markAsRead(caller, notificationId);
  }
}
