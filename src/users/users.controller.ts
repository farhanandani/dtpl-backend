import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { CreateUsersDto } from './dto/create-user.dto';
import { UpdateUsersDto } from './dto/update-user.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { UserRole } from '@App/enum/role.enum';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Daftar user baru (register, admin only)' })
  create(@Body() dto: CreateUsersDto) {
    return this.usersService.create(dto);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List user (paginated)' })
  findAll(@Query() dto: PaginationDto) {
    return this.usersService.findAll(dto);
  }

  @Get(':userId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Detail satu user' })
  findOne(@Param('userId') userId: string) {
    return this.usersService.findOne(userId);
  }

  @Patch(':userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update sebagian data user (admin only)' })
  update(@Param('userId') userId: string, @Body() dto: UpdateUsersDto) {
    return this.usersService.update(userId, dto);
  }

  @Delete(':userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Hapus user' })
  remove(@Param('userId') userId: string) {
    return this.usersService.remove(userId);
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
