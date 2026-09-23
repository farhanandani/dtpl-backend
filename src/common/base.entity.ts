import { defineEntity } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';

export const BaseEntity = defineEntity({
  name: 'BaseEntity',
  abstract: true,
  properties: (p) => ({
    id: p
      .uuid()
      .primary()
      .onCreate(() => uuidv4()),
    createdAt: p.datetime().onCreate(() => new Date()),
    updatedAt: p
      .datetime()
      .onCreate(() => new Date())
      .onUpdate(() => new Date()),
  }),
});
