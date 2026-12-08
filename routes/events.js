const express = require("express");
const {
  createEvent,
  listEventsForUser,
  isEventOwner,
  canAccessEvent,
  canEditEvent,
  findAccessibleEvent,
  updateEventForUser,
  deleteEventForUser,
  listEventMembers,
  addEventMember,
  updateEventMemberRole,
  removeEventMember,
  createEventInvitation,
  listEventInvitations,
  findUserByEmail
} = require("../db");
const {
  isMissing,
  isBlank,
  isValidDate,
  isPositiveInteger,
  isNonNegativeNumber
} = require("./validation");
const { sendInvitationEmail } = require("../mail");

const router = express.Router();
const EVENT_STATUSES = new Set(["planning", "completed", "cancelled"]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get("/:id/members", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  try {
    const members = await listEventMembers(req.params.id, req.user.id);
    if (members.length === 0) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    res.json(members);
  } catch (error) {
    next(error);
  }
});

router.post("/:id/members", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }
  const email = req.body?.email;
  const role = req.body?.role === undefined ? "editor" : req.body.role;
  if (typeof email !== "string" || email.trim() === "") {
    return res.status(400).json({ errors: ["Enter the teammate's account email"] });
  }
  if (role !== "editor" && role !== "viewer") {
    return res.status(400).json({ errors: ["Choose either editor or viewer access"] });
  }

  try {
    if (!(await isEventOwner(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    const teammate = await findUserByEmail(email);
    if (!teammate || Number(teammate.id) === Number(req.user.id)) {
      return res.status(404).json({ errors: ["No other account was found for that email"] });
    }
    const added = await addEventMember(req.params.id, req.user.id, email, role);
    if (!added) {
      return res.status(409).json({ errors: ["Could not add teammate"] });
    }
    res.status(201).json({ id: teammate.id, email: teammate.email, display_name: teammate.display_name, role });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/members/:memberId", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id) || !isPositiveInteger(req.params.memberId)) {
    return res.status(404).json({ errors: ["Teammate not found"] });
  }
  const role = req.body?.role;
  if (role !== "editor" && role !== "viewer") {
    return res.status(400).json({ errors: ["Choose either editor or viewer access"] });
  }

  try {
    if (!(await isEventOwner(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    const updated = await updateEventMemberRole(req.params.id, req.user.id, req.params.memberId, role);
    if (!updated) {
      return res.status(404).json({ errors: ["Teammate not found"] });
    }
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id/members/:memberId", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id) || !isPositiveInteger(req.params.memberId)) {
    return res.status(404).json({ errors: ["Teammate not found"] });
  }

  try {
    if (!(await isEventOwner(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    const removed = await removeEventMember(req.params.id, req.user.id, req.params.memberId);
    if (!removed) {
      return res.status(404).json({ errors: ["Teammate not found"] });
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.get("/:id/invitations", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  try {
    const invitations = await listEventInvitations(req.params.id, req.user.id);
    if (!invitations) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    res.json(invitations);
  } catch (error) {
    next(error);
  }
});

router.post("/:id/invitations", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  const email = req.body?.email;
  const name = req.body?.name;
  if (typeof email !== "string" || !EMAIL_PATTERN.test(email.trim())) {
    return res.status(400).json({ errors: ["Enter a valid email address"] });
  }
  if (!isMissing(name) && typeof name !== "string") {
    return res.status(400).json({ errors: ["Name must be text"] });
  }

  try {
    if (!(await canAccessEvent(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    if (!(await canEditEvent(req.params.id, req.user.id))) {
      return res.status(403).json({ errors: ["Viewers cannot invite guests"] });
    }

    const invitation = await createEventInvitation({
      eventId: req.params.id,
      invitedByUserId: req.user.id,
      email,
      name
    });
    if (!invitation) {
      return res.status(409).json({ errors: ["That email is already invited to this event"] });
    }

    const event = await findAccessibleEvent(req.params.id, req.user.id);
    const baseUrl = (process.env.APP_BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
    const emailResult = event
      ? await sendInvitationEmail({
        to: invitation.email,
        guestName: invitation.name,
        inviterName: req.user.display_name,
        event,
        rsvpUrl: `${baseUrl}/rsvp/${invitation.token}`
      })
      : { sent: false, message: "Guest added. Copy their RSVP link to share it." };

    res.status(201).json({
      ...invitation,
      emailSent: emailResult.sent,
      emailError: emailResult.sent ? null : emailResult.message
    });
  } catch (error) {
    next(error);
  }
});

function validateEventInput(input) {
  const errors = [];
  const hasEnd = !isMissing(input.ends_at);

  if (isBlank(input.name)) {
    errors.push("Name is required");
  }

  if (!isValidDate(input.starts_at)) {
    errors.push("A valid start time is required");
  }

  if (hasEnd && !isValidDate(input.ends_at)) {
    errors.push("End time must be a valid date");
  }

  if (
    hasEnd &&
    isValidDate(input.starts_at) &&
    isValidDate(input.ends_at) &&
    new Date(input.ends_at) < new Date(input.starts_at)
  ) {
    errors.push("End time cannot be before start time");
  }

  if (!isMissing(input.expected_attendees) && !isPositiveInteger(input.expected_attendees)) {
    errors.push("Expected attendees must be a positive whole number");
  }

  if (!isMissing(input.status) && !EVENT_STATUSES.has(input.status)) {
    errors.push("Status must be planning, completed, or cancelled");
  }

  if (!isMissing(input.budget) && !isNonNegativeNumber(input.budget)) {
    errors.push("Budget must be zero or more");
  }

  return errors;
}

router.get("/", async (req, res, next) => {
  try {
    res.json(await listEventsForUser(req.user.id));
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  const input = req.body || {};
  const errors = validateEventInput(input);

  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const event = await createEvent({ ...input, ownerUserId: req.user.id });
    res.status(201).json(event);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  try {
    const event = await findAccessibleEvent(req.params.id, req.user.id);
    if (!event) {
      return res.status(404).json({ errors: ["Event not found"] });
    }

    res.json(event);
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  const input = req.body || {};
  const errors = validateEventInput(input);

  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    if (!(await canAccessEvent(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    if (!(await canEditEvent(req.params.id, req.user.id))) {
      return res.status(403).json({ errors: ["Viewers cannot edit this event"] });
    }

    const event = await updateEventForUser(req.params.id, req.user.id, input);
    if (!event) {
      return res.status(404).json({ errors: ["Event not found"] });
    }

    res.json(event);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  try {
    if (!(await isEventOwner(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }

    const deleted = await deleteEventForUser(req.params.id, req.user.id);
    if (!deleted) {
      return res.status(404).json({ errors: ["Event not found"] });
    }

    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
