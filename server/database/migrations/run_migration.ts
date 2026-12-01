import fs from 'fs';
import path from 'path';
import { DatabaseSchema } from '../../types';
import { runPendingMigrations } from './index';

async function main() {
  const dbPath = path.join(process.cwd(), 'data', 'canteen_database.json');
  console.log(`[Migration CLI] Checking database at: ${dbPath}`);

  if (!fs.existsSync(dbPath)) {
    console.log('[Migration CLI] Database file not found yet. It will be migrated upon server initialization.');
    return;
  }

  const raw = fs.readFileSync(dbPath, 'utf-8');
  let data: DatabaseSchema;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error('[Migration CLI] Failed to parse database JSON:', err);
    process.exit(1);
  }

  const { appliedMigrations, totalApplied } = runPendingMigrations(data);

  if (totalApplied > 0) {
    fs.writeFileSync(dbPath, JSON.stringify(data, null, 2), 'utf-8');
    console.log(`[Migration CLI] Applied ${totalApplied} migration(s): ${appliedMigrations.join(', ')}`);
  } else {
    console.log('[Migration CLI] Database is already up to date. No pending migrations.');
  }
}

main().catch((err) => {
  console.error('[Migration CLI Error]', err);
  process.exit(1);
});
