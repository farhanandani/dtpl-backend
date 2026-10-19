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
import { MasterSatuanService } from './master-satuan.service';
import { CreateMasterSatuanDto } from './dto/create-master-satuan.dto';
import { UpdateMasterSatuanDto } from './dto/update-master-satuan.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { UserRole } from '@App/enum/role.enum';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('master-satuan')
export class MasterSatuanController {
  constructor(private readonly masterSatuanService: MasterSatuanService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Buat satuan baru' })
  create(@Body() dto: CreateMasterSatuanDto) {
    return this.masterSatuanService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List satuan (paginated)' })
  findAll(@Query() paginationDto: PaginationDto) {
    return this.masterSatuanService.findAll(paginationDto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detail satu satuan' })
  findOne(@Param('id') id: string) {
    return this.masterSatuanService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update data satuan' })
  update(@Param('id') id: string, @Body() dto: UpdateMasterSatuanDto) {
    return this.masterSatuanService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Hapus satuan' })
  remove(@Param('id') id: string) {
    return this.masterSatuanService.remove(id);
  }
}
