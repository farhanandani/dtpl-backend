import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { KitchenService } from './kitchen.service';
import { CreateKitchenDto } from './dto/create-kitchen.dto';
import { UpdateKitchenDto } from './dto/update-kitchen.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { UserRole } from '@App/enum/role.enum';

@ApiTags('kitchen')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('kitchen')
export class KitchenController {
  constructor(private readonly kitchenService: KitchenService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Buat dapur baru + tugaskan kepala dapur' })
  create(@Body() dto: CreateKitchenDto) {
    return this.kitchenService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List dapur (paginated)' })
  findAll(@Query() paginationDto: PaginationDto) {
    return this.kitchenService.findAll(paginationDto);
  }

  @Get('available-kepala-dapur')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'List user role kepala_dapur yang belum ditugaskan ke dapur mana pun',
  })
  findAvailableKepalaDapur() {
    return this.kitchenService.findAvailableKepalaDapur();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detail satu dapur' })
  findOne(@Param('id') id: string) {
    return this.kitchenService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update data dapur / ganti kepala dapur' })
  update(@Param('id') id: string, @Body() dto: UpdateKitchenDto) {
    return this.kitchenService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Hapus dapur' })
  remove(@Param('id') id: string) {
    return this.kitchenService.remove(id);
  }
}
