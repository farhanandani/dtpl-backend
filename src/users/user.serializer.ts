import { KitchenRef } from '@App/common/utils/kitchen-scope.util';
import { UserRole } from '@App/enum/role.enum';
import { User } from './entities/user.entity';

// Kalau user punya lebih dari satu role, role ini yang menentukan aturan penugasan dapur.
const ROLE_PRIORITY = [
  UserRole.ADMIN,
  UserRole.KEPALA_DAPUR,
  UserRole.AKUNTAN_DAPUR,
  UserRole.TENGKULAK,
];

export function roleNamesOf(user: User): UserRole[] {
  return user.roles.getItems().map((role) => role.name);
}

export function primaryRoleOf(user: User): UserRole | null {
  const names = roleNamesOf(user);
  return ROLE_PRIORITY.find((role) => names.includes(role)) ?? null;
}

// Butuh `roles` sudah di-populate.
export function serializeUser(user: User, kitchens: KitchenRef[]) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    roles: user.roles.getItems().map((role) => ({
      id: role.id,
      name: role.name,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    })),
    kitchens,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
