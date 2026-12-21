import { closeDbPool, getDbPool, verifyDevDatabasePreflight } from './pool.js';

async function main() {
  const pool = getDbPool();
  try {
    await verifyDevDatabasePreflight(pool, 'migrations');

    const columns = await pool.query(`
      SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position
    `);

    const constraints = await pool.query(`
      SELECT tc.table_name, tc.constraint_name, tc.constraint_type, pg_get_constraintdef(c.oid) AS def
      FROM information_schema.table_constraints tc
      JOIN pg_constraint c ON c.conname = tc.constraint_name
      JOIN pg_namespace n ON n.oid = c.connamespace AND n.nspname = tc.table_schema
      WHERE tc.table_schema = 'public'
      ORDER BY tc.table_name, tc.constraint_type, tc.constraint_name
    `);

    const indexes = await pool.query(`
      SELECT tablename, indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
      ORDER BY tablename, indexname
    `);

    const policies = await pool.query(`
      SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
      FROM pg_policies
      WHERE schemaname = 'public'
      ORDER BY tablename, policyname
    `);

    const counts = await pool.query(`
      SELECT 'rooms' AS tbl, COUNT(*)::int AS cnt FROM rooms
      UNION ALL SELECT 'users', COUNT(*)::int FROM users
      UNION ALL SELECT 'user_schedules', COUNT(*)::int FROM user_schedules
      UNION ALL SELECT 'tickets', COUNT(*)::int FROM tickets
      UNION ALL SELECT 'active_sessions', COUNT(*)::int FROM active_sessions
      UNION ALL SELECT 'extra_items', COUNT(*)::int FROM extra_items
      UNION ALL SELECT 'room_logs', COUNT(*)::int FROM room_logs
    `);

    const passwordStatus = await pool.query(`
      SELECT
        COUNT(*)::int AS total_users,
        COUNT(*) FILTER (WHERE password LIKE '$argon2id$%')::int AS hashed_users
      FROM users
    `);

    const ticketSum = await pool.query(`
      SELECT COALESCE(SUM(total_cost), 0)::text AS total_sum FROM tickets
    `);

    console.log('=== COUNTS ===');
    console.table(counts.rows);
    console.log('=== TICKET SUM ===', ticketSum.rows[0]?.total_sum);
    console.log('=== PASSWORD HASH STATUS ===', passwordStatus.rows[0]);
    console.log('=== COLUMNS ===');
    for (const r of columns.rows) {
      console.log(`${r.table_name}.${r.column_name}: ${r.data_type} (${r.udt_name}) nullable=${r.is_nullable} default=${r.column_default}`);
    }
    console.log('=== CONSTRAINTS ===');
    for (const r of constraints.rows) {
      console.log(`${r.table_name} | ${r.constraint_type} | ${r.constraint_name} | ${r.def}`);
    }
    console.log('=== INDEXES ===');
    for (const r of indexes.rows) {
      console.log(`${r.tablename} | ${r.indexname} | ${r.indexdef}`);
    }
    console.log('=== RLS POLICIES ===');
    for (const r of policies.rows) {
      console.log(`${r.tablename} | ${r.policyname} | roles=${r.roles} | cmd=${r.cmd}`);
    }
  } finally {
    await closeDbPool();
  }
}

main().catch((err) => {
  console.error('Inspect failed:', err.message);
  process.exit(1);
});
