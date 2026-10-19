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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { MasterSubKategoriService } from './master-sub-kategori.service';
import { CreateMasterSubKategoriDto } from './dto/create-master-sub-kategori.dto';
import { UpdateMasterSubKategoriDto } from './dto/update-master-sub-kategori.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { UserRole } from '@App/enum/role.enum';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('master-sub-kategori')
export class MasterSubKategoriController {
  constructor(
    private readonly masterSubKategoriService: MasterSubKategoriService,
  ) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Buat sub-kategori baru' })
  create(@Body() dto: CreateMasterSubKategoriDto) {
    return this.masterSubKategoriService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List sub-kategori (paginated)' })
  @ApiQuery({
    name: 'masterKategoriId',
    required: false,
    description: 'Filter sub-kategori berdasarkan kategori induk',
  })
  findAll(
    @Query() paginationDto: PaginationDto,
    @Query('masterKategoriId') masterKategoriId?: string,
  ) {
    return this.masterSubKategoriService.findAll(
      paginationDto,
      masterKategoriId,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detail satu sub-kategori' })
  findOne(@Param('id') id: string) {
    return this.masterSubKategoriService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update data sub-kategori' })
  update(@Param('id') id: string, @Body() dto: UpdateMasterSubKategoriDto) {
    return this.masterSubKategoriService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Hapus sub-kategori' })
  remove(@Param('id') id: string) {
    return this.masterSubKategoriService.remove(id);
  }
}
