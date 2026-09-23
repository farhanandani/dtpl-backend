import { Seeder } from '@mikro-orm/seeder';
import { EntityManager } from '@mikro-orm/core';
import * as bcrypt from 'bcrypt';
import { User } from '@App/users/entities/user.entity';
import { UserRole } from '@App/enum/role.enum';

const SALT_ROUNDS = 10;

export const DEMO_USER = {
  email: 'demo@example.com',
  password: 'password123',
  name: 'Demo User',
  role: UserRole.ADMIN,
};

export class DatabaseSeeder extends Seeder {
  async run(em: EntityManager): Promise<void> {
    const existing = await em.findOne(User, { email: DEMO_USER.email });
    if (existing) {
      return;
    }

    const user = em.create(User, {
      email: DEMO_USER.email,
      password: await bcrypt.hash(DEMO_USER.password, SALT_ROUNDS),
      name: DEMO_USER.name,
      role: DEMO_USER.role,
    });

    em.persist(user);
    await em.flush();
  }
}
