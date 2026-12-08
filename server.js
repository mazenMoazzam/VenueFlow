const express = require("express");
const path = require("path");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const emptyRouter = require("./routes/empty");
const eventsRouter = require("./routes/events");
const tasksRouter = require("./routes/tasks");
const floormapsRouter = require("./routes/floormaps");
const objectsRouter = require("./routes/objects");
const placesRouter = require("./routes/places");
const budgetRouter = require("./routes/budget");
const notesRouter = require("./routes/notes");
const scheduleRouter = require("./routes/schedule");
const eventPagesRouter = require("./routes/eventPages");
const authRouter = require("./routes/auth");
const rsvpRouter = require("./routes/rsvp");
const { requireAuth } = require("./middleware/auth");
const { pool, initializeDatabase, listEventsForUser, listTasksForUser, findEventForUser, findAccessibleEvent, findFloormapForUser } = require("./db");
const { isPositiveInteger } = require("./routes/validation");

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === "production";

if (IS_PRODUCTION && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be set in production");
}

if (IS_PRODUCTION) {
  app.set("trust proxy", 1);
}

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use(
  session({
    store: new PgSession({ pool, createTableIfMissing: true }),
    secret: process.env.SESSION_SECRET || "venueflow-dev-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: IS_PRODUCTION,
      maxAge: 1000 * 60 * 60 * 24 * 7
    }
  })
);
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "venueflow" });
});

app.use("/api/empty", emptyRouter);
app.use("/api/events", requireAuth, eventsRouter);
app.use("/api/tasks", requireAuth, tasksRouter);
app.use("/api/floormaps", requireAuth, floormapsRouter);
app.use("/api/objects", requireAuth, objectsRouter);
app.use("/api/places", requireAuth, placesRouter);
app.use("/api/budget", requireAuth, budgetRouter);
app.use("/api/notes", requireAuth, notesRouter);
app.use("/api/schedule", requireAuth, scheduleRouter);
app.use("/", authRouter);
app.use("/events", requireAuth, eventPagesRouter);
app.use("/rsvp", rsvpRouter);

app.get("/", requireAuth, async (req, res, next) => {
  try {
    const [events, tasks] = await Promise.all([
      listEventsForUser(req.user.id),
      listTasksForUser(req.user.id)
    ]);
    res.render("planner", { events, tasks });
  } catch (error) {
    next(error);
  }
});

app.get("/floormap", requireAuth, async (req, res, next) => {
  try {
    let event = null;
    let initialEventId = null;
    let initialFloormapId = isPositiveInteger(req.query.id) ? Number(req.query.id) : null;

    if (isPositiveInteger(req.query.eventId)) {
      event = await findAccessibleEvent(req.query.eventId, req.user.id);
      if (!event) {
        return res.status(404).send("Event not found or you do not have access.");
      }
      if (!event.can_edit) {
        return res.redirect(`/events/${event.id}`);
      }
      initialEventId = event.id;
      if (!initialFloormapId && event.floorplan_id) {
        initialFloormapId = event.floorplan_id;
      }
    }

    res.render("floormap", { event, initialEventId, initialFloormapId, canEdit: true });
  } catch (error) {
    next(error);
  }
});

app.get("/floormap/export", requireAuth, async (req, res, next) => {
  try {
    let event = null;
    let initialEventId = null;
    let initialFloormapId = isPositiveInteger(req.query.id) ? Number(req.query.id) : null;

    if (isPositiveInteger(req.query.eventId)) {
      event = await findAccessibleEvent(req.query.eventId, req.user.id);
      if (!event) {
        return res.status(404).send("Event not found or you do not have access.");
      }
      initialEventId = event.id;
      if (!initialFloormapId && event.floorplan_id) {
        initialFloormapId = event.floorplan_id;
      }
    }

    res.render("floormap-export", {
      event,
      floormap: null,
      initialEventId,
      initialFloormapId,
      isShareView: false
    });
  } catch (error) {
    next(error);
  }
});

app.get("/events/:id/share", requireAuth, async (req, res, next) => {
  try {
    const event = isPositiveInteger(req.params.id)
      ? await findAccessibleEvent(req.params.id, req.user.id)
      : null;
    if (!event) {
      return res.status(404).send("Event not found or you do not have access.");
    }

    const floormap = event.floorplan_id
      ? await findFloormapForUser(event.floorplan_id, req.user.id)
      : null;

    res.render("floormap-export", {
      event,
      floormap,
      initialEventId: event.id,
      initialFloormapId: floormap ? floormap.id : null,
      isShareView: true
    });
  } catch (error) {
    next(error);
  }
});
app.use((_req, res) => {
  res.status(404).send("Page not found");
});

async function start() {
  try {
    await initializeDatabase();
    app.listen(PORT, () => {
      console.log(`VenueFlow is running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Unable to initialize the database", error);
    process.exitCode = 1;
  }
}

start();
