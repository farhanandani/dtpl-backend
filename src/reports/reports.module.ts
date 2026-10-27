import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Order } from '@App/orders/entities/order.entity';
import { ReportsService } from './reports.service';
import { ReportsController } from './reports.controller';

@Module({
  imports: [MikroOrmModule.forFeature([Order])],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
