const express = require("express");
const {
  isEventOwner,
  createFloormap,
  listFloormapsForUser,
  findFloormapForUser,
  updateFloormapForUser,
  deleteFloormapForUser,
  linkFloormapToEvent
} = require("../db");
const { isMissing, isPositiveInteger } = require("./validation");

const router = express.Router();

function isValidCanvasData(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

router.get("/", async (req, res, next) => {
  let isTemplate;
  if (req.query.template === "true") {
    isTemplate = true;
  } else if (req.query.template === "false") {
    isTemplate = false;
  }

  try {
    res.json(await listFloormapsForUser(req.user.id, { isTemplate }));
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Floormap not found"] });
  }

  try {
    const floormap = await findFloormapForUser(req.params.id, req.user.id);
    if (!floormap) {
      return res.status(404).json({ errors: ["Floormap not found"] });
    }

    res.json(floormap);
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  const input = req.body || {};
  const errors = [];
  const hasEventId = !isMissing(input.event_id);
  const isTemplate = Boolean(input.is_template);

  if (!isValidCanvasData(input.canvas_data)) {
    errors.push("Valid canvas data is required");
  }

  if (hasEventId && !isPositiveInteger(input.event_id)) {
    errors.push("Event ID must be a positive whole number");
  }

  if (hasEventId && isTemplate) {
    errors.push("Templates cannot be linked directly to an event");
  }

  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    if (hasEventId && !(await isEventOwner(input.event_id, req.user.id))) {
      return res.status(404).json({ errors: ["Event not found"] });
    }

    const floormap = await createFloormap({
      ownerUserId: req.user.id,
      name: input.name,
      isTemplate,
      canvasData: input.canvas_data
    });

    if (hasEventId) {
      await linkFloormapToEvent(input.event_id, floormap.id, req.user.id);
    }

    res.status(201).json(floormap);
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Floormap not found"] });
  }

  const input = req.body || {};
  const errors = [];
  const hasName = input.name !== undefined;
  const hasIsTemplate = typeof input.is_template === "boolean";
  const hasCanvasData = input.canvas_data !== undefined;

  if (!hasName && !hasIsTemplate && !hasCanvasData) {
    errors.push("At least one field to update is required");
  }

  if (hasCanvasData && !isValidCanvasData(input.canvas_data)) {
    errors.push("Canvas data must be a valid JSON object");
  }

  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const floormap = await updateFloormapForUser(req.params.id, req.user.id, {
      name: input.name,
      isTemplate: input.is_template,
      canvasData: input.canvas_data
    });

    if (!floormap) {
      return res.status(404).json({ errors: ["Floormap not found"] });
    }

    res.json(floormap);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Floormap not found"] });
  }

  try {
    const deleted = await deleteFloormapForUser(req.params.id, req.user.id);
    if (!deleted) {
      return res.status(404).json({ errors: ["Floormap not found"] });
    }

    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

module.exports = router;

