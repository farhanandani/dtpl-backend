import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { NotificationsModule } from '@App/notifications/notifications.module';
import { OrderInvoice } from './entities/order-invoice.entity';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { PaymentsService } from './payments.service';
import { SumopodClient } from './sumopod.client';
import {
  PaymentsController,
  PaymentsWebhookController,
} from './payments.controller';

@Module({
  imports: [
    MikroOrmModule.forFeature([OrderInvoice, PaymentWebhookEvent]),
    NotificationsModule,
  ],
  controllers: [PaymentsWebhookController, PaymentsController],
  providers: [PaymentsService, SumopodClient],
  exports: [PaymentsService],
})
export class PaymentsModule {}
