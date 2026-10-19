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
import { MasterKategoriService } from './master-kategori.service';
import { CreateMasterKategoriDto } from './dto/create-master-kategori.dto';
import { UpdateMasterKategoriDto } from './dto/update-master-kategori.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { UserRole } from '@App/enum/role.enum';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('master-kategori')
export class MasterKategoriController {
  constructor(private readonly masterKategoriService: MasterKategoriService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Buat kategori baru' })
  create(@Body() dto: CreateMasterKategoriDto) {
    return this.masterKategoriService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List kategori (paginated)' })
  findAll(@Query() paginationDto: PaginationDto) {
    return this.masterKategoriService.findAll(paginationDto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detail satu kategori' })
  findOne(@Param('id') id: string) {
    return this.masterKategoriService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update data kategori' })
  update(@Param('id') id: string, @Body() dto: UpdateMasterKategoriDto) {
    return this.masterKategoriService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Hapus kategori (gagal jika masih punya sub-kategori)',
  })
  remove(@Param('id') id: string) {
    return this.masterKategoriService.remove(id);
  }
}
