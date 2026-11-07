import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, FilterQuery, LockMode, raw, ref } from '@mikro-orm/core';
import { Product } from './entities/product.entity';
import { StockMovement } from './entities/stock-movement.entity';
import { recordStockMovement } from './stock-movement.util';
import { availableStock } from './available-stock.util';
import { isLowStock } from './low-stock.util';
import {
  AddStockDto,
  CatalogQueryDto,
  CreateProductDto,
  MAX_PRODUCT_PHOTOS,
  MyProductsQueryDto,
  PublicCatalogQueryDto,
  UpdateProductDto,
} from './dto/product.dto';
import { toPublicCatalogItem } from './public-catalog.util';
import { StockMovementType } from '@App/enum/stock-movement-type.enum';
import { Files } from '@App/files/entities/file.entity';
import { MasterKategori } from '@App/master-kategori/entities/master-kategori.entity';
import { MasterSatuan } from '@App/master-satuan/entities/master-satuan.entity';
import { User } from '@App/users/entities/user.entity';
import { SatuanType } from '@App/enum/satuan-type.enum';
import type { AuthenticatedUser } from '@App/common/decorators/current-user.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { requireCallerKitchen } from '@App/common/utils/kitchen-scope.util';
import {
  hargaKatalogDenganBiaya,
  TarifBiayaLayanan,
} from '@App/biaya-layanan/biaya-layanan.util';
import { resolveBiayaLayanan } from '@App/biaya-layanan/resolve-biaya-layanan.util';
import { getOrCreateTengkulakProfile } from '@App/common/utils/tengkulak-profile.util';
import { StorageService } from '@App/storage/storage.service';
import { Order } from '@App/orders/entities/order.entity';

const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png'];
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const PHOTO_URL_EXPIRES_IN = 3600;
const PRODUCT_POPULATE = ['kategori', 'satuan', 'tengkulak', 'photos'] as const;

