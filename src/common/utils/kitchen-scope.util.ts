import { EntityManager } from '@mikro-orm/core';
import { ForbiddenException } from '@nestjs/common';
import { Kitchen } from '@App/kitchen/entities/kitchen.entity';
import { Tengkulak } from '@App/tengkulak/entities/tengkulak.entity';

export interface KitchenRef {
  id: string;
  name: string;
}

// Dapur tempat user ditugaskan, dari tiga sumber:
// Kepala Dapur (kitchen.kepala_dapur_id), Akuntan Dapur (kitchen_akuntan), Tengkulak (tengkulak_kitchens via profil).
export async function findKitchensForUsers(
  em: EntityManager,
  userIds: string[],
): Promise<Map<string, KitchenRef[]>> {
  const result = new Map<string, KitchenRef[]>(userIds.map((id) => [id, []]));
  if (userIds.length === 0) {
    return result;
  }

  const add = (userId: string, kitchen: { id: string; name: string }) => {
    const list = result.get(userId);
    if (list && !list.some((k) => k.id === kitchen.id)) {
      list.push({ id: kitchen.id, name: kitchen.name });
    }
  };

  const [kepalaKitchens, akuntanKitchens, tengkulakProfiles] =
    await Promise.all([
      em.find(Kitchen, { kepalaDapur: { $in: userIds } }),
      em.find(
        Kitchen,
        { akuntanDapur: { $in: userIds } },
        { populate: ['akuntanDapur'] },
      ),
      em.find(
        Tengkulak,
        { user: { $in: userIds } },
        { populate: ['kitchens'] },
      ),
    ]);

  for (const kitchen of kepalaKitchens) {
    add(kitchen.kepalaDapur.id, kitchen);
  }
  for (const kitchen of akuntanKitchens) {
    for (const akuntan of kitchen.akuntanDapur) {
      add(akuntan.id, kitchen);
    }
  }
  for (const profile of tengkulakProfiles) {
    if (!profile.user) continue;
    for (const kitchen of profile.kitchens) {
      add(profile.user.id, kitchen);
    }
  }

  return result;
}

export async function findKitchensForUser(
  em: EntityManager,
  userId: string,
): Promise<KitchenRef[]> {
  const map = await findKitchensForUsers(em, [userId]);
  return map.get(userId) ?? [];
}

// Dapur milik Kepala/Akuntan Dapur yang login (maks. 1). Error kalau belum ditugaskan.
export async function requireCallerKitchen(
  em: EntityManager,
  userId: string,
): Promise<Kitchen> {
  const kitchen =
    (await em.findOne(Kitchen, { kepalaDapur: userId })) ??
    (await em.findOne(Kitchen, { akuntanDapur: userId }));
  if (!kitchen) {
    throw new ForbiddenException(
      'Akun Anda belum ditugaskan ke dapur mana pun',
    );
  }
  return kitchen;
}
