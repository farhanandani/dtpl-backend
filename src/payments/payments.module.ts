import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { NotificationsModule } from '@App/notifications/notifications.module';
import { KitchenCreditEntry } from './entities/kitchen-credit-entry.entity';
import { OrderInvoice } from './entities/order-invoice.entity';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { SetoranTengkulak } from './entities/setoran-tengkulak.entity';
import { PaymentsService } from './payments.service';
import { SetoranService } from './setoran.service';
import { KreditService } from './kredit.service';
import { SumopodClient } from './sumopod.client';
import {
  KreditController,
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
      KitchenCreditEntry,
    ]),
    NotificationsModule,
  ],
  controllers: [
    PaymentsWebhookController,
    PaymentsController,
    SetoranController,
    KreditController,
  ],
  providers: [PaymentsService, SetoranService, KreditService, SumopodClient],
  exports: [PaymentsService],
})
export class PaymentsModule {}
