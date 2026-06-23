import 'dotenv/config';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { CreateSendEventTables1760000000000 } from '../../migrations/1760000000000-create-send-event-tables';
import { CreateNetworkTables1760000000001 } from '../../migrations/1760000000001-create-network-tables';

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  username: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  entities: ['dist/**/*.entity.js'],
  migrations: [
    CreateSendEventTables1760000000000,
    CreateNetworkTables1760000000001,
  ],
  migrationsTableName: 'typeorm_migrations',
});
