const express = require("express");

const router = express.Router();
const GEOAPIFY_AUTOCOMPLETE_URL = "https://api.geoapify.com/v1/geocode/autocomplete";
const MIN_QUERY_LENGTH = 3;
const MAX_QUERY_LENGTH = 200;
const RESULT_LIMIT = "5";
const REQUEST_TIMEOUT_MS = 5000;

router.get("/autocomplete", async (req, res) => {
  const apiKey = process.env.GEOAPIFY_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "Address search is not configured" });
  }

  const text = typeof req.query.text === "string" ? req.query.text.trim().slice(0, MAX_QUERY_LENGTH) : "";
  if (text.length < MIN_QUERY_LENGTH) {
    return res.json([]);
  }

  try {
    const url = new URL(GEOAPIFY_AUTOCOMPLETE_URL);
    url.search = new URLSearchParams({ text, format: "json", limit: RESULT_LIMIT, apiKey });
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Geoapify responded with ${response.status}`);

    const { results = [] } = await response.json();
    res.json([...new Set(results.map((result) => result.formatted).filter(Boolean))]);
  } catch (error) {
    console.error("Address search failed", error);
    res.status(502).json({ error: "Address search failed" });
  }
});

module.exports = router;
