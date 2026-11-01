import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Permintaan } from './entities/permintaan.entity';
import { OrderInvoice } from '@App/payments/entities/order-invoice.entity';
import { Penawaran } from './entities/penawaran.entity';
import { PermintaanService } from './permintaan.service';
import { PenawaranService } from './penawaran.service';
import { PermintaanController } from './permintaan.controller';
import { PenawaranController } from './penawaran.controller';
import { NotificationsModule } from '@App/notifications/notifications.module';

// Open tender: permintaan kebutuhan dapur (SCM#37) dan penawaran tengkulak (SCM#38).
@Module({
  imports: [
    MikroOrmModule.forFeature([Permintaan, Penawaran, OrderInvoice]),
    NotificationsModule,
  ],
  controllers: [PermintaanController, PenawaranController],
  providers: [PermintaanService, PenawaranService],
})
export class PermintaanModule {}
