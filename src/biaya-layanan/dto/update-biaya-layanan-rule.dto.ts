import { PartialType } from '@nestjs/swagger';
import { CreateBiayaLayananRuleDto } from './create-biaya-layanan-rule.dto';

export class UpdateBiayaLayananRuleDto extends PartialType(
  CreateBiayaLayananRuleDto,
) {}
