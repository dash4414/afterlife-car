// Second Gear — used vehicle purchasing assistant.
// Express server: serves the web app, proxies NHTSA (vPIC, recalls, complaints) and calls Claude.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { claudeConfigured, extractListing, analyzeVehicle } from "./lib/claude.js";
import { lookupVehicleData } from "./lib/nhtsa.js";
import { ruleBasedFlags, computeAfterlife, priceFlag } from "./lib/rules.js";
import { mockExtract, mockAnalysis } from "./lib/mock.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "40mb" }));
app.use(express.static(path.join(here, "public")));

const DEMO = !claudeConfigured() || process.env.DEMO_MODE === "1";

app.get("/api/status", (_req, res) => {
  res.json({ demo: DEMO, model: DEMO ? null : "claude-sonnet-5-5" });
});

// 1. Listing intake: pasted text and/or screenshots -> structured fields.
app.post("/api/extract", async (req, res) => {
  const { text = "", images = [] } = req.body ?? {};
  if (!text.trim() && images.length === 0) {
    return res.status(400).json({ error: "Paste the listing text or add at least one screenshot." });
  }
  try {
    const listing = DEMO ? mockExtract(text) : await extractListing({ text, images });
    res.json({ listing, demo: DEMO });
  } catch (err) {
    sendError(res, err);
  }
});

// VIN decode + recalls + complaints (works without a VIN using year/make/model).
app.post("/api/vehicle-data", async (req, res) => {
  try {
    res.json(await lookupVehicleData(req.body ?? {}));
  } catch (err) {
    sendError(res, err);
  }
});

// Full report: verdict, checklist, parts value, flags, negotiation script, Afterlife Score.
app.post("/api/analyze", async (req, res) => {
  const { listing, vehicleData, photos = [], notes = "", region = "Canada" } = req.body ?? {};
  if (!listing) return res.status(400).json({ error: "Missing listing details." });
  try {
    const rules = ruleBasedFlags({ listing, vehicleData });
    const report = DEMO
      ? mockAnalysis(listing)
      : await analyzeVehicle({ listing, vehicleData, photos, notes, region, ruleFlags: rules });
    // Merge deterministic flags the model did not already raise.
    const seen = new Set(report.scamFlags.map((f) => f.flag.toLowerCase()));
    const pf = priceFlag(listing.askingPrice, report.fairPrice);
    if (pf) rules.push(pf);
    for (const f of rules) if (!seen.has(f.flag.toLowerCase())) report.scamFlags.push(f);
    report.afterlife = computeAfterlife(listing.askingPrice, report.parts);
    res.json({ report, demo: DEMO });
  } catch (err) {
    sendError(res, err);
  }
});

function sendError(res, err) {
  console.error(err);
  const status = err.status && err.status < 600 ? err.status : 500;
  res.status(status).json({ error: err.userMessage || err.message || "Something went wrong." });
}

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Second Gear running at http://localhost:${port}`);
  if (DEMO) console.log("No ANTHROPIC_API_KEY found: running in DEMO mode with sample AI output.");
});
