import { PartialType } from '@nestjs/swagger';
import { CreateMasterSubKategoriDto } from './create-master-sub-kategori.dto';

export class UpdateMasterSubKategoriDto extends PartialType(
  CreateMasterSubKategoriDto,
) {}
