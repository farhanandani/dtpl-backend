import { PartialType } from '@nestjs/swagger';
import { CreateMasterSatuanDto } from './create-master-satuan.dto';

export class UpdateMasterSatuanDto extends PartialType(CreateMasterSatuanDto) {}
