import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Kitchen } from './entities/kitchen.entity';
import { KitchenService } from './kitchen.service';
import { KitchenController } from './kitchen.controller';
import { UsersModule } from '@App/users/users.module';
import { EmailModule } from '@App/email/email.module';

@Module({
  imports: [MikroOrmModule.forFeature([Kitchen]), UsersModule, EmailModule],
  controllers: [KitchenController],
  providers: [KitchenService],
})
export class KitchenModule {}
