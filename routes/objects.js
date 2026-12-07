const express = require("express");
const {
  findFloormapForUser,
  createCustomObject,
  listCustomObjectsForUser,
  listFloormapObjects,
  linkObjectToFloormap,
  unlinkObjectFromFloormap,
  deleteCustomObjectForUser
} = require("../db");
const { isMissing, isPositiveInteger, isNonNegativeNumber } = require("./validation");

const router = express.Router();

const VALID_SHAPE_TYPES = new Set(["polygon", "circle", "group"]);

function isPositiveNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0;
}

router.get("/", async (req, res, next) => {
  try {
    if (!isMissing(req.query.floormapId)) {
      if (!isPositiveInteger(req.query.floormapId)) {
        return res.status(404).json({ errors: ["Floormap not found"] });
      }
      const floormap = await findFloormapForUser(req.query.floormapId, req.user.id);
      if (!floormap) {
        return res.status(404).json({ errors: ["Floormap not found"] });
      }
      return res.json(await listFloormapObjects(req.query.floormapId, req.user.id));
    }

    res.json(await listCustomObjectsForUser(req.user.id));
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  const input = req.body || {};
  const errors = [];
  const hasFloormapId = !isMissing(input.floormap_id);

  if (!VALID_SHAPE_TYPES.has(input.shape_type)) {
    errors.push("Shape type must be polygon, circle, or group");
  }

  if (input.shape_type === "group" && (!input.group_data || typeof input.group_data !== "object" || Array.isArray(input.group_data))) {
    errors.push("Group data is required for group presets");
  }

  if (!isPositiveNumber(input.width) || !isPositiveNumber(input.height)) {
    errors.push("Width and height must be positive numbers");
  }

  if (hasFloormapId && !isPositiveInteger(input.floormap_id)) {
    errors.push("Floormap ID must be a positive whole number");
  }

  if (!isMissing(input.rotation) && !Number.isFinite(Number(input.rotation))) {
    errors.push("Rotation must be a valid number");
  }

  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    if (hasFloormapId) {
      const floormap = await findFloormapForUser(input.floormap_id, req.user.id);
      if (!floormap) {
        return res.status(404).json({ errors: ["Floormap not found"] });
      }
    }

    const created = await createCustomObject({
      ownerUserId: req.user.id,
      name: input.name,
      shapeType: input.shape_type,
      width: input.width,
      height: input.height,
      sides: input.sides,
      ratioLocked: input.ratio_locked !== false,
      rotation: isMissing(input.rotation) ? 0 : input.rotation,
      groupData: input.shape_type === "group" ? input.group_data : null
    });

    if (hasFloormapId) {
      await linkObjectToFloormap(input.floormap_id, created.id, req.user.id);
    }

    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

router.post("/:id/import", async (req, res, next) => {
  const { floormap_id: floormapId } = req.body || {};

  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Object not found"] });
  }

  if (!isPositiveInteger(floormapId)) {
    return res.status(400).json({ errors: ["A valid floormap_id is required"] });
  }

  try {
    const linked = await linkObjectToFloormap(floormapId, req.params.id, req.user.id);
    if (!linked) {
      return res.status(404).json({ errors: ["Floormap or object not found"] });
    }

    res.status(201).json({ floormap_id: Number(floormapId), object_id: Number(req.params.id) });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Object not found"] });
  }

  try {
    if (!isMissing(req.query.floormapId)) {
      if (!isPositiveInteger(req.query.floormapId)) {
        return res.status(404).json({ errors: ["Floormap not found"] });
      }
      const unlinked = await unlinkObjectFromFloormap(req.query.floormapId, req.params.id, req.user.id);
      if (!unlinked) {
        return res.status(404).json({ errors: ["Object not found in floormap"] });
      }
      return res.sendStatus(204);
    }

    const deleted = await deleteCustomObjectForUser(req.params.id, req.user.id);
    if (!deleted) {
      return res.status(404).json({ errors: ["Object not found"] });
    }

    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

module.exports = router;

