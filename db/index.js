const fs = require("fs");
const path = require("path");
const { Pool, types } = require("pg");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const DATE_TYPE_ID = 1082;
// Keep DATE columns as "YYYY-MM-DD"; pg's default local-midnight Date shifts a day when serialized to UTC.
types.setTypeParser(DATE_TYPE_ID, (value) => value);

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not configured");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

async function initializeDatabase() {
  const schemaPath = path.join(__dirname, "schema.sql");
  const schema = fs.readFileSync(schemaPath, "utf8");
  await pool.query(schema);
}

async function createUser({ email, displayName, passwordHash }) {
  const result = await pool.query(
    `
      INSERT INTO users (email, display_name, password_hash)
      VALUES ($1, $2, $3)
      RETURNING id, email, display_name, created_at, updated_at
    `,
    [email.trim().toLowerCase(), displayName.trim(), passwordHash]
  );

  return result.rows[0];
}

async function findUserByEmail(email) {
  const result = await pool.query(
    `
      SELECT id, email, display_name, password_hash, created_at, updated_at
      FROM users
      WHERE email = $1
    `,
    [email.trim().toLowerCase()]
  );

  return result.rows[0] || null;
}

async function findUserById(id) {
  const result = await pool.query(
    `
      SELECT id, email, display_name, created_at, updated_at
      FROM users
      WHERE id = $1
    `,
    [id]
  );

  return result.rows[0] || null;
}

async function listUsers() {
  const result = await pool.query(
    `
      SELECT id, email, display_name, created_at, updated_at
      FROM users
      ORDER BY id
    `
  );

  return result.rows;
}

