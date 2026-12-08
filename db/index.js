const crypto = require("crypto");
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
      SELECT events.*,
             (events.owner_user_id = $1) AS is_owner,
             owner.display_name AS owner_name,
             CASE
               WHEN events.owner_user_id = $1 THEN 'owner'
               ELSE COALESCE(member.role, 'viewer')
             END AS role,
             (events.owner_user_id = $1 OR member.role = 'editor') AS can_edit
      FROM events
      JOIN users AS owner ON owner.id = events.owner_user_id
      LEFT JOIN event_members AS member
        ON member.event_id = events.id AND member.user_id = $1
      WHERE events.owner_user_id = $1 OR member.user_id IS NOT NULL
      ORDER BY events.starts_at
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

async function canAccessEvent(eventId, userId) {
  const result = await pool.query(
    `
      SELECT 1
      FROM events
      WHERE id = $1 AND owner_user_id = $2
      UNION
      SELECT 1
      FROM event_members
      WHERE event_id = $1 AND user_id = $2
      LIMIT 1
    `,
    [eventId, userId]
  );

  return result.rowCount > 0;
}

async function canEditEvent(eventId, userId) {
  const result = await pool.query(
    `
      SELECT 1
      FROM events
      WHERE id = $1 AND owner_user_id = $2
      UNION
      SELECT 1
      FROM event_members
      WHERE event_id = $1 AND user_id = $2 AND role = 'editor'
      LIMIT 1
    `,
    [eventId, userId]
  );

  return result.rowCount > 0;
}

async function listEventMembers(eventId, userId) {
  const result = await pool.query(
    `
      SELECT users.id, users.display_name, users.email,
             TRUE AS is_owner,
             'owner' AS role
      FROM events
      JOIN users ON users.id = events.owner_user_id
      WHERE events.id = $1
        AND (events.owner_user_id = $2 OR EXISTS (
          SELECT 1 FROM event_members
          WHERE event_members.event_id = events.id AND event_members.user_id = $2
        ))
      UNION
      SELECT users.id, users.display_name, users.email,
             FALSE AS is_owner,
             event_members.role AS role
      FROM event_members
      JOIN users ON users.id = event_members.user_id
      WHERE event_members.event_id = $1
        AND EXISTS (
          SELECT 1 FROM events
          WHERE events.id = $1
            AND (events.owner_user_id = $2 OR EXISTS (
              SELECT 1 FROM event_members AS requester
              WHERE requester.event_id = events.id AND requester.user_id = $2
            ))
        )
      ORDER BY is_owner DESC, display_name
    `,
    [eventId, userId]
  );

  return result.rows;
}

async function addEventMember(eventId, ownerUserId, email, role = "editor") {
  const normalizedRole = role === "viewer" ? "viewer" : "editor";
  const result = await pool.query(
    `
      INSERT INTO event_members (event_id, user_id, added_by_user_id, role)
      SELECT events.id, users.id, $2, $4
      FROM events
      JOIN users ON LOWER(users.email) = LOWER($3)
      WHERE events.id = $1 AND events.owner_user_id = $2 AND users.id <> $2
      ON CONFLICT (event_id, user_id) DO UPDATE
        SET role = EXCLUDED.role
      RETURNING user_id, role
    `,
    [eventId, ownerUserId, email.trim(), normalizedRole]
  );

  return result.rowCount > 0;
}

async function updateEventMemberRole(eventId, ownerUserId, memberUserId, role) {
  if (role !== "editor" && role !== "viewer") {
    return null;
  }

  const result = await pool.query(
    `
      UPDATE event_members
      SET role = $4
      WHERE event_id = $1
        AND user_id = $3
        AND user_id <> $2
        AND EXISTS (
          SELECT 1 FROM events
          WHERE events.id = $1 AND events.owner_user_id = $2
        )
      RETURNING event_id, user_id, role
    `,
    [eventId, ownerUserId, memberUserId, role]
  );

  return result.rows[0] || null;
}

