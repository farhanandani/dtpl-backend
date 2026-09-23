import { forwardRef, Module } from '@nestjs/common';
import { FilesService } from './files.service';
import { FilesController } from './files.controller';
import { StorageModule } from '@App/storage/storage.module';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Files } from './entities/file.entity';

@Module({
  imports: [
    MikroOrmModule.forFeature([Files]),
    StorageModule,
  ],
  controllers: [FilesController],
  providers: [FilesService],
  exports: [FilesService],
})
export class FilesModule {}
