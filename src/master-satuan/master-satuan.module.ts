import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { MasterSatuanService } from './master-satuan.service';
import { MasterSatuanController } from './master-satuan.controller';
import { MasterSatuan } from './entities/master-satuan.entity';

@Module({
  imports: [MikroOrmModule.forFeature([MasterSatuan])],
  controllers: [MasterSatuanController],
  providers: [MasterSatuanService],
})
export class MasterSatuanModule {}
