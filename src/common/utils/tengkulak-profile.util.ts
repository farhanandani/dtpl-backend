import { EntityManager } from '@mikro-orm/core';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';
import { User } from '@App/users/entities/user.entity';

// User role tengkulak selalu punya profil Tengkulak. Akun lama yang dibuat sebelum profil ada
// dibuatkan profilnya di sini saat pertama kali dibutuhkan. Tidak flush, pemanggil yang flush.
export async function getOrCreateTengkulakProfile(
  em: EntityManager,
  user: User,
): Promise<Tengkulak> {
  const existing = await em.findOne(
    Tengkulak,
    { user: user.id },
    { populate: ['kitchens'] },
  );
  if (existing) {
    return existing;
  }

  const profile = em.create(Tengkulak, {
    name: user.name,
    email: user.email,
    user,
  });
  em.persist(profile);
  return profile;
}