// Stok di bawah batas minimum yang diatur tengkulak (produk tanpa batas tidak pernah masuk).
const LOW_STOCK_FILTER = {
  lowStockThreshold: { $ne: null },
  [raw((alias) => `${alias}.stock < ${alias}.low_stock_threshold`)]: [],
};

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly storageService: StorageService,
  ) {}

  async findMine(caller: AuthenticatedUser, dto: MyProductsQueryDto) {
    const tengkulak = await this.getCallerTengkulak(caller);
    await this.em.flush();

    const mine = { tengkulak: tengkulak.id };
    const where: FilterQuery<Product> = dto.lowStock
      ? { ...mine, ...LOW_STOCK_FILTER }
      : mine;

    const [items, total] = await this.em.findAndCount(Product, where, {
      populate: PRODUCT_POPULATE,
      orderBy: { createdAt: 'desc' },
      limit: dto.limit,
      offset: (dto.page - 1) * dto.limit,
    });

    // Ringkasan untuk banner peringatan, dihitung dari semua produk (bukan cuma halaman ini).
    const [lowStockCount, outOfStockCount] = await Promise.all([
      this.em.count(Product, { ...mine, ...LOW_STOCK_FILTER }),
      this.em.count(Product, { ...mine, stock: 0 }),
    ]);

    return {
      ...(await this.toPage(items, total, dto.page, dto.limit)),
      summary: { lowStockCount, outOfStockCount },
    };
  }

  // Produk isVisible = true dari semua tengkulak.
  async findCatalog(caller: AuthenticatedUser, dto: CatalogQueryDto) {
    const where: FilterQuery<Product> = { isVisible: true };

    if (dto.masterKategoriId) {
      where.kategori = dto.masterKategoriId;
    }
    if (dto.search) {
      const pattern = `%${dto.search}%`;
      where.$or = [
        { name: { $like: pattern } },
        { description: { $like: pattern } },
        { kategori: { name: { $like: pattern } } },
      ];
    }
    if (dto.onlyMyKitchen) {
      const kitchen = await requireCallerKitchen(this.em, caller.userId);
      where.tengkulak = { kitchens: kitchen.id };
    }
    if (dto.inStock) {
      where.$and = [
        { stock: { $gt: 0 } },
        { $or: [{ catalogStock: null }, { catalogStock: { $gt: 0 } }] },
      ];
    }

    const [items, total] = await this.em.findAndCount(Product, where, {
      populate: PRODUCT_POPULATE,
      populateWhere: 'all',
      orderBy: { createdAt: 'desc' },
      limit: dto.limit,
      offset: (dto.page - 1) * dto.limit,
    });
    const tarif = await this.tarifDapur(caller);
    return this.toPage(items, total, dto.page, dto.limit, 'catalog', tarif);
  }

  // Katalog untuk pengunjung yang belum login (landing page). Isinya produk yang
  // tampil di katalog, tapi field-nya dibatasi lewat toPublicCatalogItem.
  async findPublicCatalog(dto: PublicCatalogQueryDto) {
    const where: FilterQuery<Product> = { isVisible: true };
    if (dto.inStock) {
      where.$and = [
        { stock: { $gt: 0 } },
        { $or: [{ catalogStock: null }, { catalogStock: { $gt: 0 } }] },
      ];
    }

    const [items, total] = await this.em.findAndCount(Product, where, {
      populate: PRODUCT_POPULATE,
      populateWhere: 'all',
      orderBy: { createdAt: 'desc' },
      limit: dto.limit,
      offset: (dto.page - 1) * dto.limit,
    });

    return {
      items: await Promise.all(
        items.map(async (product) => {
          const kategori = product.kategori.getEntity();
          const satuan = product.satuan.getEntity();
          return toPublicCatalogItem(
            {
              id: product.id,
              name: product.name,
              description: product.description,
              kategoriName: kategori.name,
              kategoriIcon: kategori.icon,
              satuanName: satuan.name,
              satuanSymbol: satuan.symbol,
              satuanType: satuan.type,
              gramPerUnit: product.gramPerUnit,
              price: product.price,
              stock: product.stock,
              catalogStock: product.catalogStock,
              tengkulakName: product.tengkulak.getEntity().name,
            },
            await this.photoUrls(product.photos.getItems()),
          );
        }),
      ),
      meta: {
        total,
        page: dto.page,
        limit: dto.limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / dto.limit),
      },
    };
  }

  // Detail untuk dapur; produk yang disembunyikan dianggap tidak ada.
  async findCatalogProduct(caller: AuthenticatedUser, productId: string) {
    const product = await this.em.findOne(
      Product,
      { id: productId, isVisible: true },
      { populate: PRODUCT_POPULATE },
    );
    if (!product) {
      throw new NotFoundException('Produk tidak ditemukan di katalog');
    }
    return this.serialize(product, 'catalog', await this.tarifDapur(caller));
  }

  // Tarif biaya layanan yang berlaku untuk dapur pemanggil, untuk harga katalog.
  private async tarifDapur(
    caller: AuthenticatedUser,
  ): Promise<TarifBiayaLayanan> {
    const kitchen = await requireCallerKitchen(this.em, caller.userId);
    return resolveBiayaLayanan(this.em, kitchen.id);
  }

  async create(caller: AuthenticatedUser, dto: CreateProductDto) {
    const tengkulak = await this.getCallerTengkulak(caller);

    const [kategori, satuan] = await Promise.all([
      this.em.findOne(MasterKategori, { id: dto.masterKategoriId }),
      this.em.findOne(MasterSatuan, { id: dto.masterSatuanId }),
    ]);
    if (!kategori) {
      throw new NotFoundException('Kategori tidak ditemukan');
    }
    if (!satuan) {
      throw new NotFoundException('Satuan tidak ditemukan');
    }

    const gramPerUnit = this.resolveGramPerUnit(satuan, dto.gramPerUnit);
    const photos = await this.findPhotos(caller, dto.photoFileIds);

    const product = this.em.create(Product, {
      name: dto.name,
      description: dto.description ?? null,
      kategori,
      satuan,
      gramPerUnit,
      price: dto.price,
      stock: dto.stock,
      lowStockThreshold: dto.lowStockThreshold ?? null,
      isVisible: dto.isVisible,
      tengkulak,
    });
    product.photos.set(photos);
    if (dto.stock > 0) {
      recordStockMovement(this.em, product, {
        type: StockMovementType.STOK_AWAL,
        quantity: dto.stock,
        note: 'Stok awal saat produk ditambahkan',
        createdById: caller.userId,
      });
    }
    await this.em.persist(product).flush();

    await this.em.populate(product, PRODUCT_POPULATE);
    return this.serialize(product);
  }

  async findOne(caller: AuthenticatedUser, productId: string) {
    const product = await this.findOwnedProduct(caller, productId);
    return this.serialize(product);
  }

  async update(
    caller: AuthenticatedUser,
    productId: string,
    dto: UpdateProductDto,
  ) {
    const product = await this.findOwnedProduct(caller, productId);

    if (dto.masterKategoriId !== undefined) {
      const kategori = await this.em.findOne(MasterKategori, {
        id: dto.masterKategoriId,
      });
      if (!kategori) {
        throw new NotFoundException('Kategori tidak ditemukan');
      }
      product.kategori = ref(kategori);
    }

    let satuan = product.satuan.getEntity();
    if (dto.masterSatuanId !== undefined && dto.masterSatuanId !== satuan.id) {
      const newSatuan = await this.em.findOne(MasterSatuan, {
        id: dto.masterSatuanId,
      });
      if (!newSatuan) {
        throw new NotFoundException('Satuan tidak ditemukan');
      }
      // Pesanan lama menampilkan satuan dari produk, jadi satuan dikunci begitu produk pernah dipesan.
      if ((await this.em.count(Order, { product: product.id })) > 0) {
        throw new BadRequestException(
          'Satuan tidak dapat diubah karena produk sudah pernah dipesan',
        );
      }
      satuan = newSatuan;
      product.satuan = ref(newSatuan);
      // Ganti satuan: konversi gram lama tidak berlaku lagi, harus diisi ulang.
      product.gramPerUnit = null;
    }
    product.gramPerUnit = this.resolveGramPerUnit(
      satuan,
      dto.gramPerUnit ?? product.gramPerUnit,
    );

    if (dto.name !== undefined) {
      product.name = dto.name;
    }
    if (dto.description !== undefined) {
      product.description = dto.description || null;
    }
    if (dto.price !== undefined) {
      product.price = dto.price;
    }
    // null = matikan peringatan stok menipis.
    if (dto.lowStockThreshold !== undefined) {
      product.lowStockThreshold = dto.lowStockThreshold ?? null;
    }
    if (dto.isVisible !== undefined) {
      product.isVisible = dto.isVisible;
    }
    if (dto.photoFileIds !== undefined) {
      product.photos.set(await this.findPhotos(caller, dto.photoFileIds));
    }

    await this.em.flush();
    await this.em.populate(product, PRODUCT_POPULATE, { refresh: true });
    return this.serialize(product);
  }

  async setVisibility(
    caller: AuthenticatedUser,
    productId: string,
    isVisible: boolean,
  ) {
    const product = await this.findOwnedProduct(caller, productId);
    product.isVisible = isVisible;
    await this.em.flush();
    return this.serialize(product);
  }

  async addStock(caller: AuthenticatedUser, productId: string, dto: AddStockDto) {
    await this.findOwnedProduct(caller, productId);

    // Dikunci supaya tidak bentrok dengan pengurangan stok dari pesanan yang dibuat bersamaan.
    await this.em.transactional(async (em) => {
      const locked = await em.findOneOrFail(
        Product,
        { id: productId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      locked.stock += dto.quantity;
      recordStockMovement(em, locked, {
        type: StockMovementType.PANEN,
        quantity: dto.quantity,
        note: dto.note?.trim() || null,
        createdById: caller.userId,
      });
    });

    const product = await this.em.findOneOrFail(
      Product,
      { id: productId },
      { populate: PRODUCT_POPULATE, refresh: true },
    );
    return this.serialize(product);
  }

  async setLowStockThreshold(
    caller: AuthenticatedUser,
    productId: string,
    lowStockThreshold: number | null,
  ) {
    const product = await this.findOwnedProduct(caller, productId);
    product.lowStockThreshold = lowStockThreshold;
    await this.em.flush();
    return this.serialize(product);
  }

  async setCatalogStock(
    caller: AuthenticatedUser,
    productId: string,
    catalogStock: number | null,
  ) {
    await this.findOwnedProduct(caller, productId);

    // Dikunci supaya cek terhadap stok tidak didahului pesanan yang masuk bersamaan.
    await this.em.transactional(async (em) => {
      const locked = await em.findOneOrFail(
        Product,
        { id: productId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (catalogStock !== null && catalogStock > locked.stock) {
        throw new BadRequestException(
          `Jumlah di katalog tidak boleh melebihi stok (${locked.stock})`,
        );
      }
      locked.catalogStock = catalogStock;
    });

    const product = await this.em.findOneOrFail(
      Product,
      { id: productId },
      { populate: PRODUCT_POPULATE, refresh: true },
    );
    return this.serialize(product);
  }

  // Riwayat perubahan stok satu produk, terbaru dulu.
  async findStockHistory(
    caller: AuthenticatedUser,
    productId: string,
    { page, limit }: PaginationDto,
  ) {
    await this.findOwnedProduct(caller, productId);

    const [movements, total] = await this.em.findAndCount(
      StockMovement,
      { product: productId },
      {
        populate: ['order', 'order.kitchen'],
        orderBy: { recordedAt: 'desc' },
        limit,
        offset: (page - 1) * limit,
      },
    );

    return {
      items: movements.map((m) => {
        const order = m.order?.getEntity();
        return {
          id: m.id,
          type: m.type,
          quantity: m.quantity,
          stockAfter: m.stockAfter,
          note: m.note,
          orderId: order?.id ?? null,
          orderNumber: order?.orderNumber ?? null,
          kitchenName: order?.kitchen.getEntity().name ?? null,
          createdAt: m.recordedAt,
        };
      }),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }


  private async getCallerTengkulak(caller: AuthenticatedUser) {
    const user = await this.em.findOneOrFail(User, { id: caller.userId });
    return getOrCreateTengkulakProfile(this.em, user);
  }

  private async findOwnedProduct(caller: AuthenticatedUser, productId: string) {
    const product = await this.em.findOne(
      Product,
      { id: productId },
      { populate: PRODUCT_POPULATE },
    );
    if (!product) {
      throw new NotFoundException('Produk tidak ditemukan');
    }
    if (product.tengkulak.getEntity().user?.id !== caller.userId) {
      throw new ForbiddenException('Produk ini bukan milik Anda');
    }
    return product;
  }

  private async findPhotos(caller: AuthenticatedUser, fileIds: string[]) {
    const ids = [...new Set(fileIds)];
    if (ids.length > MAX_PRODUCT_PHOTOS) {
      throw new BadRequestException('Maksimal 3 foto');
    }
    if (ids.length === 0) {
      return [];
    }

    const found = await this.em.find(Files, { id: { $in: ids } });
    if (found.length !== ids.length) {
      throw new NotFoundException('Foto tidak ditemukan, coba upload ulang');
    }
    // Ikuti urutan dari request, foto pertama jadi gambar utama.
    const files = ids.map((id) => found.find((file) => file.id === id)!);
    for (const file of files) {
      if (file.uploadedBy?.id !== caller.userId) {
        throw new ForbiddenException('Foto ini bukan hasil upload Anda');
      }
      if (
        !PHOTO_MIME_TYPES.includes(file.mimeType) ||
        Number(file.size) > MAX_PHOTO_BYTES
      ) {
        throw new BadRequestException('Foto harus JPG/PNG dan maksimal 2 MB');
      }
    }
    return files;
  }

  // Satuan baku tidak butuh konversi; satuan turunan wajib punya gram per satuan.
  private resolveGramPerUnit(
    satuan: MasterSatuan,
    gramPerUnit: number | null | undefined,
  ): number | null {
    if (satuan.type !== SatuanType.TURUNAN) {
      return null;
    }
    if (!gramPerUnit) {
      throw new BadRequestException(
        'Konversi gram per satuan wajib diisi untuk satuan turunan',
      );
    }
    return gramPerUnit;
  }

  private async toPage(
    items: Product[],
    total: number,
    page: number,
    limit: number,
    view: 'owner' | 'catalog' = 'owner',
    tarif?: TarifBiayaLayanan,
  ) {
    return {
      items: await Promise.all(
        items.map((p) => this.serialize(p, view, tarif)),
      ),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  // Butuh kategori, satuan, tengkulak, photos sudah di-populate.
  // Dapur (catalog) hanya melihat jumlah yang ditawarkan sebagai stok, bukan isi gudang tengkulak.
  private async serialize(
    product: Product,
    view: 'owner' | 'catalog' = 'owner',
    // Hanya diisi untuk view katalog (dapur): harga yang ditampilkan sudah termasuk
    // biaya layanan. View owner (tengkulak) selalu memakai harga jual aslinya.
    tarif?: TarifBiayaLayanan,
  ) {
    const inventory =
      view === 'owner'
        ? {
            stock: product.stock,
            catalogStock: product.catalogStock,
            availableStock: availableStock(product),
            lowStockThreshold: product.lowStockThreshold,
            isLowStock: isLowStock(product),
          }
        : { stock: availableStock(product) };
    const kategori = product.kategori.getEntity();
    const satuan = product.satuan.getEntity();
    const tengkulak = product.tengkulak.getEntity();

    return {
      id: product.id,
      name: product.name,
      description: product.description,
      masterKategoriId: kategori.id,
      masterKategoriName: kategori.name,
      masterKategoriIcon: kategori.icon,
      masterSatuanId: satuan.id,
      masterSatuanName: satuan.name,
      masterSatuanSymbol: satuan.symbol,
      masterSatuanType: satuan.type,
      gramPerUnit: product.gramPerUnit,
      // Katalog dapur menampilkan harga yang sudah termasuk biaya layanan. basePrice
      // adalah harga jual tengkulak, dipakai frontend untuk menghitung total pesanan —
      // biaya layanan dihitung sekali dari total, bukan dari harga satuan yang sudah
      // dibulatkan, supaya angkanya persis sama dengan tagihan.
      price:
        view === 'catalog' && tarif
          ? hargaKatalogDenganBiaya(product.price, tarif)
          : product.price,
      ...(view === 'catalog' && tarif
        ? {
            basePrice: product.price,
            // Dipakai frontend untuk menghitung total: total = quantity * basePrice,
            // lalu biaya dihitung sekali dari total itu. Jangan kalikan `price`.
            tarifBiayaLayanan: tarif.feeType
              ? {
                  type: tarif.feeType,
                  value: Number(tarif.feeValue),
                  minimum: Number(tarif.feeMinimum ?? 0),
                }
              : null,
          }
        : {}),
      ...inventory,
      isVisible: product.isVisible,
      photos: await this.photoUrls(product.photos.getItems()),
      tengkulakId: tengkulak.id,
      tengkulakName: tengkulak.name,
      tengkulakAddress: tengkulak.address ?? '',
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  private async photoUrls(files: Files[]) {
    const photos: { id: string; url: string }[] = [];
    for (const file of files) {
      try {
        const url = await this.storageService.getSignedUrl(file.objectKey, {
          disposition: 'inline',
          expiresIn: PHOTO_URL_EXPIRES_IN,
        });
        photos.push({ id: file.id, url });
      } catch (error) {
        // Storage belum dikonfigurasi: produk tetap tampil, fotonya saja yang dilewati.
        this.logger.warn(`Gagal membuat URL foto ${file.id}: ${error}`);
      }
    }
    return photos;
  }
}
