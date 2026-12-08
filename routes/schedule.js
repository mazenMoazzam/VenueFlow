const express = require("express");
const {
  findAccessibleEvent,
  listScheduleItems,
  createScheduleItem,
  updateScheduleItemForUser,
  deleteScheduleItemForUser
} = require("../db");
const { isMissing, isBlank, isValidDate, isPositiveInteger } = require("./validation");

const router = express.Router();
const AUDIENCES = new Set(["everyone", "attendees", "staff"]);
const MAX_TITLE_LENGTH = 120;
const MAX_LOCATION_LENGTH = 200;
const MAX_DETAILS_LENGTH = 2000;

function validateItemInput(input) {
  const errors = [];

  if (isBlank(input.title)) {
    errors.push("Title is required");
  } else if (input.title.trim().length > MAX_TITLE_LENGTH) {
    errors.push(`Title must be ${MAX_TITLE_LENGTH} characters or fewer`);
  }

  if (!isValidDate(input.starts_at)) {
    errors.push("A valid start time is required");
  }

  const hasEnd = !isMissing(input.ends_at);
  if (hasEnd && !isValidDate(input.ends_at)) {
    errors.push("End time must be a valid date");
  } else if (hasEnd && isValidDate(input.starts_at) && new Date(input.ends_at) < new Date(input.starts_at)) {
    errors.push("End time cannot be before start time");
  }

  if (!AUDIENCES.has(input.audience)) {
    errors.push("Choose who this is for");
  }

  if (!isMissing(input.location) && (typeof input.location !== "string" || input.location.trim().length > MAX_LOCATION_LENGTH)) {
    errors.push(`Location must be ${MAX_LOCATION_LENGTH} characters or fewer`);
  }

  if (!isMissing(input.details) && (typeof input.details !== "string" || input.details.trim().length > MAX_DETAILS_LENGTH)) {
    errors.push(`Details must be ${MAX_DETAILS_LENGTH} characters or fewer`);
  }

  return errors;
}

router.get("/events/:eventId", async (req, res, next) => {
  if (!isPositiveInteger(req.params.eventId)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  try {
    const event = await findAccessibleEvent(req.params.eventId, req.user.id);
    if (!event) {
      return res.status(404).json({ errors: ["Event not found"] });
    }

    res.json({
      event: {
        id: event.id,
        name: event.name,
        starts_at: event.starts_at,
        ends_at: event.ends_at,
        location: event.location,
        is_owner: event.is_owner,
        role: event.role,
        can_edit: event.can_edit
      },
      items: await listScheduleItems(event.id)
    });
  } catch (error) {
    next(error);
  }
});

router.post("/events/:eventId", async (req, res, next) => {
  if (!isPositiveInteger(req.params.eventId)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  const input = req.body || {};
  const errors = validateItemInput(input);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const event = await findAccessibleEvent(req.params.eventId, req.user.id);
    if (!event) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    if (!event.can_edit) {
      return res.status(403).json({ errors: ["Viewers cannot edit the schedule"] });
    }

    res.status(201).json(await createScheduleItem(event.id, input, req.user.id));
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Schedule item not found"] });
  }

  const input = req.body || {};
  const errors = validateItemInput(input);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const item = await updateScheduleItemForUser(req.params.id, req.user.id, input);
    if (!item) {
      return res.status(404).json({ errors: ["Schedule item not found"] });
    }

    res.json(item);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Schedule item not found"] });
  }

  try {
    if (!(await deleteScheduleItemForUser(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Schedule item not found"] });
    }

    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
