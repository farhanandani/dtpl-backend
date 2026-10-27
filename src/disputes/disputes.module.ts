import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { OrderDispute } from './entities/order-dispute.entity';
import { OrderDisputeEntry } from './entities/order-dispute-entry.entity';
import { DisputesService } from './disputes.service';
import { DisputesController } from './disputes.controller';
import { NotificationsModule } from '@App/notifications/notifications.module';

@Module({
  imports: [
    MikroOrmModule.forFeature([OrderDispute, OrderDisputeEntry]),
    NotificationsModule,
  ],
  controllers: [DisputesController],
  providers: [DisputesService],
})
export class DisputesModule {}
