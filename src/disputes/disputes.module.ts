import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { OrderDispute } from './entities/order-dispute.entity';
import { OrderInvoice } from '@App/payments/entities/order-invoice.entity';
import { OrderDisputeEntry } from './entities/order-dispute-entry.entity';
import { DisputesService } from './disputes.service';
import { DisputesController } from './disputes.controller';
import { NotificationsModule } from '@App/notifications/notifications.module';

@Module({
  imports: [
    MikroOrmModule.forFeature([OrderDispute, OrderDisputeEntry, OrderInvoice]),
    NotificationsModule,
  ],
  controllers: [DisputesController],
  providers: [DisputesService],
})
export class DisputesModule {}
