import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ProductsService } from './products.service';
import {
  AddStockDto,
  CatalogQueryDto,
  CreateProductDto,
  MyProductsQueryDto,
  PublicCatalogQueryDto,
  SetCatalogStockDto,
  SetLowStockThresholdDto,
  SetVisibilityDto,
  UpdateProductDto,
} from './dto/product.dto';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@App/common/guards/roles.guard';
import { Roles } from '@App/common/decorators/roles.decorator';
import { CurrentUser } from '@App/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { UserRole } from '@App/enum/role.enum';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TENGKULAK)
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get('mine')
  @ApiOperation({
    summary:
      'Produk milik tengkulak yang login, plus ringkasan jumlah produk stok menipis/habis',
  })
  findMine(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: MyProductsQueryDto,
  ) {
    return this.productsService.findMine(caller, dto);
  }

  @Get(':productId')
  @ApiOperation({ summary: 'Detail produk milik tengkulak yang login' })
  findOne(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.productsService.findOne(caller, productId);
  }

  @Patch(':productId')
  @ApiOperation({
    summary: 'Ubah produk (stok lewat POST /:productId/stock)',
    description: 'photoFileIds menggantikan semua foto, urutan = urutan tampil',
  })
  update(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(caller, productId, dto);
  }

  @Post()
  @ApiOperation({ summary: 'Tambah produk (foto di-upload dulu lewat POST /files)' })
  create(
    @CurrentUser() caller: AuthenticatedUser,
    @Body() dto: CreateProductDto,
  ) {
    return this.productsService.create(caller, dto);
  }

  @Patch(':productId/visibility')
  @ApiOperation({ summary: 'Tampilkan/sembunyikan produk dari katalog' })
  setVisibility(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SetVisibilityDto,
  ) {
    return this.productsService.setVisibility(caller, productId, dto.isVisible);
  }

  @Post(':productId/stock')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Catat penambahan stok dari hasil panen' })
  addStock(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: AddStockDto,
  ) {
    return this.productsService.addStock(caller, productId, dto);
  }

  @Patch(':productId/low-stock-threshold')
  @ApiOperation({ summary: 'Atur batas stok minimum (null = matikan peringatan)' })
  setLowStockThreshold(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SetLowStockThresholdDto,
  ) {
    return this.productsService.setLowStockThreshold(
      caller,
      productId,
      dto.lowStockThreshold,
    );
  }

  @Patch(':productId/catalog-stock')
  @ApiOperation({ summary: 'Atur jumlah yang ditawarkan di katalog (maks. stok, null = seluruh stok)' })
  setCatalogStock(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SetCatalogStockDto,
  ) {
    return this.productsService.setCatalogStock(caller, productId, dto.catalogStock);
  }

  @Get(':productId/stock-history')
  @ApiOperation({ summary: 'Riwayat perubahan stok satu produk (terbaru dulu)' })
  findStockHistory(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query() dto: PaginationDto,
  ) {
    return this.productsService.findStockHistory(caller, productId, dto);
  }
}

// Tanpa login, untuk landing page. Harus didaftarkan sebelum CatalogController di
// products.module.ts: kalau tidak, /catalog/public tertangkap rute /catalog/:productId
// yang dijaga JWT dan pengunjung mendapat 401.
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('catalog/public')
export class PublicCatalogController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Katalog publik untuk landing page: produk yang tampil, harga jual tengkulak, dan foto (URL berlaku 1 jam)',
  })
  findAll(@Query() dto: PublicCatalogQueryDto) {
    return this.productsService.findPublicCatalog(dto);
  }
}

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.AKUNTAN_DAPUR, UserRole.KEPALA_DAPUR)
@Controller('catalog')
export class CatalogController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @ApiOperation({ summary: 'Katalog produk yang tampil dari semua tengkulak' })
  findAll(
    @CurrentUser() caller: AuthenticatedUser,
    @Query() dto: CatalogQueryDto,
  ) {
    return this.productsService.findCatalog(caller, dto);
  }

  @Get(':productId')
  @ApiOperation({ summary: 'Detail produk di katalog (hanya yang tampil)' })
  findOne(
    @CurrentUser() caller: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.productsService.findCatalogProduct(caller, productId);
  }
}
