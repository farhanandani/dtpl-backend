import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { User } from './entities/user.entity';
import { Role } from '@App/roles/entities/role.entity';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { EmailModule } from '@App/email/email.module';

@Module({
<<<<<<< HEAD
  imports: [MikroOrmModule.forFeature([User, Role]), EmailModule],
=======
  imports: [MikroOrmModule.forFeature([User, Role, Kitchen]), EmailModule],
>>>>>>> 640bd8efa9dfece1abc36096055c863e401baf7d
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
