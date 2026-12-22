/**
 * Veritas Architecture 3.0 — SQLite → PostgreSQL Migration Dry-Run Inspector.
 *
 * Defaults to DRY RUN: reads table row counts via Python sqlite3 without modifying
 * any data and reports readiness for `migrations/postgres/001_domain_schemas.sql`.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const dbPath = process.env.VERITAS_DB_PATH || path.resolve('backend/data/veritas_nft.db');

const TABLE_TO_SCHEMA = {
  portal_settings: 'core_business',
  users: 'core_business',
  user_credentials: 'core_business',
  auth_sessions: 'core_business',
  test_tracks: 'core_business',
  questions: 'core_business',
  requests: 'core_business',
  transactional_outbox: 'core_business',
  mcp_settings: 'integration',
  mcp_connections: 'integration',
  source_documents: 'integration',
  applications: 'intelligence',
  document_chunks: 'intelligence',
  knowledge_facts: 'intelligence',
  audit_events: 'intelligence',
  litellm_settings: 'ai_processing',
  sync_jobs: 'ai_processing',
  ai_executions: 'ai_processing',
};

const pyScript = `
import json, sqlite3, sys, os
db_path = sys.argv[1]
if not os.path.exists(db_path):
    print(json.dumps({"ok": False, "error": f"SQLite DB not found: {db_path}"}))
    sys.exit(0)
conn = sqlite3.connect(db_path)
tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").fetchall()]
counts = {}
for t in tables:
    try:
        counts[t] = conn.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0]
    except Exception as e:
        counts[t] = f"error:{e}"
print(json.dumps({"ok": True, "counts": counts}))
`;

const res = spawnSync('python3', ['-c', pyScript, dbPath], { encoding: 'utf8' });
if (res.status !== 0) {
  console.error('Migration dry-run failed:', res.stderr || res.error);
  process.exit(1);
}
const data = JSON.parse(res.stdout || '{}');
if (!data.ok) {
  console.error(data.error || 'Unable to inspect SQLite database.');
  process.exit(1);
}

console.log('Veritas SQLite -> PostgreSQL Migration Dry-Run Report');
console.log(`Source DB: ${dbPath}`);
console.log('Mode: DRY RUN (read-only; no writes executed)\n');

const grouped = {};
for (const [table, count] of Object.entries(data.counts)) {
  const schema = TABLE_TO_SCHEMA[table] || 'unmapped_retain_or_archive';
  if (!grouped[schema]) grouped[schema] = [];
  grouped[schema].push({ table, count });
}

for (const [schema, items] of Object.entries(grouped)) {
  console.log(`[${schema}]`);
  for (const item of items) {
    console.log(`  - ${item.table}: ${item.count} row(s)`);
  }
}

console.log('\nNote: Cutover execution requires a live PostgreSQL+pgvector instance (VERITAS_DATABASE_URL).');
