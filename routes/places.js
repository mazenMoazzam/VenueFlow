const express = require("express");

const router = express.Router();
const GEOAPIFY_API_URL = "https://api.geoapify.com/v1";
const GEOAPIFY_STATIC_MAP_URL = "https://maps.geoapify.com/v1/staticmap";
const MIN_QUERY_LENGTH = 3;
const MAX_QUERY_LENGTH = 200;
const AUTOCOMPLETE_LIMIT = "5";
const REQUEST_TIMEOUT_MS = 5000;
const MAP_RENDER_TIMEOUT_MS = 15000;
const MAP_ZOOM = "15";
const MAP_MARKER_STYLE = "color:#2f5d46;size:large;type:awesome";
const MAP_CACHE_SECONDS = 60 * 60 * 24;
const MAP_SIZES = {
  small: { width: "600", height: "240" },
  large: { width: "900", height: "560" }
};

function readQueryText(value) {
  return typeof value === "string" ? value.trim().slice(0, MAX_QUERY_LENGTH) : "";
}

async function fetchGeoapify(url, params, timeoutMs = REQUEST_TIMEOUT_MS) {
  const requestUrl = new URL(url);
  requestUrl.search = new URLSearchParams({ ...params, apiKey: process.env.GEOAPIFY_API_KEY });
  const response = await fetch(requestUrl, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`Geoapify responded with ${response.status}`);
  return response;
}

async function findCoordinates(location) {
  const response = await fetchGeoapify(`${GEOAPIFY_API_URL}/geocode/search`, {
    text: location,
    format: "json",
    limit: "1"
  });
  const { results = [] } = await response.json();
  return results[0] ? { lon: results[0].lon, lat: results[0].lat } : null;
}

router.use((_req, res, next) => {
  if (!process.env.GEOAPIFY_API_KEY) {
    return res.status(503).json({ error: "Address search is not configured" });
  }
  next();
});

router.get("/autocomplete", async (req, res) => {
  const text = readQueryText(req.query.text);
  if (text.length < MIN_QUERY_LENGTH) {
    return res.json([]);
  }

  try {
    const response = await fetchGeoapify(`${GEOAPIFY_API_URL}/geocode/autocomplete`, {
      text,
      format: "json",
      limit: AUTOCOMPLETE_LIMIT
    });
    const { results = [] } = await response.json();
    res.json([...new Set(results.map((result) => result.formatted).filter(Boolean))]);
  } catch (error) {
    console.error("Address search failed", error);
    res.status(502).json({ error: "Address search failed" });
  }
});

router.get("/map", async (req, res) => {
  const location = readQueryText(req.query.location);
  const size = MAP_SIZES[req.query.size] || MAP_SIZES.small;
  if (location.length < MIN_QUERY_LENGTH) {
    return res.status(400).json({ error: "Location is required" });
  }

  try {
    const coordinates = await findCoordinates(location);
    if (!coordinates) {
      return res.status(404).json({ error: "Location not found" });
    }

    const lonlat = `lonlat:${coordinates.lon},${coordinates.lat}`;
    const response = await fetchGeoapify(GEOAPIFY_STATIC_MAP_URL, {
      style: "osm-bright",
      ...size,
      center: lonlat,
      zoom: MAP_ZOOM,
      marker: `${lonlat};${MAP_MARKER_STYLE}`,
      scaleFactor: "2"
    }, MAP_RENDER_TIMEOUT_MS);

    res.set("Content-Type", response.headers.get("content-type") || "image/jpeg");
    res.set("Cache-Control", `private, max-age=${MAP_CACHE_SECONDS}`);
    res.send(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error("Map lookup failed", error);
    res.status(502).json({ error: "Map lookup failed" });
  }
});

module.exports = router;
