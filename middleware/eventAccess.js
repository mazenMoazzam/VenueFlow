const { findAccessibleEvent } = require("../db");
const { isPositiveInteger } = require("../routes/validation");

async function requireEventAccess(req, res, next) {
  try {
    const event = isPositiveInteger(req.params.id)
      ? await findAccessibleEvent(req.params.id, req.user.id)
      : null;
    if (!event) {
      return res.status(404).send("Page not found");
    }

    res.locals.event = event;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = { requireEventAccess };