function trimOrNull(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function numberOrNull(value) {
  return value === undefined || value === null || value === "" ? null : Number(value);
}

async function createEvent({
  ownerUserId,
  name,
  description,
  starts_at,
  ends_at,
  location,
  budget,
  expected_attendees,
  status = "planning"
}) {
  const result = await pool.query(
    `
      INSERT INTO events
        (owner_user_id, name, description, starts_at, ends_at, location, budget, expected_attendees, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `,
    [
      ownerUserId,
      name.trim(),
      trimOrNull(description),
      starts_at,
      ends_at || null,
      trimOrNull(location),
      numberOrNull(budget),
      numberOrNull(expected_attendees),
      status
    ]
  );

  return result.rows[0];
}

async function listEventsForUser(userId) {
  const result = await pool.query(
    `
      SELECT *
      FROM events
      WHERE owner_user_id = $1
      ORDER BY starts_at
    `,
    [userId]
  );

  return result.rows;
}

async function isEventOwner(eventId, userId) {
  const result = await pool.query(
    `
      SELECT 1
      FROM events
      WHERE id = $1 AND owner_user_id = $2
    `,
    [eventId, userId]
  );

  return result.rowCount > 0;
}

async function findEventForUser(eventId, userId) {
  const result = await pool.query(
    `
      SELECT *
      FROM events
      WHERE id = $1 AND owner_user_id = $2
    `,
    [eventId, userId]
  );

  return result.rows[0] || null;
}

async function updateEventForUser(eventId, userId, input) {
  const result = await pool.query(
    `
      UPDATE events
      SET name = $3,
          description = $4,
          starts_at = $5,
          ends_at = $6,
          location = $7,
          budget = $8,
          expected_attendees = $9,
          status = COALESCE($10, status),
          updated_at = NOW()
      WHERE id = $1 AND owner_user_id = $2
      RETURNING *
    `,
    [
      eventId,
      userId,
      input.name.trim(),
      trimOrNull(input.description),
      input.starts_at,
      input.ends_at || null,
      trimOrNull(input.location),
      numberOrNull(input.budget),
      numberOrNull(input.expected_attendees),
      input.status || null
    ]
  );

  return result.rows[0] || null;
}

async function deleteEventForUser(eventId, userId) {
  const result = await pool.query(
    `
      DELETE FROM events
      WHERE id = $1 AND owner_user_id = $2
    `,
    [eventId, userId]
  );

  return result.rowCount > 0;
}

async function createTask({ eventId, title, dueDate }) {
  const result = await pool.query(
    `
      INSERT INTO tasks (event_id, title, due_date)
      VALUES ($1, $2, $3)
      RETURNING *
    `,
    [eventId, title.trim(), dueDate || null]
  );

  return result.rows[0];
}

async function listTasksForUser(userId) {
  const result = await pool.query(
    `
      SELECT tasks.*, events.name AS event_name
      FROM tasks
      JOIN events ON events.id = tasks.event_id
      WHERE events.owner_user_id = $1
      ORDER BY tasks.completed_at IS NOT NULL, tasks.due_date NULLS LAST, tasks.id
    `,
    [userId]
  );

  return result.rows;
}

async function setTaskCompleted(taskId, userId, completed) {
  const result = await pool.query(
    `
      UPDATE tasks
      SET completed_at = CASE WHEN $3 THEN NOW() ELSE NULL END,
          updated_at = NOW()
      FROM events
      WHERE tasks.id = $1
        AND events.id = tasks.event_id
        AND events.owner_user_id = $2
      RETURNING tasks.*
    `,
    [taskId, userId, completed]
  );

  return result.rows[0] || null;
}

async function resolveUniqueFloormapName(ownerUserId, desiredName, excludeId = null) {
  const baseName = trimOrNull(desiredName) || "Untitled Floor Plan";
  const result = await pool.query(
    `
      SELECT name
      FROM floormaps
      WHERE owner_user_id = $1
        AND ($2::bigint IS NULL OR id <> $2)
    `,
    [ownerUserId, excludeId]
  );

  const existing = new Set(result.rows.map((row) => row.name.toLowerCase()));
  if (!existing.has(baseName.toLowerCase())) {
    return baseName;
  }

  let suffix = 1;
  while (existing.has(`${baseName} (${suffix})`.toLowerCase())) {
    suffix += 1;
  }

  return `${baseName} (${suffix})`;
}

async function createFloormap({ ownerUserId, name, isTemplate = false, canvasData }) {
  const uniqueName = await resolveUniqueFloormapName(ownerUserId, name);
  const result = await pool.query(
    `
      INSERT INTO floormaps (owner_user_id, name, is_template, canvas_data)
      VALUES ($1, $2, $3, $4::jsonb)
      RETURNING *
    `,
    [ownerUserId, uniqueName, Boolean(isTemplate), JSON.stringify(canvasData)]
  );

  return result.rows[0];
}

async function listFloormapsForUser(userId, { isTemplate } = {}) {
  const params = [userId];
  let filter = "";

  if (typeof isTemplate === "boolean") {
    params.push(isTemplate);
    filter = `AND is_template = $${params.length}`;
  }

  const result = await pool.query(
    `
      SELECT id, owner_user_id, name, is_template, created_at, updated_at
      FROM floormaps
      WHERE owner_user_id = $1
      ${filter}
      ORDER BY updated_at DESC, id DESC
    `,
    params
  );

  return result.rows;
}

async function findFloormapForUser(floormapId, userId) {
  const result = await pool.query(
    `
      SELECT *
      FROM floormaps
      WHERE id = $1 AND owner_user_id = $2
    `,
    [floormapId, userId]
  );

  return result.rows[0] || null;
}

async function updateFloormapForUser(floormapId, userId, { name, isTemplate, canvasData }) {
  const updates = ["updated_at = NOW()"];
  const params = [floormapId, userId];

  if (name !== undefined) {
    const uniqueName = await resolveUniqueFloormapName(userId, name, floormapId);
    params.push(uniqueName);
    updates.push(`name = $${params.length}`);
  }

  if (typeof isTemplate === "boolean") {
    params.push(isTemplate);
    updates.push(`is_template = $${params.length}`);
  }

  if (canvasData !== undefined) {
    params.push(JSON.stringify(canvasData));
    updates.push(`canvas_data = $${params.length}::jsonb`);
  }

  const result = await pool.query(
    `
      UPDATE floormaps
      SET ${updates.join(", ")}
      WHERE id = $1 AND owner_user_id = $2
      RETURNING *
    `,
    params
  );

  return result.rows[0] || null;
}

async function deleteFloormapForUser(floormapId, userId) {
  const result = await pool.query(
    `
      DELETE FROM floormaps
      WHERE id = $1 AND owner_user_id = $2
      RETURNING id
    `,
    [floormapId, userId]
  );

  return result.rowCount > 0;
}

async function linkFloormapToEvent(eventId, floormapId, userId) {
  if (floormapId === null) {
    const result = await pool.query(
      `
        UPDATE events
        SET floorplan_id = NULL,
            updated_at = NOW()
        WHERE id = $1 AND owner_user_id = $2
        RETURNING *
      `,
      [eventId, userId]
    );

    return result.rows[0] || null;
  }

  const result = await pool.query(
    `
      UPDATE events
      SET floorplan_id = $2,
          updated_at = NOW()
      WHERE id = $1
        AND owner_user_id = $3
        AND EXISTS (
          SELECT 1 FROM floormaps WHERE id = $2 AND owner_user_id = $3
        )
      RETURNING *
    `,
    [eventId, floormapId, userId]
  );

  return result.rows[0] || null;
}

module.exports = {
  pool,
  initializeDatabase,
  createUser,
  findUserByEmail,
  findUserById,
  listUsers,
  createEvent,
  listEventsForUser,
  isEventOwner,
  findEventForUser,
  updateEventForUser,
  deleteEventForUser,
  createTask,
  listTasksForUser,
  setTaskCompleted,
  createFloormap,
  listFloormapsForUser,
  findFloormapForUser,
  updateFloormapForUser,
  deleteFloormapForUser,
  linkFloormapToEvent
};
