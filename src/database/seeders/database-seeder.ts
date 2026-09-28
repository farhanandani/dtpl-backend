import { Seeder } from '@mikro-orm/seeder';
import { EntityManager } from '@mikro-orm/core';
import * as bcrypt from 'bcrypt';
import { User } from '@App/users/entities/user.entity';
import { Role } from '@App/roles/entities/role.entity';
import { UserRole } from '@App/enum/role.enum';

const SALT_ROUNDS = 10;

export const DEMO_USER = {
  email: 'admin@mail.com',
  password: 'DtplBangetzz',
  name: 'Admin',
  role: UserRole.ADMIN,
};

export class DatabaseSeeder extends Seeder {
  async run(em: EntityManager): Promise<void> {
    const roles: Record<UserRole, Role> = {} as Record<UserRole, Role>;
    for (const name of Object.values(UserRole)) {
      let role = await em.findOne(Role, { name });
      if (!role) {
        role = em.create(Role, { name });
        em.persist(role);
      }
      roles[name] = role;
    }
    await em.flush();

    const existing = await em.findOne(User, { email: DEMO_USER.email });
    if (existing) {
      return;
    }

    const user = em.create(User, {
      email: DEMO_USER.email,
      password: await bcrypt.hash(DEMO_USER.password, SALT_ROUNDS),
      name: DEMO_USER.name,
      roles: [roles[DEMO_USER.role]],
    });

    em.persist(user);
    await em.flush();
  }
}
