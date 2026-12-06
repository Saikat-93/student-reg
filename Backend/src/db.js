import pg from "pg";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false,
});

export async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS students (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      external_id INTEGER UNIQUE,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      age INTEGER NOT NULL CHECK (age BETWEEN 1 AND 120),
      gender TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      username TEXT NOT NULL UNIQUE,
      image TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const { rows } = await pool.query("SELECT COUNT(*)::int AS count FROM students");
  if (rows[0].count > 0) return;

  const response = await fetch("https://dummyjson.com/users?limit=30");
  if (!response.ok) {
    throw new Error(`Could not load seed users: DummyJSON returned HTTP ${response.status}`);
  }
  const { users } = await response.json();
  if (!Array.isArray(users) || users.length !== 30) {
    throw new Error(`Expected 30 seed users from DummyJSON, received ${users?.length ?? 0}`);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const user of users) {
      await client.query(
        `INSERT INTO students
          (external_id, first_name, last_name, age, gender, email, phone, username, image)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (external_id) DO NOTHING`,
        [
          user.id,
          user.firstName,
          user.lastName,
          user.age,
          user.gender,
          user.email,
          user.phone ?? "",
          user.username,
          user.image ?? "",
        ],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
