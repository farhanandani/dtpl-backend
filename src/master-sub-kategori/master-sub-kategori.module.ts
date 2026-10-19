import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { MasterSubKategoriService } from './master-sub-kategori.service';
import { MasterSubKategoriController } from './master-sub-kategori.controller';
import { MasterSubKategori } from './entities/master-sub-kategori.entity';
import { MasterKategori } from '@App/master-kategori/entities/master-kategori.entity';

@Module({
  imports: [MikroOrmModule.forFeature([MasterSubKategori, MasterKategori])],
  controllers: [MasterSubKategoriController],
  providers: [MasterSubKategoriService],
})
export class MasterSubKategoriModule {}
