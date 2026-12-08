const express = require("express");
const { listEventMembers, listEventInvitations, listTasksForUser, listScheduleItems } = require("../db");
const { requireEventAccess } = require("../middleware/eventAccess");

const router = express.Router();

function renderEventView(view) {
  return (_req, res) => res.render(view);
}

router.get("/:id", requireEventAccess, async (req, res, next) => {
  try {
    const { event } = res.locals;
    const [members, invitations, tasks, scheduleItems] = await Promise.all([
      listEventMembers(event.id, req.user.id),
      listEventInvitations(event.id, req.user.id),
      listTasksForUser(req.user.id),
      listScheduleItems(event.id)
    ]);

    res.render("event", {
      members,
      scheduleItems,
      invitations: invitations || [],
      tasks: tasks.filter((task) => String(task.event_id) === String(event.id))
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id/budget", requireEventAccess, renderEventView("budget"));
router.get("/:id/notes", requireEventAccess, renderEventView("notes"));
router.get("/:id/schedule", requireEventAccess, renderEventView("schedule"));

module.exports = router;
