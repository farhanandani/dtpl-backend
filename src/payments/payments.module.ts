import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { NotificationsModule } from '@App/notifications/notifications.module';
import { OrderInvoice } from './entities/order-invoice.entity';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { SetoranTengkulak } from './entities/setoran-tengkulak.entity';
import { PaymentsService } from './payments.service';
import { SetoranService } from './setoran.service';
import { SumopodClient } from './sumopod.client';
import {
  PaymentsController,
  PaymentsWebhookController,
  SetoranController,
} from './payments.controller';

@Module({
  imports: [
    MikroOrmModule.forFeature([
      OrderInvoice,
      PaymentWebhookEvent,
      SetoranTengkulak,
    ]),
    NotificationsModule,
  ],
  controllers: [
    PaymentsWebhookController,
    PaymentsController,
    SetoranController,
  ],
  providers: [PaymentsService, SetoranService, SumopodClient],
  exports: [PaymentsService],
})
export class PaymentsModule {}
