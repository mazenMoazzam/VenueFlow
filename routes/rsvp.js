const express = require("express");
const { findInvitationByToken, respondToInvitation, listScheduleItems } = require("../db");

const router = express.Router();
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

function formatWhen(startsAt, endsAt) {
  if (!startsAt) return "Time to be announced";

  const start = new Date(startsAt);
  const dateOptions = { weekday: "long", month: "long", day: "numeric", year: "numeric" };
  const timeOptions = { hour: "numeric", minute: "2-digit" };
  const startLabel = `${start.toLocaleDateString("en-US", dateOptions)} at ${start.toLocaleTimeString("en-US", timeOptions)}`;
  if (!endsAt) return startLabel;

  const end = new Date(endsAt);
  const endTime = end.toLocaleTimeString("en-US", timeOptions);
  if (start.toDateString() === end.toDateString()) return `${startLabel}–${endTime}`;
  return `${startLabel} to ${end.toLocaleDateString("en-US", dateOptions)} at ${endTime}`;
}

function statusLabel(status) {
  if (status === "accepted") return "You're coming.";
  if (status === "declined") return "You're not coming.";
  return "You haven't responded yet.";
}

async function renderInvitation(res, token, { statusCode = 200, error = null, saved = false } = {}) {
  const invitation = TOKEN_PATTERN.test(token) ? await findInvitationByToken(token) : null;
  if (!invitation) {
    return res.status(404).render("rsvp", { invitation: null, token, whenLabel: "", statusText: "", error: null, saved: false, scheduleItems: [] });
  }

  const scheduleItems = await listScheduleItems(invitation.event_id, { attendeesOnly: true });

  res.status(statusCode).render("rsvp", {
    invitation,
    token,
    whenLabel: formatWhen(invitation.starts_at, invitation.ends_at),
    statusText: statusLabel(invitation.status),
    error,
    saved,
    scheduleItems
  });
}

router.get("/:token", async (req, res, next) => {
  try {
    await renderInvitation(res, req.params.token);
  } catch (error) {
    next(error);
  }
});

router.post("/:token", async (req, res, next) => {
  const token = req.params.token;
  const status = req.body?.status;

  try {
    if (!TOKEN_PATTERN.test(token) || !(await findInvitationByToken(token))) {
      return renderInvitation(res, token);
    }
    if (status !== "accepted" && status !== "declined") {
      return renderInvitation(res, token, { statusCode: 400, error: "Choose whether you are coming." });
    }

    const updated = await respondToInvitation(token, status);
    if (!updated) {
      return renderInvitation(res, token);
    }
    await renderInvitation(res, token, { saved: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
