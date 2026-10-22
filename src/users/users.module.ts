import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { User } from './entities/user.entity';
import { Role } from '@App/roles/entities/role.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { EmailModule } from '@App/email/email.module';

@Module({
  imports: [MikroOrmModule.forFeature([User, Role, Kitchen]), EmailModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
