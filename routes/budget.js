const express = require("express");
const {
  findAccessibleEvent,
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
  deleteBudgetItemForUser
} = require("../db");
const { isMissing, isBlank, isValidDate, isPositiveInteger, isNonNegativeNumber } = require("./validation");

const router = express.Router();
const ITEM_KINDS = new Set(["expense", "revenue"]);
const MAX_NAME_LENGTH = 80;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validateScenarioName(name) {
  if (isBlank(name)) return ["Scenario name is required"];
  if (name.trim().length > MAX_NAME_LENGTH) return [`Scenario name must be ${MAX_NAME_LENGTH} characters or fewer`];
  return [];
}

function validateItemInput(input) {
  const errors = [];

  if (!ITEM_KINDS.has(input.kind)) {
    errors.push("Type must be expense or revenue");
  }

  if (isBlank(input.category)) {
    errors.push("Category is required");
  }

  if (!isMissing(input.projected_amount) && !isNonNegativeNumber(input.projected_amount)) {
    errors.push("Projected amount must be zero or more");
  }

  if (!isMissing(input.actual_amount) && !isNonNegativeNumber(input.actual_amount)) {
    errors.push("Actual amount must be zero or more");
  }

  if (!isMissing(input.item_date) && !(DATE_PATTERN.test(input.item_date) && isValidDate(input.item_date))) {
    errors.push("Date must be a valid date");
  }

  if (!isMissing(input.per_person) && typeof input.per_person !== "boolean") {
    errors.push("Per person must be true or false");
  }

  return errors;
}

async function sendBudget(res, event) {
  const [scenarios, items] = await Promise.all([
    listBudgetScenarios(event.id),
    listBudgetItemsForEvent(event.id)
  ]);

  res.json({
    event: {
      id: event.id,
      name: event.name,
      budget: event.budget,
      currency: event.currency,
      expected_attendees: event.expected_attendees,
      is_owner: event.is_owner,
      role: event.role,
      can_edit: event.can_edit
    },
    scenarios,
    items
  });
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

    await ensureDefaultBudgetScenario(event.id, req.user.id);
    await sendBudget(res, event);
  } catch (error) {
    next(error);
  }
});

router.post("/events/:eventId/scenarios", async (req, res, next) => {
  if (!isPositiveInteger(req.params.eventId)) {
    return res.status(404).json({ errors: ["Event not found"] });
  }

  const input = req.body || {};
  const errors = validateScenarioName(input.name);
  if (!isMissing(input.copy_from_scenario_id) && !isPositiveInteger(input.copy_from_scenario_id)) {
    errors.push("Choose a valid scenario to copy");
  }
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const event = await findAccessibleEvent(req.params.eventId, req.user.id);
    if (!event) {
      return res.status(404).json({ errors: ["Event not found"] });
    }
    if (!event.can_edit) {
      return res.status(403).json({ errors: ["Viewers cannot edit this budget"] });
    }

    const scenario = await createBudgetScenario({
      eventId: event.id,
      name: input.name,
      userId: req.user.id,
      copyFromScenarioId: isMissing(input.copy_from_scenario_id) ? null : Number(input.copy_from_scenario_id)
    });
    res.status(201).json(scenario);
  } catch (error) {
    next(error);
  }
});

router.patch("/scenarios/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Scenario not found"] });
  }

  const errors = validateScenarioName((req.body || {}).name);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    if (!(await findBudgetScenarioForUser(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Scenario not found"] });
    }

    res.json(await renameBudgetScenario(req.params.id, req.body.name));
  } catch (error) {
    next(error);
  }
});

const ATTENDANCE_FIELDS = [
  ["worst_attendance", "Worst case"],
  ["expected_attendance", "Expected"],
  ["best_attendance", "Best case"]
];

function isWholeNumber(value) {
  return isNonNegativeNumber(value) && Number.isInteger(Number(value));
}

router.patch("/scenarios/:id/attendance", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Scenario not found"] });
  }

  const input = req.body || {};
  const errors = [];
  for (const [field, label] of ATTENDANCE_FIELDS) {
    if (!isMissing(input[field]) && !isWholeNumber(input[field])) {
      errors.push(`${label} attendance must be a whole number, zero or more`);
    }
  }

  if (errors.length === 0) {
    const [worst, expected, best] = ATTENDANCE_FIELDS.map(([field]) => (isMissing(input[field]) ? null : Number(input[field])));
    if (worst !== null && expected !== null && worst > expected) {
      errors.push("Worst case can't be more than expected");
    }
    if (best !== null && expected !== null && best < expected) {
      errors.push("Best case can't be less than expected");
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    if (!(await findBudgetScenarioForUser(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Scenario not found"] });
    }

    res.json(await updateBudgetScenarioAttendance(req.params.id, {
      worst: input.worst_attendance,
      expected: input.expected_attendance,
      best: input.best_attendance
    }));
  } catch (error) {
    next(error);
  }
});

router.delete("/scenarios/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Scenario not found"] });
  }

  try {
    if (!(await findBudgetScenarioForUser(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Scenario not found"] });
    }

    if (!(await deleteBudgetScenario(req.params.id))) {
      return res.status(400).json({ errors: ["An event needs at least one budget scenario"] });
    }

    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

router.post("/scenarios/:id/items", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Scenario not found"] });
  }

  const input = req.body || {};
  const errors = validateItemInput(input);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    if (!(await findBudgetScenarioForUser(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Scenario not found"] });
    }

    res.status(201).json(await createBudgetItem(req.params.id, input, req.user.id));
  } catch (error) {
    next(error);
  }
});

router.patch("/items/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Budget item not found"] });
  }

  const input = req.body || {};
  const errors = validateItemInput(input);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }

  try {
    const item = await updateBudgetItemForUser(req.params.id, req.user.id, input);
    if (!item) {
      return res.status(404).json({ errors: ["Budget item not found"] });
    }

    res.json(item);
  } catch (error) {
    next(error);
  }
});

router.delete("/items/:id", async (req, res, next) => {
  if (!isPositiveInteger(req.params.id)) {
    return res.status(404).json({ errors: ["Budget item not found"] });
  }

  try {
    if (!(await deleteBudgetItemForUser(req.params.id, req.user.id))) {
      return res.status(404).json({ errors: ["Budget item not found"] });
    }

    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
