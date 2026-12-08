const express = require("express");
const {
  findAccessibleEvent,
  listEventNotes,
  findEventNoteForUser,
  createEventNote,
  updateEventNote,
  deleteEventNote
} = require("../db");
const { isMissing, isBlank, isPositiveInteger } = require("./validation");

const router = express.Router();
const NOTE_CATEGORIES = new Set(["decision", "staff", "food", "venue", "vendor", "general"]);
const MAX_TITLE_LENGTH = 120;
const MAX_BODY_LENGTH = 5000;

function validateNoteInput(input) {
  const errors = [];

  if (isBlank(input.title)) {
    errors.push("Title is required");
  } else if (input.title.trim().length > MAX_TITLE_LENGTH) {
    errors.push(`Title must be ${MAX_TITLE_LENGTH} characters or fewer`);
  }

  if (!NOTE_CATEGORIES.has(input.category)) {
    errors.push("Choose a category");
  }

  if (!isMissing(input.body) && typeof input.body !== "string") {
    errors.push("Note must be text");
  } else if (typeof input.body === "string" && input.body.trim().length > MAX_BODY_LENGTH) {
    errors.push(`Note must be ${MAX_BODY_LENGTH} characters or fewer`);
  }

  return errors;
}

// Anyone on the event can edit a note; only its author or the event owner can delete it.
function withPermissions(note, userId, isEventOwner, canEdit = true) {
  return {
    ...note,
    can_edit: Boolean(canEdit),
    can_delete: Boolean(canEdit) && (isEventOwner || Number(note.created_by_user_id) === Number(userId))
  };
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

    const notes = await listEventNotes(event.id);
    res.json({
      event: { id: event.id, name: event.name, is_owner: event.is_owner, role: event.role, can_edit: event.can_edit },
      notes: notes.map((note) => withPermissions(note, req.user.id, event.is_owner, event.can_edit))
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
  const errors = validateNoteInput(input);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const event = await findAccessibleEvent(req.params.eventId, req.user.id);
    if (!event) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    if (!event.can_edit) {
      return res.status(403).json({ errors: ["Viewers cannot add notes"] });
    }

    const note = await createEventNote(event.id, input, req.user.id);
    res.status(201).json(withPermissions(note, req.user.id, event.is_owner));
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Note not found"] });
  }

  const input = req.body || {};
  const errors = validateNoteInput(input);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const existing = await findEventNoteForUser(req.params.id, req.user.id);
    if (!existing) {
      return res.status(404).json({ errors: ["Note not found"] });
    }

    const note = await updateEventNote(existing.id, input, req.user.id);
    res.json(withPermissions(note, req.user.id, existing.is_event_owner));
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Note not found"] });
  }

  try {
    const existing = await findEventNoteForUser(req.params.id, req.user.id);
    if (!existing) {
      return res.status(404).json({ errors: ["Note not found"] });
    }

    if (!withPermissions(existing, req.user.id, existing.is_event_owner).can_delete) {
      return res.status(403).json({ errors: ["Only the note's author or the event owner can delete it"] });
    }

    await deleteEventNote(existing.id);
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
