import { Global, Module } from '@nestjs/common';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export const DB = Symbol('DB');
export type Db = NodePgDatabase<typeof schema>;

@Global()
@Module({
  providers: [{
    provide: DB,
    useFactory: (): Db => drizzle(new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      // Mantiene abiertas las conexiones: reconectar en cada acción es lento (sobre todo con Docker en Mac)
      idleTimeoutMillis: 0,
      keepAlive: true,
    }), { schema }),
  }],
  exports: [DB],
})
export class DbModule {}
