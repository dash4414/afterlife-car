// NHTSA free APIs: vPIC (VIN decode), Recalls, Complaints. No key needed.
const VPIC = "https://vpic.nhtsa.dot.gov/api/vehicles";
const API = "https://api.nhtsa.gov";

async function getJson(url, timeoutMs = 12000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`NHTSA responded ${res.status}`);
  return res.json();
}

// North American VIN check digit (position 9). Returns {valid, reason}.
export function validateVin(raw) {
  const vin = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (vin.length !== 17) return { vin, valid: false, reason: `VIN must be 17 characters (got ${vin.length}).` };
  if (/[IOQ]/.test(vin)) return { vin, valid: false, reason: "VINs never contain I, O or Q." };
  const map = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
  const weights = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const c = vin[i];
    sum += (/\d/.test(c) ? Number(c) : map[c]) * weights[i];
  }
  const check = sum % 11 === 10 ? "X" : String(sum % 11);
  if (check !== vin[8]) {
    return { vin, valid: false, checkDigitMismatch: true, reason: `Check digit is ${vin[8]} but should be ${check}. Typo, or a non-North-American VIN.` };
  }
  return { vin, valid: true };
}

const clean = (v) => (v && v !== "Not Applicable" && v !== "0" ? String(v).trim() : null);

async function decodeVin(vin) {
  const data = await getJson(`${VPIC}/decodevinvalues/${encodeURIComponent(vin)}?format=json`);
  const r = data.Results?.[0] ?? {};
  return {
    make: clean(r.Make),
    model: clean(r.Model),
    year: clean(r.ModelYear) ? Number(r.ModelYear) : null,
    trim: clean(r.Trim) || clean(r.Series),
    series: clean(r.Series),
    bodyClass: clean(r.BodyClass),
    engine: [clean(r.DisplacementL) && `${Number(r.DisplacementL).toFixed(1)}L`, clean(r.EngineCylinders) && `${r.EngineCylinders}-cyl`, clean(r.EngineModel)]
      .filter(Boolean).join(" ") || null,
    fuel: clean(r.FuelTypePrimary),
    drive: clean(r.DriveType),
    transmission: clean(r.TransmissionStyle),
    plantCountry: clean(r.PlantCountry),
    manufacturer: clean(r.Manufacturer),
    errorCode: r.ErrorCode ?? null,
    errorText: r.ErrorCode && r.ErrorCode !== "0" ? r.ErrorText : null,
  };
}

async function recalls(make, model, year) {
  const q = new URLSearchParams({ make, model, modelYear: String(year) });
  const data = await getJson(`${API}/recalls/recallsByVehicle?${q}`);
  return (data.results ?? []).map((r) => ({
    campaign: r.NHTSACampaignNumber,
    date: r.ReportReceivedDate,
    component: r.Component,
    summary: r.Summary,
    consequence: r.Consequence,
    remedy: r.Remedy,
  }));
}

async function complaints(make, model, year) {
  const q = new URLSearchParams({ make, model, modelYear: String(year) });
  const data = await getJson(`${API}/complaints/complaintsByVehicle?${q}`);
  const results = data.results ?? [];
  const byComponent = new Map();
  for (const c of results) {
    for (const comp of String(c.components || "UNKNOWN").split(",").map((s) => s.trim()).filter(Boolean)) {
      const entry = byComponent.get(comp) ?? { component: comp, count: 0, crashes: 0, fires: 0, samples: [] };
      entry.count++;
      if (c.crash) entry.crashes++;
      if (c.fire) entry.fires++;
      if (entry.samples.length < 2 && c.summary) entry.samples.push(String(c.summary).slice(0, 280));
      byComponent.set(comp, entry);
    }
  }
  return {
    total: results.length,
    topComponents: [...byComponent.values()].sort((a, b) => b.count - a.count).slice(0, 8),
  };
}

// Returns everything we can learn from NHTSA. Each part fails independently.
export async function lookupVehicleData({ vin, year, make, model }) {
  const out = { vin: null, decoded: null, recalls: null, complaints: null, errors: [], source: "NHTSA (U.S. DOT)" };

  if (vin) {
    out.vin = validateVin(vin);
    if (out.vin.vin.length === 17) {
      try {
        out.decoded = await decodeVin(out.vin.vin);
      } catch (e) {
        out.errors.push(`VIN decode failed: ${e.message}`);
      }
    }
  }

  // Prefer decoded values: they come from the manufacturer's VIN data, not the ad.
  const y = out.decoded?.year || year;
  const mk = out.decoded?.make || make;
  const md = out.decoded?.model || model;
  out.lookup = { year: y || null, make: mk || null, model: md || null };

  if (y && mk && md) {
    const [r, c] = await Promise.allSettled([recalls(mk, md, y), complaints(mk, md, y)]);
    if (r.status === "fulfilled") out.recalls = r.value;
    else out.errors.push(`Recall lookup failed: ${r.reason.message}`);
    if (c.status === "fulfilled") out.complaints = c.value;
    else out.errors.push(`Complaint lookup failed: ${c.reason.message}`);
  } else {
    out.errors.push("Need year, make and model (or a VIN) to check recalls.");
  }
  return out;
}
