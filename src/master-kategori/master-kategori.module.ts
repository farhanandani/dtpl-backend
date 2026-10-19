import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { MasterKategoriService } from './master-kategori.service';
import { MasterKategoriController } from './master-kategori.controller';
import { MasterKategori } from './entities/master-kategori.entity';
import { MasterSubKategori } from '@App/master-sub-kategori/entities/master-sub-kategori.entity';

@Module({
  imports: [MikroOrmModule.forFeature([MasterKategori, MasterSubKategori])],
  controllers: [MasterKategoriController],
  providers: [MasterKategoriService],
})
export class MasterKategoriModule {}