async function removeEventMember(eventId, ownerUserId, memberUserId) {
  const result = await pool.query(
    `
      WITH removed AS (
        DELETE FROM event_members
        WHERE event_id = $1
          AND user_id = $3
          AND user_id <> $2
          AND EXISTS (
            SELECT 1 FROM events
            WHERE events.id = $1 AND events.owner_user_id = $2
          )
        RETURNING user_id
      ), unassigned AS (
        UPDATE tasks
        SET assigned_to_user_id = NULL,
            updated_at = NOW()
        WHERE event_id = $1
          AND assigned_to_user_id IN (SELECT user_id FROM removed)
        RETURNING id
      )
      SELECT user_id FROM removed
    `,
    [eventId, ownerUserId, memberUserId]
  );

  return result.rowCount > 0;
}

async function createEventInvitation({ eventId, invitedByUserId, email, name }) {
  if (!(await canAccessEvent(eventId, invitedByUserId))) {
    return null;
  }

  const result = await pool.query(
    `
      INSERT INTO event_invitations (event_id, email, name, token, invited_by_user_id)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (event_id, email) DO NOTHING
      RETURNING id, event_id, email, name, status, token, created_at
    `,
    [
      eventId,
      email.trim().toLowerCase(),
      trimOrNull(name),
      crypto.randomBytes(32).toString("hex"),
      invitedByUserId
    ]
  );

  return result.rows[0] || null;
}

async function listEventInvitations(eventId, userId) {
  if (!(await canAccessEvent(eventId, userId))) {
    return null;
  }

  const result = await pool.query(
    `
      SELECT id, email, name, status, token, responded_at, created_at
      FROM event_invitations
      WHERE event_id = $1
      ORDER BY created_at, id
    `,
    [eventId]
  );

  return result.rows;
}

async function findInvitationByToken(token) {
  const result = await pool.query(
    `
      SELECT event_invitations.id,
             event_invitations.email,
             event_invitations.name,
             event_invitations.status,
             events.id AS event_id,
             events.name AS event_name,
             events.starts_at,
             events.ends_at,
             events.location
      FROM event_invitations
      JOIN events ON events.id = event_invitations.event_id
      WHERE event_invitations.token = $1
    `,
    [token]
  );

  return result.rows[0] || null;
}

