import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Permintaan } from './entities/permintaan.entity';
import { PermintaanService } from './permintaan.service';
import { PermintaanController } from './permintaan.controller';

@Module({
  imports: [MikroOrmModule.forFeature([Permintaan])],
  controllers: [PermintaanController],
  providers: [PermintaanService],
})
export class PermintaanModule {}
