import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Order } from './entities/order.entity';
import { OrderStatusLog } from './entities/order-status-log.entity';
import { OrdersService } from './orders.service';
import { OrdersController } from './orders.controller';

@Module({
  imports: [MikroOrmModule.forFeature([Order, OrderStatusLog])],
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
