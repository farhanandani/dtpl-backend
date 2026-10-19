import { PartialType } from '@nestjs/swagger';
import { CreateMasterKategoriDto } from './create-master-kategori.dto';

export class UpdateMasterKategoriDto extends PartialType(
  CreateMasterKategoriDto,
) {}
