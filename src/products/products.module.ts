import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Product } from './entities/product.entity';
import { ProductsService } from './products.service';
import { CatalogController, ProductsController } from './products.controller';
import { StorageModule } from '@App/storage/storage.module';

@Module({
  imports: [MikroOrmModule.forFeature([Product]), StorageModule],
  controllers: [ProductsController, CatalogController],
  providers: [ProductsService],
})
export class ProductsModule {}
