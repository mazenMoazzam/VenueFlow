const express = require("express");
const {
  canAccessEvent,
  canEditEvent,
  listEventMembers,
  createTask,
  listTasksForUser,
  updateTaskForUser,
  setTaskCompleted,
  deleteTaskForUser
} = require("../db");
const { isMissing, isBlank, isValidDate, isPositiveInteger } = require("./validation");

const router = express.Router();

function validateTaskInput(input) {
  const errors = [];

  if (isBlank(input.title)) {
    errors.push("Title is required");
  }

  if (!isPositiveInteger(input.event_id)) {
    errors.push("Choose an event for this task");
  }

  if (!isMissing(input.assigned_to_user_id) && !isPositiveInteger(input.assigned_to_user_id)) {
    errors.push("Choose a valid teammate for this task");
  }

  if (!isMissing(input.due_date) && !isValidDate(input.due_date)) {
    errors.push("Due date must be a valid date");
  }

  return errors;
}

router.get("/", async (req, res, next) => {
  try {
    res.json(await listTasksForUser(req.user.id));
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  const input = req.body || {};
  const errors = validateTaskInput(input);

  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    if (!(await canAccessEvent(input.event_id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    if (!(await canEditEvent(input.event_id, req.user.id))) {
      return res.status(403).json({ errors: ["Viewers cannot modify tasks"] });
    }

    const members = await listEventMembers(input.event_id, req.user.id);
    const assigneeId = isMissing(input.assigned_to_user_id)
      ? req.user.id
      : Number(input.assigned_to_user_id);
    if (!members.some((member) => Number(member.id) === assigneeId)) {
      return res.status(400).json({ errors: ["Choose someone who belongs to this event"] });
    }

    const task = await createTask({
      eventId: input.event_id,
      title: input.title,
      dueDate: input.due_date,
      assignedToUserId: assigneeId,
      createdByUserId: req.user.id
    });
    res.status(201).json(task);
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Task not found"] });
  }

  const input = req.body || {};
  const errors = validateTaskInput(input);
  if (typeof input.completed !== "boolean") {
    errors.push("completed must be true or false");
  }
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    if (!(await canAccessEvent(input.event_id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    if (!(await canEditEvent(input.event_id, req.user.id))) {
      return res.status(403).json({ errors: ["Viewers cannot modify tasks"] });
    }

    const assigneeId = isMissing(input.assigned_to_user_id)
      ? null
      : Number(input.assigned_to_user_id);
    if (assigneeId !== null) {
      const members = await listEventMembers(input.event_id, req.user.id);
      if (!members.some((member) => Number(member.id) === assigneeId)) {
        return res.status(400).json({ errors: ["Choose someone who belongs to this event"] });
      }
    }

    const task = await updateTaskForUser(req.params.id, req.user.id, {
      eventId: input.event_id,
      title: input.title,
      dueDate: input.due_date,
      assignedToUserId: assigneeId,
      completed: input.completed
    });
    if (!task) {
      return res.status(404).json({ errors: ["Task not found"] });
    }
    res.json(task);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Task not found"] });
  }

  try {
    const deleted = await deleteTaskForUser(req.params.id, req.user.id);
    if (!deleted) {
      return res.status(404).json({ errors: ["Task not found"] });
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  const { completed } = req.body || {};

  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Task not found"] });
  }

  if (typeof completed !== "boolean") {
    return res.status(400).json({ errors: ["completed must be true or false"] });
  }

  try {
    const task = await setTaskCompleted(req.params.id, req.user.id, completed);

    if (!task) {
      return res.status(404).json({ errors: ["Task not found"] });
    }

    res.json(task);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
