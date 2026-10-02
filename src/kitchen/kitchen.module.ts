import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { KitchenService } from './kitchen.service';
import { KitchenController } from './kitchen.controller';
import { Kitchen } from './entities/kitchen.entity';
import { User } from '@App/users/entities/user.entity';

@Module({
  imports: [MikroOrmModule.forFeature([Kitchen, User])],
  controllers: [KitchenController],
  providers: [KitchenService],
})
export class KitchenModule {}