async function respondToInvitation(token, status) {
  if (status !== "accepted" && status !== "declined") {
    return null;
  }

  const result = await pool.query(
    `
      UPDATE event_invitations
      SET status = $2,
          responded_at = NOW(),
          updated_at = NOW()
      WHERE token = $1
      RETURNING id, email, name, status, responded_at, event_id
    `,
    [token, status]
  );

  return result.rows[0] || null;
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

async function findAccessibleEvent(eventId, userId) {
  const result = await pool.query(
    `
      SELECT events.*,
             (events.owner_user_id = $2) AS is_owner,
             owner.display_name AS owner_name,
             CASE
               WHEN events.owner_user_id = $2 THEN 'owner'
               ELSE COALESCE(member.role, 'viewer')
             END AS role,
             (events.owner_user_id = $2 OR member.role = 'editor') AS can_edit
      FROM events
      JOIN users AS owner ON owner.id = events.owner_user_id
      LEFT JOIN event_members AS member
        ON member.event_id = events.id AND member.user_id = $2
      WHERE events.id = $1
        AND (events.owner_user_id = $2 OR member.user_id IS NOT NULL)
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
      WHERE id = $1
        AND (owner_user_id = $2 OR EXISTS (
          SELECT 1 FROM event_members
          WHERE event_members.event_id = events.id
            AND event_members.user_id = $2
            AND event_members.role = 'editor'
        ))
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

async function createTask({ eventId, title, dueDate, assignedToUserId, createdByUserId }) {
  const result = await pool.query(
    `
      INSERT INTO tasks (event_id, title, due_date, assigned_to_user_id, created_by_user_id)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `,
    [eventId, title.trim(), dueDate || null, assignedToUserId || null, createdByUserId]
  );

  return result.rows[0];
}

async function listTasksForUser(userId) {
  const result = await pool.query(
    `
      SELECT tasks.*, events.name AS event_name,
             assignee.display_name AS assignee_name,
             assignee.id AS assignee_id
      FROM tasks
      JOIN events ON events.id = tasks.event_id
      LEFT JOIN users AS assignee ON assignee.id = tasks.assigned_to_user_id
      WHERE events.owner_user_id = $1
         OR EXISTS (
           SELECT 1 FROM event_members
           WHERE event_members.event_id = events.id AND event_members.user_id = $1
         )
      ORDER BY tasks.completed_at IS NOT NULL, tasks.due_date NULLS LAST, tasks.id
    `,
    [userId]
  );

  return result.rows;
}

async function updateTaskForUser(taskId, userId, { eventId, title, dueDate, assignedToUserId, completed }) {
  const result = await pool.query(
    `
      UPDATE tasks
      SET event_id = $3,
          title = $4,
          due_date = $5,
          assigned_to_user_id = $6,
          completed_at = CASE WHEN $7 THEN COALESCE(tasks.completed_at, NOW()) ELSE NULL END,
          updated_at = NOW()
      FROM events AS original_event
      WHERE tasks.id = $1
        AND original_event.id = tasks.event_id
        AND (original_event.owner_user_id = $2 OR EXISTS (
          SELECT 1 FROM event_members
          WHERE event_members.event_id = original_event.id
            AND event_members.user_id = $2
            AND event_members.role = 'editor'
        ))
        AND EXISTS (
          SELECT 1 FROM events AS new_event
          WHERE new_event.id = $3
            AND (new_event.owner_user_id = $2 OR EXISTS (
              SELECT 1 FROM event_members
              WHERE event_members.event_id = new_event.id
                AND event_members.user_id = $2
                AND event_members.role = 'editor'
            ))
        )
      RETURNING tasks.*
    `,
    [taskId, userId, eventId, title.trim(), dueDate || null, assignedToUserId, completed]
  );

  return result.rows[0] || null;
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
        AND (events.owner_user_id = $2 OR EXISTS (
          SELECT 1 FROM event_members
          WHERE event_members.event_id = events.id
            AND event_members.user_id = $2
            AND event_members.role = 'editor'
        ))
      RETURNING tasks.*
    `,
    [taskId, userId, completed]
  );

  return result.rows[0] || null;
}

async function deleteTaskForUser(taskId, userId) {
  const result = await pool.query(
    `
      DELETE FROM tasks
      USING events
      WHERE tasks.id = $1
        AND events.id = tasks.event_id
        AND (events.owner_user_id = $2 OR EXISTS (
          SELECT 1 FROM event_members
          WHERE event_members.event_id = events.id
            AND event_members.user_id = $2
            AND event_members.role = 'editor'
        ))
      RETURNING tasks.id
    `,
    [taskId, userId]
  );

  return result.rowCount > 0;
}

async function resolveUniqueName(tableName, ownerUserId, desiredName, fallbackName, excludeId = null) {
  const baseName = trimOrNull(desiredName) || fallbackName;
  const result = await pool.query(
    `
      SELECT name
      FROM ${tableName}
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
  const uniqueName = await resolveUniqueName("floormaps", ownerUserId, name, "Untitled Floor Plan");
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
      SELECT floormaps.*
      FROM floormaps
      WHERE floormaps.id = $1
        AND (
          floormaps.owner_user_id = $2
          OR EXISTS (
            SELECT 1
            FROM events
            LEFT JOIN event_members
              ON event_members.event_id = events.id
             AND event_members.user_id = $2
            WHERE events.floorplan_id = floormaps.id
              AND (events.owner_user_id = $2 OR event_members.user_id IS NOT NULL)
          )
        )
    `,
    [floormapId, userId]
  );

  return result.rows[0] || null;
}

async function updateFloormapForUser(floormapId, userId, { name, isTemplate, canvasData }) {
  const updates = ["updated_at = NOW()"];
  const params = [floormapId, userId];

  if (name !== undefined) {
    const uniqueName = await resolveUniqueName("floormaps", userId, name, "Untitled Floor Plan", floormapId);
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
      WHERE id = $1
        AND (
          owner_user_id = $2
          OR EXISTS (
            SELECT 1
            FROM events
            JOIN event_members
              ON event_members.event_id = events.id
             AND event_members.user_id = $2
             AND event_members.role = 'editor'
            WHERE events.floorplan_id = floormaps.id
          )
        )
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

async function createCustomObject({
  ownerUserId,
  name,
  shapeType,
  width,
  height,
  sides = null,
  ratioLocked = true,
  rotation = 0,
  groupData = null
}) {
  const normalizedName = trimOrNull(name) || "Object";
  const normalizedSides = shapeType === "polygon" ? Number(sides || 4) : null;
  const normalizedRotation = Number(rotation) || 0;
  const normalizedGroupData = shapeType === "group" && groupData ? JSON.stringify(groupData) : null;

  if (shapeType !== "group") {
    const existing = await pool.query(
      `
        SELECT *
        FROM custom_objects
        WHERE owner_user_id = $1
          AND LOWER(name) = LOWER($2)
          AND shape_type = $3
          AND width = $4
          AND height = $5
          AND sides IS NOT DISTINCT FROM $6
          AND ratio_locked = $7
          AND rotation = $8
        LIMIT 1
      `,
      [
        ownerUserId,
        normalizedName,
        shapeType,
        Number(width),
        Number(height),
        normalizedSides,
        Boolean(ratioLocked),
        normalizedRotation
      ]
    );

    if (existing.rows[0]) {
      return existing.rows[0];
    }
  }

  const uniqueName = await resolveUniqueName("custom_objects", ownerUserId, normalizedName, "Object");
  const result = await pool.query(
    `
      INSERT INTO custom_objects
        (owner_user_id, name, shape_type, width, height, sides, ratio_locked, rotation, group_data)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
      RETURNING *
    `,
    [
      ownerUserId,
      uniqueName,
      shapeType,
      Number(width),
      Number(height),
      normalizedSides,
      Boolean(ratioLocked),
      normalizedRotation,
      normalizedGroupData
    ]
  );

  return result.rows[0];
}

async function listCustomObjectsForUser(userId) {
  const result = await pool.query(
    `
      SELECT *
      FROM custom_objects
      WHERE owner_user_id = $1
      ORDER BY updated_at DESC, id DESC
    `,
    [userId]
  );

  return result.rows;
}

async function listFloormapObjects(floormapId, userId) {
  const result = await pool.query(
    `
      SELECT co.*
      FROM custom_objects co
      JOIN floormap_objects fo ON fo.object_id = co.id
      JOIN floormaps fm ON fm.id = fo.floormap_id
      WHERE fo.floormap_id = $1
        AND fm.owner_user_id = $2
      ORDER BY fo.created_at ASC, co.id ASC
    `,
    [floormapId, userId]
  );

  return result.rows;
}

async function linkObjectToFloormap(floormapId, objectId, userId) {
  const result = await pool.query(
    `
      INSERT INTO floormap_objects (floormap_id, object_id)
      SELECT fm.id, co.id
      FROM floormaps fm, custom_objects co
      WHERE fm.id = $1
        AND fm.owner_user_id = $3
        AND co.id = $2
        AND co.owner_user_id = $3
      ON CONFLICT (floormap_id, object_id) DO NOTHING
      RETURNING *
    `,
    [floormapId, objectId, userId]
  );

  if (result.rowCount > 0) {
    return true;
  }

  const check = await pool.query(
    `
      SELECT 1
      FROM floormap_objects fo
      JOIN floormaps fm ON fm.id = fo.floormap_id
      WHERE fo.floormap_id = $1 AND fo.object_id = $2 AND fm.owner_user_id = $3
    `,
    [floormapId, objectId, userId]
  );

  return check.rowCount > 0;
}

async function unlinkObjectFromFloormap(floormapId, objectId, userId) {
  const result = await pool.query(
    `
      DELETE FROM floormap_objects fo
      USING floormaps fm
      WHERE fo.floormap_id = fm.id
        AND fo.floormap_id = $1
        AND fo.object_id = $2
        AND fm.owner_user_id = $3
      RETURNING fo.object_id
    `,
    [floormapId, objectId, userId]
  );

  return result.rowCount > 0;
}

async function deleteCustomObjectForUser(objectId, userId) {
  const result = await pool.query(
    `
      DELETE FROM custom_objects
      WHERE id = $1 AND owner_user_id = $2
      RETURNING id
    `,
    [objectId, userId]
  );

  return result.rowCount > 0;
}

// Owners and editors of an event can manage its budget, notes and schedule.
function budgetAccessCondition(eventColumn, userParam) {
  return `EXISTS (
    SELECT 1 FROM events
    WHERE events.id = ${eventColumn}
      AND (events.owner_user_id = ${userParam} OR EXISTS (
        SELECT 1 FROM event_members
        WHERE event_members.event_id = events.id
          AND event_members.user_id = ${userParam}
          AND event_members.role = 'editor'
      ))
  )`;
}

async function ensureDefaultBudgetScenario(eventId, userId) {
  await pool.query(
    `
      INSERT INTO budget_scenarios (event_id, name, created_by_user_id)
      SELECT $1, 'Main plan', $2
      WHERE NOT EXISTS (SELECT 1 FROM budget_scenarios WHERE event_id = $1)
    `,
    [eventId, userId]
  );
}

async function listBudgetScenarios(eventId) {
  const result = await pool.query(
    `
      SELECT id, event_id, name, worst_attendance, expected_attendance, best_attendance, created_at
      FROM budget_scenarios
      WHERE event_id = $1
      ORDER BY id
    `,
    [eventId]
  );

  return result.rows;
}

async function listBudgetItemsForEvent(eventId) {
  const result = await pool.query(
    `
      SELECT budget_items.*
      FROM budget_items
      JOIN budget_scenarios ON budget_scenarios.id = budget_items.scenario_id
      WHERE budget_scenarios.event_id = $1
      ORDER BY budget_items.item_date NULLS LAST, budget_items.id
    `,
    [eventId]
  );

  return result.rows;
}

async function createBudgetScenario({ eventId, name, userId, copyFromScenarioId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const created = await client.query(
      `
        INSERT INTO budget_scenarios
          (event_id, name, created_by_user_id, worst_attendance, expected_attendance, best_attendance)
        SELECT $1, $2, $3, source.worst_attendance, source.expected_attendance, source.best_attendance
        FROM (SELECT 1) AS placeholder
        LEFT JOIN budget_scenarios AS source ON source.id = $4 AND source.event_id = $1
        RETURNING id, event_id, name, worst_attendance, expected_attendance, best_attendance, created_at
      `,
      [eventId, name.trim(), userId, copyFromScenarioId || null]
    );
    const scenario = created.rows[0];

    if (copyFromScenarioId) {
      await client.query(
        `
          INSERT INTO budget_items
            (scenario_id, kind, category, description, projected_amount, actual_amount, item_date, per_person, created_by_user_id)
          SELECT $1, kind, category, description, projected_amount, actual_amount, item_date, per_person, $4
          FROM budget_items
          JOIN budget_scenarios ON budget_scenarios.id = budget_items.scenario_id
          WHERE budget_items.scenario_id = $2 AND budget_scenarios.event_id = $3
        `,
        [scenario.id, copyFromScenarioId, eventId, userId]
      );
    }

    await client.query("COMMIT");
    return scenario;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function findBudgetScenarioForUser(scenarioId, userId) {
  const result = await pool.query(
    `
      SELECT id, event_id, name
      FROM budget_scenarios
      WHERE id = $1 AND ${budgetAccessCondition("budget_scenarios.event_id", "$2")}
    `,
    [scenarioId, userId]
  );

  return result.rows[0] || null;
}

async function renameBudgetScenario(scenarioId, name) {
  const result = await pool.query(
    `
      UPDATE budget_scenarios
      SET name = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING id, event_id, name, worst_attendance, expected_attendance, best_attendance, created_at
    `,
    [scenarioId, name.trim()]
  );

  return result.rows[0] || null;
}

async function updateBudgetScenarioAttendance(scenarioId, { worst, expected, best }) {
  const result = await pool.query(
    `
      UPDATE budget_scenarios
      SET worst_attendance = $2, expected_attendance = $3, best_attendance = $4, updated_at = NOW()
      WHERE id = $1
      RETURNING id, event_id, name, worst_attendance, expected_attendance, best_attendance, created_at
    `,
    [scenarioId, numberOrNull(worst), numberOrNull(expected), numberOrNull(best)]
  );

  return result.rows[0] || null;
}

async function deleteBudgetScenario(scenarioId) {
  const result = await pool.query(
    `
      DELETE FROM budget_scenarios
      WHERE id = $1
        AND (SELECT COUNT(*) FROM budget_scenarios AS others
             WHERE others.event_id = budget_scenarios.event_id) > 1
      RETURNING id
    `,
    [scenarioId]
  );

  return result.rowCount > 0;
}

async function createBudgetItem(scenarioId, input, userId) {
  const result = await pool.query(
    `
      INSERT INTO budget_items
        (scenario_id, kind, category, description, projected_amount, actual_amount, item_date, per_person, created_by_user_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `,
    [
      scenarioId,
      input.kind,
      input.category.trim(),
      trimOrNull(input.description),
      numberOrNull(input.projected_amount) ?? 0,
      numberOrNull(input.actual_amount),
      input.item_date || null,
      input.per_person === true,
      userId
    ]
  );

  return result.rows[0];
}

async function updateBudgetItemForUser(itemId, userId, input) {
  const result = await pool.query(
    `
      UPDATE budget_items
      SET kind = $3,
          category = $4,
          description = $5,
          projected_amount = $6,
          actual_amount = $7,
          item_date = $8,
          per_person = $9,
          updated_at = NOW()
      FROM budget_scenarios
      WHERE budget_items.id = $1
        AND budget_scenarios.id = budget_items.scenario_id
        AND ${budgetAccessCondition("budget_scenarios.event_id", "$2")}
      RETURNING budget_items.*
    `,
    [
      itemId,
      userId,
      input.kind,
      input.category.trim(),
      trimOrNull(input.description),
      numberOrNull(input.projected_amount) ?? 0,
      numberOrNull(input.actual_amount),
      input.item_date || null,
      input.per_person === true
    ]
  );

  return result.rows[0] || null;
}

async function deleteBudgetItemForUser(itemId, userId) {
  const result = await pool.query(
    `
      DELETE FROM budget_items
      USING budget_scenarios
      WHERE budget_items.id = $1
        AND budget_scenarios.id = budget_items.scenario_id
        AND ${budgetAccessCondition("budget_scenarios.event_id", "$2")}
      RETURNING budget_items.id
    `,
    [itemId, userId]
  );

  return result.rowCount > 0;
}

const NOTE_COLUMNS = `
  event_notes.*,
  author.display_name AS author_name,
  editor.display_name AS editor_name
`;

async function listEventNotes(eventId) {
  const result = await pool.query(
    `
      SELECT ${NOTE_COLUMNS}
      FROM event_notes
      LEFT JOIN users AS author ON author.id = event_notes.created_by_user_id
      LEFT JOIN users AS editor ON editor.id = event_notes.updated_by_user_id
      WHERE event_notes.event_id = $1
      ORDER BY event_notes.updated_at DESC, event_notes.id DESC
    `,
    [eventId]
  );

  return result.rows;
}

async function findEventNoteForUser(noteId, userId) {
  const result = await pool.query(
    `
      SELECT event_notes.*, (events.owner_user_id = $2) AS is_event_owner
      FROM event_notes
      JOIN events ON events.id = event_notes.event_id
      WHERE event_notes.id = $1 AND ${budgetAccessCondition("event_notes.event_id", "$2")}
    `,
    [noteId, userId]
  );

  return result.rows[0] || null;
}

async function createEventNote(eventId, input, userId) {
  const result = await pool.query(
    `
      WITH created AS (
        INSERT INTO event_notes (event_id, category, title, body, created_by_user_id, updated_by_user_id)
        VALUES ($1, $2, $3, $4, $5, $5)
        RETURNING *
      )
      SELECT created.*, author.display_name AS author_name, author.display_name AS editor_name
      FROM created
      LEFT JOIN users AS author ON author.id = created.created_by_user_id
    `,
    [eventId, input.category, input.title.trim(), (input.body || "").trim(), userId]
  );

  return result.rows[0];
}

async function updateEventNote(noteId, input, userId) {
  const result = await pool.query(
    `
      WITH updated AS (
        UPDATE event_notes
        SET category = $2, title = $3, body = $4, updated_by_user_id = $5, updated_at = NOW()
        WHERE id = $1
        RETURNING *
      )
      SELECT updated.*, author.display_name AS author_name, editor.display_name AS editor_name
      FROM updated
      LEFT JOIN users AS author ON author.id = updated.created_by_user_id
      LEFT JOIN users AS editor ON editor.id = updated.updated_by_user_id
    `,
    [noteId, input.category, input.title.trim(), (input.body || "").trim(), userId]
  );

  return result.rows[0] || null;
}

async function deleteEventNote(noteId) {
  const result = await pool.query("DELETE FROM event_notes WHERE id = $1 RETURNING id", [noteId]);
  return result.rowCount > 0;
}

// Guests only see items meant for everyone or for attendees; staff-only items stay internal.
async function listScheduleItems(eventId, { attendeesOnly = false } = {}) {
  const result = await pool.query(
    `
      SELECT *
      FROM schedule_items
      WHERE event_id = $1
        AND ($2::boolean IS FALSE OR audience IN ('everyone', 'attendees'))
      ORDER BY starts_at, ends_at NULLS FIRST, id
    `,
    [eventId, attendeesOnly]
  );

  return result.rows;
}

async function createScheduleItem(eventId, input, userId) {
  const result = await pool.query(
    `
      INSERT INTO schedule_items (event_id, title, starts_at, ends_at, location, audience, details, created_by_user_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `,
    [
      eventId,
      input.title.trim(),
      input.starts_at,
      input.ends_at || null,
      trimOrNull(input.location),
      input.audience,
      trimOrNull(input.details),
      userId
    ]
  );

  return result.rows[0];
}

async function updateScheduleItemForUser(itemId, userId, input) {
  const result = await pool.query(
    `
      UPDATE schedule_items
      SET title = $3, starts_at = $4, ends_at = $5, location = $6, audience = $7, details = $8, updated_at = NOW()
      WHERE id = $1 AND ${budgetAccessCondition("schedule_items.event_id", "$2")}
      RETURNING *
    `,
    [
      itemId,
      userId,
      input.title.trim(),
      input.starts_at,
      input.ends_at || null,
      trimOrNull(input.location),
      input.audience,
      trimOrNull(input.details)
    ]
  );

  return result.rows[0] || null;
}

async function deleteScheduleItemForUser(itemId, userId) {
  const result = await pool.query(
    `
      DELETE FROM schedule_items
      WHERE id = $1 AND ${budgetAccessCondition("schedule_items.event_id", "$2")}
      RETURNING id
    `,
    [itemId, userId]
  );

  return result.rowCount > 0;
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
  canAccessEvent,
  canEditEvent,
  listEventMembers,
  addEventMember,
  updateEventMemberRole,
  removeEventMember,
  createEventInvitation,
  listEventInvitations,
  findInvitationByToken,
  respondToInvitation,
  findEventForUser,
  findAccessibleEvent,
  updateEventForUser,
  deleteEventForUser,
  createTask,
  listTasksForUser,
  updateTaskForUser,
  setTaskCompleted,
  deleteTaskForUser,
  createFloormap,
  listFloormapsForUser,
  findFloormapForUser,
  updateFloormapForUser,
  deleteFloormapForUser,
  linkFloormapToEvent,
  createCustomObject,
  listCustomObjectsForUser,
  listFloormapObjects,
  linkObjectToFloormap,
  unlinkObjectFromFloormap,
  deleteCustomObjectForUser,
  ensureDefaultBudgetScenario,
  listBudgetScenarios,
  listBudgetItemsForEvent,
  createBudgetScenario,
  findBudgetScenarioForUser,
  renameBudgetScenario,
  updateBudgetScenarioAttendance,
  deleteBudgetScenario,
  createBudgetItem,
  updateBudgetItemForUser,
  deleteBudgetItemForUser,
  listEventNotes,
  findEventNoteForUser,
  createEventNote,
  updateEventNote,
  deleteEventNote,
  listScheduleItems,
  createScheduleItem,
  updateScheduleItemForUser,
  deleteScheduleItemForUser
};
