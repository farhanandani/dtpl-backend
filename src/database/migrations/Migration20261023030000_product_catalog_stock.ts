import { Migration } from '@mikro-orm/migrations';

// Jumlah produk yang ditawarkan di katalog (SCM#11). null = seluruh stok ditawarkan.
export class Migration20261023030000_product_catalog_stock extends Migration {

  override name = 'Migration20261023030000_product_catalog_stock';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`product\` add \`catalog_stock\` int null;`);
    this.addSql(`alter table \`product\` add constraint \`product_catalog_stock_within_stock\` check (catalog_stock is null or (catalog_stock >= 0 and catalog_stock <= stock));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`product\` drop constraint \`product_catalog_stock_within_stock\`;`);
    this.addSql(`alter table \`product\` drop column \`catalog_stock\`;`);
  }

}
