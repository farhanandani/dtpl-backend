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
import { KitchenService } from './kitchen.service';
import { CreateKitchenDto } from './dto/create-kitchen.dto';
import { UpdateKitchenDto } from './dto/update-kitchen.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { UserRole } from '@App/enum/role.enum';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('kitchen')
export class KitchenController {
  constructor(private readonly kitchenService: KitchenService) {}

  @Get()
  @ApiOperation({ summary: 'List dapur (paginated)' })
  findAll(@Query() dto: PaginationDto) {
    return this.kitchenService.findAll(dto);
  }

  @Get('available-kepala-dapur')
  @ApiOperation({ summary: 'Kepala Dapur yang belum ditugaskan ke dapur' })
  findAvailableKepalaDapur() {
    return this.kitchenService.findAvailableKepalaDapur();
  }

  @Post()
  @ApiOperation({
    summary:
      'Buat dapur. Isi kepalaDapurId (akun lama) atau kepalaDapurBaru (akun baru + email aktivasi).',
  })
  create(@Body() dto: CreateKitchenDto) {
    return this.kitchenService.create(dto);
  }

  @Patch(':kitchenId')
  @ApiOperation({ summary: 'Ubah nama/alamat dapur' })
  update(
    @Param('kitchenId', ParseUUIDPipe) kitchenId: string,
    @Body() dto: UpdateKitchenDto,
  ) {
    return this.kitchenService.update(kitchenId, dto);
  }

  @Delete(':kitchenId')
  @ApiOperation({ summary: 'Hapus dapur (ditolak kalau masih punya pengguna)' })
  remove(@Param('kitchenId', ParseUUIDPipe) kitchenId: string) {
    return this.kitchenService.remove(kitchenId);
  }
}
