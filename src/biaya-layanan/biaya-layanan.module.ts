import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { BiayaLayananRule } from './entities/biaya-layanan-rule.entity';
import { BiayaLayananService } from './biaya-layanan.service';
import { PendapatanService } from './pendapatan.service';
import { BiayaLayananController } from './biaya-layanan.controller';

@Module({
  imports: [MikroOrmModule.forFeature([BiayaLayananRule])],
  controllers: [BiayaLayananController],
  providers: [BiayaLayananService, PendapatanService],
})
export class BiayaLayananModule {}
