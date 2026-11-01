import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { ThrottlerModule } from '@nestjs/throttler';
import configuration from './config/configuration';
import { envValidationSchema } from './config/env.validation';
import { UsersModule } from './users/users.module';
import { AuthModule } from '@App/auth/auth.module';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware';
import mikroOrmConfig from './database/mikro-orm.config';
import { StorageModule } from './storage/storage.module';
import { FilesModule } from './files/files.module';
import { EmailModule } from './email/email.module';
import { KitchenModule } from './kitchen/kitchen.module';
import { MasterSatuanModule } from './master-satuan/master-satuan.module';
import { MasterKategoriModule } from './master-kategori/master-kategori.module';
import { MasterSubKategoriModule } from './master-sub-kategori/master-sub-kategori.module';
import { TengkulakModule } from './tengkulak/tengkulak.module';
import { ProductsModule } from './products/products.module';
import { OrdersModule } from './orders/orders.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { PermintaanModule } from './permintaan/permintaan.module';
import { DisputesModule } from './disputes/disputes.module';
import { BiayaLayananModule } from './biaya-layanan/biaya-layanan.module';
import { PaymentsModule } from './payments/payments.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: false },
    }),
    MikroOrmModule.forRoot(mikroOrmConfig),
    // Tidak didaftarkan sebagai APP_GUARD — supaya tidak otomatis
    // berlaku ke semua route. Dipakai manual via @UseGuards(ThrottlerGuard)
    // hanya di route yang butuh (misal POST /auth/forgot-password).
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 5 }],
    }),
    AuthModule,
    UsersModule,
    StorageModule,
    FilesModule,
    EmailModule,
    KitchenModule,
    MasterSatuanModule,
    MasterKategoriModule,
    MasterSubKategoriModule,
    TengkulakModule,
    ProductsModule,
    OrdersModule,
    NotificationsModule,
    ReportsModule,
    DashboardModule,
    PermintaanModule,
    DisputesModule,
    BiayaLayananModule,
    PaymentsModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestLoggerMiddleware).forRoutes('*');
  }
}
