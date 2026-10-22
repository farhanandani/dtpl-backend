import {
  Body,
  Controller,
  Delete,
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
import { UsersService } from './users.service';
import { CreateUsersDto } from './dto/create-user.dto';
import { UpdateUsersDto } from './dto/update-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR)
  @ApiOperation({
    summary:
      'List user (paginated). Non-admin cuma melihat user di dapurnya sendiri.',
  })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: ListUsersDto,
  ) {
    return this.usersService.findAll(caller, dto);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.AKUNTAN_DAPUR)
  @ApiOperation({
    summary: 'Buat akun baru tanpa password, link aktivasi dikirim ke email',
  })
  create(
    @CurrentUser() caller: AuthenticatedUser,
    @Body() dto: CreateUsersDto,
  ) {
    return this.usersService.create(caller, dto);
  }

  @Patch(':userId')
  @Roles(UserRole.ADMIN, UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Update sebagian data user (role tidak bisa diubah)' })
  update(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateUsersDto,
  ) {
    return this.usersService.update(caller, userId, dto);
  }

  @Delete(':userId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Hapus user (tidak bisa menghapus diri sendiri)' })
  remove(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.usersService.remove(caller, userId);
  }

  @Post(':userId/resend-activation')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Kirim ulang link aktivasi (user menunggu aktivasi)' })
  resendActivation(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.usersService.resendActivation(caller, userId);
  }

  @Post(':userId/resend-activation')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.AKUNTAN_DAPUR)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Kirim ulang link aktivasi ke email user' })
  async resendActivation(@Param('userId') userId: string) {
    await this.usersService.resendActivation(userId);
    return { message: 'Link aktivasi dikirim ulang' };
  }
}
