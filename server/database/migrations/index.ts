import { DatabaseSchema, SchemaMigration } from '../../types';
import * as migration001 from './001_update_user_model';

export interface MigrationModule {
  migrationId: string;
  migrationName: string;
  up: (data: DatabaseSchema) => { success: boolean; details?: string };
  down?: (data: DatabaseSchema) => { success: boolean; details?: string };
}

export const registeredMigrations: MigrationModule[] = [
  migration001,
];

/**
 * Runs all pending migrations on the provided database schema in sequential order.
 * Idempotent: previously applied migrations (tracked in data.migrations) are skipped.
 */
export function runPendingMigrations(data: DatabaseSchema): {
  appliedMigrations: string[];
  totalApplied: number;
} {
  if (!Array.isArray(data.migrations)) {
    data.migrations = [];
  }

  const appliedMigrations: string[] = [];

  for (const migration of registeredMigrations) {
    const isApplied = data.migrations.some((m) => m.id === migration.migrationId);
    if (!isApplied) {
      console.log(`[Database Migration] Running migration: ${migration.migrationId} - ${migration.migrationName}...`);
      const result = migration.up(data);
      if (result.success) {
        const record: SchemaMigration = {
          id: migration.migrationId,
          name: migration.migrationName,
          appliedAt: new Date().toISOString(),
        };
        data.migrations.push(record);
        appliedMigrations.push(migration.migrationId);
        console.log(`[Database Migration] Successfully applied ${migration.migrationId}. ${result.details || ''}`);
      } else {
        console.error(`[Database Migration] Failed applying ${migration.migrationId}:`, result.details);
      }
    }
  }

  return {
    appliedMigrations,
    totalApplied: appliedMigrations.length,
  };
}
