import "dotenv/config";
import cors from "cors";
import express from "express";
import { requireAdmin } from "./auth.js";
import { initializeDatabase, pool } from "./db.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const studentFields = ["firstName", "lastName", "age", "gender", "email", "phone", "username", "image"];

app.use(cors({ origin: process.env.FRONTEND_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "32kb" }));

function validateStudent(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { student: {}, errors: ["Request body must be a student object."] };
  }
  const student = {};
  for (const field of studentFields) {
    const value = body[field];
    student[field] = typeof value === "string" ? value.trim() : value;
  }
  const errors = [];
  for (const field of ["firstName", "lastName", "gender", "email", "username"]) {
    if (typeof student[field] !== "string" || !student[field]) errors.push(`${field} is required.`);
  }
  if (!Number.isInteger(Number(student.age)) || Number(student.age) < 1 || Number(student.age) > 120) {
    errors.push("age must be a whole number between 1 and 120.");
  }
  if (typeof student.email === "string" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email)) {
    errors.push("Enter a valid email address.");
  }
  for (const field of ["phone", "image"]) {
    if (student[field] == null) student[field] = "";
    if (typeof student[field] !== "string") errors.push(`${field} must be text.`);
  }
  student.age = Number(student.age);
  return { student, errors };
}

function toApiStudent(row) {
  return {
    id: row.id,
    externalId: row.external_id,
    firstName: row.first_name,
    lastName: row.last_name,
    age: row.age,
    gender: row.gender,
    email: row.email,
    phone: row.phone,
    username: row.username,
    image: row.image,
    createdAt: row.created_at,
  };
}

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

async function createStudent(req, res, next) {
  const { student, errors } = validateStudent(req.body);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });
  try {
    const { rows } = await pool.query(
      `INSERT INTO students (first_name, last_name, age, gender, email, phone, username, image)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        student.firstName,
        student.lastName,
        student.age,
        student.gender,
        student.email,
        student.phone,
        student.username,
        student.image,
      ],
    );
    res.status(201).json(toApiStudent(rows[0]));
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "Email or username is already registered." });
    next(error);
  }
}

app.post("/api/students", createStudent);
app.post("/api/admin/students", requireAdmin, createStudent);

app.get("/api/admin/students", requireAdmin, async (_req, res, next) => {
  try {
    const { rows } = await pool.query("SELECT * FROM students ORDER BY last_name, first_name");
    res.json(rows.map(toApiStudent));
  } catch (error) {
    next(error);
  }
});

app.put("/api/admin/students/:id", requireAdmin, async (req, res, next) => {
  const { student, errors } = validateStudent(req.body);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });
  try {
    const { rows } = await pool.query(
      `UPDATE students SET first_name=$1, last_name=$2, age=$3, gender=$4, email=$5,
       phone=$6, username=$7, image=$8 WHERE id=$9 RETURNING *`,
      [
        student.firstName,
        student.lastName,
        student.age,
        student.gender,
        student.email,
        student.phone,
        student.username,
        student.image,
        req.params.id,
      ],
    );
    if (!rows.length) return res.status(404).json({ error: "Student not found." });
    res.json(toApiStudent(rows[0]));
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "Email or username is already registered." });
    next(error);
  }
});

app.delete("/api/admin/students/:id", requireAdmin, async (req, res, next) => {
  try {
    const { rowCount } = await pool.query("DELETE FROM students WHERE id=$1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: "Student not found." });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

await initializeDatabase();
const server = app.listen(port, () => console.log(`Student API listening on port ${port}`));

async function shutdown() {
  server.close();
  await pool.end();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
