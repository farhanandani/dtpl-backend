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
import { OrdersService } from './orders.service';
import {
  CompleteOrderDto,
  CreateOrderDto,
  OrdersQueryDto,
  RejectOrderDto,
} from './dto/order.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { UserRole } from '@App/enum/role.enum';

// Superadmin tidak punya akses pesanan (transaksi antara dapur dan tengkulak).
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({ summary: 'Pesanan dapur pemanggil / pesanan masuk untuk tengkulak, dengan ringkasan per status' })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: OrdersQueryDto,
  ) {
    return this.ordersService.findAll(caller, dto);
  }

  @Get(':orderId')
  @Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR, UserRole.TENGKULAK)
  @ApiOperation({ summary: 'Detail pesanan beserta riwayat perubahan status' })
  findOne(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.findOne(caller, orderId);
  }

  @Post()
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'Buat pesanan (stok produk langsung berkurang)' })
  create(
    @CurrentUser() caller: AuthenticatedUser,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.create(caller, dto);
  }

  @Patch(':orderId/accept')
  @Roles(UserRole.TENGKULAK)
  @ApiOperation({ summary: 'menunggu -> diproses' })
  accept(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.accept(caller, orderId);
  }

  @Patch(':orderId/reject')
  @Roles(UserRole.TENGKULAK)
  @ApiOperation({ summary: 'menunggu -> ditolak (stok dikembalikan)' })
  reject(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: RejectOrderDto,
  ) {
    return this.ordersService.reject(caller, orderId, dto);
  }

  @Patch(':orderId/ship')
  @Roles(UserRole.TENGKULAK)
  @ApiOperation({ summary: 'diproses -> dikirim' })
  ship(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.ship(caller, orderId);
  }

  @Patch(':orderId/complete')
  @Roles(UserRole.AKUNTAN_DAPUR)
  @ApiOperation({ summary: 'dikirim -> selesai: dapur mencatat jumlah diterima, kondisi, dan catatan' })
  complete(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CompleteOrderDto,
  ) {
    return this.ordersService.complete(caller, orderId, dto);
  }
}
