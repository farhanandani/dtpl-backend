import 'dotenv/config';
import { defineConfig } from '@mikro-orm/mysql';
import { Migrator } from '@mikro-orm/migrations';
import { SeedManager } from '@mikro-orm/seeder';

export default defineConfig({
  dbName: process.env.DB_NAME,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  entities: ['./dist/**/*.entity.js', '!./dist/common/**'],
  entitiesTs: ['./src/**/*.entity.ts', '!./src/common/**'],
  extensions: [Migrator, SeedManager],
  migrations: {
    path: './dist/database/migrations',
    pathTs: './src/database/migrations',
  },
  seeder: {
    path: './dist/database/seeders',
    pathTs: './src/database/seeders',
    defaultSeeder: 'DatabaseSeeder',
  },
  debug: process.env.NODE_ENV === 'development',
  pool: {
    min: 0,
    max: 5,
  },
});
