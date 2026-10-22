import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Tengkulak } from './entities/tengkulak.entity';
import { TengkulakService } from './tengkulak.service';
import { TengkulakController } from './tengkulak.controller';
import { UsersModule } from '@App/users/users.module';
import { EmailModule } from '@App/email/email.module';

@Module({
  imports: [MikroOrmModule.forFeature([Tengkulak]), UsersModule, EmailModule],
  controllers: [TengkulakController],
  providers: [TengkulakService],
})
export class TengkulakModule {}
