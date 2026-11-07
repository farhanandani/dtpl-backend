import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Product } from './entities/product.entity';
import { StockMovement } from './entities/stock-movement.entity';
import { ProductsService } from './products.service';
import {
  CatalogController,
  ProductsController,
  PublicCatalogController,
} from './products.controller';
import { StorageModule } from '@App/storage/storage.module';

@Module({
  imports: [MikroOrmModule.forFeature([Product, StockMovement]), StorageModule],
  // PublicCatalogController sebelum CatalogController, lihat komentarnya.
  controllers: [ProductsController, PublicCatalogController, CatalogController],
  providers: [ProductsService],
})
export class ProductsModule {}
