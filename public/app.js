// Second Gear front end: listing intake -> guided capture -> report.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const state = {
  demo: false,
  screenshots: [], // data URLs of listing screenshots
  listing: null,
  vehicleData: null,
  captures: {}, // slotId -> [{dataUrl, label, frameOf}]
  sentPhotos: [],
  report: null,
};

const SAMPLE_LISTING = `2013 Ford Escape SE 4WD - $7,900
168,000 km · Automatic · Gasoline · Mississauga, ON

Selling my 2013 Escape SE 4x4 with the 1.6 EcoBoost. Runs perfect, no rust, accident-free. New brakes last fall. Heated seats, Bluetooth, backup camera. Winter tires included on rims.

Lots of interest so first come first serve. Can hold it for you with a $500 e-transfer deposit. Selling as-is.
VIN: 1FMCU9GX1DUC48213

Seller: Mike R. · 4 other vehicles listed`;

// ---------- Guided capture slots ----------
const ICONS = {
  car: '<path d="M3 15l2-5.5A2 2 0 0 1 6.9 8h10.2a2 2 0 0 1 1.9 1.5L21 15v3H3z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="7.5" cy="18" r="1.8" fill="currentColor"/><circle cx="16.5" cy="18" r="1.8" fill="currentColor"/>',
  tire: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5" stroke="currentColor" stroke-width="1.4"/>',
  engine: '<path d="M4 10h2V8h4V6h5v2h3l2 3v5h-2v2h-9l-2-2H4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  seat: '<path d="M8 4h4l1 9h5l1 4H9z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 17l-1 3M17 17l1 3" stroke="currentColor" stroke-width="1.6"/>',
  dash: '<path d="M3 15a9 9 0 0 1 18 0" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 15l4-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="15" r="1.5" fill="currentColor"/>',
  odo: '<rect x="3" y="8" width="18" height="8" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 11v2M10 11v2M13 11v2M16 11v2" stroke="currentColor" stroke-width="1.6"/>',
  under: '<path d="M3 8h18M5 8v8h14V8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 12h8M7 16v3M17 16v3" stroke="currentColor" stroke-width="1.6"/>',
  vin: '<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6 10h12M6 14h8" stroke="currentColor" stroke-width="1.6"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M16 10l5-3v10l-5-3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
};
const SLOTS = [
  { id: "front", label: "Exterior: front", icon: "car", tip: "Straight on, whole car in frame. Look for mismatched paint and panel gaps." },
  { id: "rear", label: "Exterior: rear", icon: "car", tip: "Include the badge and trim level. Wrong trim badges are a common tell." },
  { id: "driver", label: "Exterior: driver side", icon: "car", tip: "Crouch low to show rocker panels and wheel arches, where rust starts." },
  { id: "passenger", label: "Exterior: passenger side", icon: "car", tip: "Same low angle. Get a close-up of any bubbles or scrapes." },
  { id: "tires", label: "Tires & brakes", icon: "tire", tip: "Each tire's tread up close, plus the rotor through the wheel spokes." },
  { id: "engine", label: "Engine bay", icon: "engine", tip: "Hood open, engine off. Coolant reservoir, oil cap underside, any leaks." },
  { id: "interior", label: "Interior", icon: "seat", tip: "Driver seat bolster, steering wheel, pedals and shifter show true wear." },
  { id: "dash", label: "Dash: warning lights", icon: "dash", tip: "Key on, engine off (all lights should glow), then again with it running." },
  { id: "odometer", label: "Odometer", icon: "odo", tip: "Clear shot of the km reading to compare with the ad." },
  { id: "under", label: "Undercarriage", icon: "under", tip: "Phone under the sills and behind each wheel: frame, subframe, brake lines." },
  { id: "vinplate", label: "VIN plate", icon: "vin", tip: "Dash plate through the windshield and the driver door-jamb sticker." },
  { id: "video", label: "Cold start / walkaround video", icon: "video", tip: "Start it cold with the hood open. Listen for ticks and watch for smoke." },
];

// ---------- Utilities ----------
function toast(msg, isError = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast" + (isError ? " error" : "");
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), isError ? 6000 : 3000);
}
const money = (n, cur = state.listing?.currency || "CAD") =>
  n == null || Number.isNaN(Number(n)) ? "—" : new Intl.NumberFormat("en-CA", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

async function api(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't read that image."));
    img.src = src;
  });
}
function drawToJpeg(source, w, h, max = 1568) {
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}
async function imageFileToDataUrl(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return drawToJpeg(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}
// Claude reads images, not video, so pull evenly spaced frames from each clip.
async function videoFileToFrames(file, count = 4) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  try {
    await new Promise((res, rej) => {
      video.onloadedmetadata = res;
      video.onerror = () => rej(new Error("Couldn't read that video format."));
    });
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const frames = [];
    for (let i = 0; i < count; i++) {
      const t = dur * ((i + 0.5) / count);
      await new Promise((res) => {
        video.onseeked = res;
        video.currentTime = Math.min(t, dur - 0.05);
      });
      frames.push({ dataUrl: drawToJpeg(video, video.videoWidth, video.videoHeight, 1280), frameOf: `${t.toFixed(1)}s` });
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- Navigation ----------
function goto(step) {
  for (const n of [1, 2, 3]) $(`#step${n}`).hidden = n !== step;
  $$(".step").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.step) === step));
  if (step >= 2) $('.step[data-step="2"]').disabled = false;
  if (step === 3) $('.step[data-step="3"]').disabled = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$$(".step").forEach((b) => b.addEventListener("click", () => !b.disabled && goto(Number(b.dataset.step))));
$$("[data-goto]").forEach((b) => b.addEventListener("click", () => goto(Number(b.dataset.goto))));

// ---------- Step 1: listing intake ----------
const shotInput = $("#shotInput");
const shotDrop = $("#shotDrop");
shotDrop.addEventListener("click", () => shotInput.click());
shotDrop.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), shotInput.click()));
shotInput.addEventListener("change", () => addScreenshots(shotInput.files).then(() => (shotInput.value = "")));
shotDrop.addEventListener("dragover", (e) => { e.preventDefault(); shotDrop.classList.add("drag"); });
shotDrop.addEventListener("dragleave", () => shotDrop.classList.remove("drag"));
shotDrop.addEventListener("drop", (e) => { e.preventDefault(); shotDrop.classList.remove("drag"); addScreenshots(e.dataTransfer.files); });
document.addEventListener("paste", (e) => {
  if ($("#step1").hidden) return;
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
  if (files.length) { e.preventDefault(); addScreenshots(files); }
});

async function addScreenshots(files) {
  for (const f of [...files].filter((f) => f.type.startsWith("image/"))) {
    if (state.screenshots.length >= 10) { toast("Up to 10 screenshots."); break; }
    try { state.screenshots.push(await imageFileToDataUrl(f)); } catch (e) { toast(e.message, true); }
  }
  renderScreenshotThumbs();
}
function renderScreenshotThumbs() {
  $("#shotThumbs").innerHTML = state.screenshots
    .map((src, i) => `<div class="thumb"><img src="${src}" alt="Listing screenshot ${i + 1}"><button data-i="${i}" aria-label="Remove">×</button></div>`)
    .join("");
  $$("#shotThumbs button").forEach((b) => b.addEventListener("click", () => { state.screenshots.splice(Number(b.dataset.i), 1); renderScreenshotThumbs(); }));
}

$("#sampleBtn").addEventListener("click", () => {
  $("#listingText").value = SAMPLE_LISTING;
  $("#vinInput").value = "";
  toast("Sample listing loaded. Hit “Read listing”.");
});

$("#extractBtn").addEventListener("click", async () => {
  const btn = $("#extractBtn");
  const text = $("#listingText").value;
  if (!text.trim() && !state.screenshots.length) return toast("Paste the listing text or add a screenshot first.", true);
  btn.disabled = true;
  btn.textContent = state.screenshots.length ? "Reading screenshots…" : "Reading listing…";
  try {
    const { listing } = await api("/api/extract", { text, images: state.screenshots });
    const manualVin = $("#vinInput").value.trim();
    if (manualVin) listing.vin = manualVin.toUpperCase();
    state.listing = listing;
    fillListingForm(listing);
    await checkVehicleData();
  } catch (e) {
    toast(e.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Read listing";
  }
});

function fillListingForm(l) {
  const f = $("#listingForm");
  for (const el of f.elements) if (el.name) el.value = l[el.name] ?? "";
  f.hidden = false;
  $("#listingEmpty").hidden = true;
  const badge = $("#extractBadge");
  badge.hidden = false;
  badge.className = "chip " + (state.demo ? "fair" : "good");
  badge.textContent = state.demo ? "Demo extraction" : "Read by AI vision";
  const claims = [...(l.claims || []).map((c) => `<span class="chip info">Claims: ${esc(c)}</span>`), ...(l.disclosedIssues || []).map((c) => `<span class="chip fair">Admits: ${esc(c)}</span>`)];
  $("#claimsBox").innerHTML = claims.join("");
  $("#claimsBox").hidden = !claims.length;
  $("#extractNotes").textContent = l.extractionNotes || "";
  $("#extractNotes").hidden = !l.extractionNotes;
  $("#toInspectRow").hidden = false;
}

function readListingForm() {
  const f = $("#listingForm");
  const out = { ...state.listing };
  for (const el of f.elements) {
    if (!el.name) continue;
    const v = el.value.trim();
    out[el.name] = el.type === "number" ? (v === "" ? null : Number(v)) : v || null;
  }
  if (out.vin) out.vin = out.vin.toUpperCase();
  state.listing = out;
  return out;
}

async function checkVehicleData() {
  const l = readListingForm();
  const box = $("#vehicleData");
  box.hidden = false;
  box.innerHTML = `<div class="vd-head"><h3>NHTSA check</h3><span class="chip">Looking up…</span></div>`;
  try {
    state.vehicleData = await api("/api/vehicle-data", { vin: l.vin, year: l.year, make: l.make, model: l.model });
    renderVehicleData(state.vehicleData, l);
  } catch (e) {
    box.innerHTML = `<div class="mini-alert warn">NHTSA lookup failed: ${esc(e.message)}</div>`;
  }
}
$("#recheckBtn").addEventListener("click", checkVehicleData);
$("#toInspectBtn").addEventListener("click", () => { readListingForm(); renderCapture(); goto(2); });

function renderVehicleData(vd, l) {
  const parts = [`<div class="vd-head"><h3>NHTSA check <span class="chip info">Live U.S. DOT data</span></h3></div>`];
  if (vd.vin) {
    parts.push(vd.vin.valid
      ? `<div class="mini-alert ok">VIN ${esc(vd.vin.vin)} passes the check-digit test.</div>`
      : `<div class="mini-alert bad">VIN problem: ${esc(vd.vin.reason)}</div>`);
  } else {
    parts.push(`<div class="mini-alert warn">No VIN yet. Ask the seller for it: it unlocks the decode and is your strongest evidence.</div>`);
  }
  const d = vd.decoded;
  if (d) {
    const specs = [["Year", d.year], ["Make", d.make], ["Model", d.model], ["Trim / series", d.trim], ["Body", d.bodyClass], ["Engine", d.engine], ["Drive", d.drive], ["Fuel", d.fuel], ["Built in", d.plantCountry]]
      .filter(([, v]) => v);
    parts.push(`<div class="spec-list">${specs.map(([k, v]) => `<div class="spec"><small>${k}</small><b>${esc(v)}</b></div>`).join("")}</div>`);
    const mism = [];
    if (d.year && l.year && Number(d.year) !== Number(l.year)) mism.push(`year (${d.year} vs ad ${l.year})`);
    if (d.model && l.model && !d.model.toLowerCase().includes(String(l.model).toLowerCase()) && !String(l.model).toLowerCase().includes(d.model.toLowerCase())) mism.push(`model (${d.model} vs ad ${l.model})`);
    if (mism.length) parts.push(`<div class="mini-alert bad">VIN doesn't match the ad: ${esc(mism.join(", "))}.</div>`);
    if (d.errorText) parts.push(`<p class="fineprint">Decoder note: ${esc(d.errorText)}</p>`);
  }
  if (vd.recalls) {
    parts.push(vd.recalls.length
      ? `<div class="mini-alert bad"><b>${vd.recalls.length} recall${vd.recalls.length > 1 ? "s" : ""}</b> on file for the ${esc(vd.lookup.year)} ${esc(vd.lookup.make)} ${esc(vd.lookup.model)}. Ask for proof they were done.</div>`
      : `<div class="mini-alert ok">No recalls on file for the ${esc(vd.lookup.year)} ${esc(vd.lookup.make)} ${esc(vd.lookup.model)}.</div>`);
  }
  if (vd.complaints?.total) parts.push(`<p class="fineprint">${vd.complaints.total.toLocaleString()} owner complaints filed with NHTSA. Top area: ${esc(vd.complaints.topComponents[0]?.component)}.</p>`);
  for (const err of vd.errors || []) parts.push(`<p class="fineprint">${esc(err)}</p>`);
  $("#vehicleData").innerHTML = parts.join("");
}

// ---------- Step 2: guided capture ----------
function renderCapture() {
  $("#captureGrid").innerHTML = SLOTS.map((s) => `
    <div class="shot" id="slot-${s.id}">
      <div class="shot-head"><div class="shot-icon"><svg viewBox="0 0 24 24">${ICONS[s.icon]}</svg></div><h3>${s.label}</h3></div>
      <p>${s.tip}</p>
      <div class="thumbs"></div>
      <div class="shot-actions">
        <label class="btn small primary">Camera<input type="file" accept="image/*,video/*" capture="environment" hidden data-slot="${s.id}"></label>
        <label class="btn small">Upload<input type="file" accept="image/*,video/*" multiple hidden data-slot="${s.id}"></label>
      </div>
    </div>`).join("");
  $$("#captureGrid input[type=file]").forEach((inp) => inp.addEventListener("change", async () => {
    await addCaptures(inp.dataset.slot, inp.files);
    inp.value = "";
  }));
  for (const s of SLOTS) renderSlot(s.id);
}

async function addCaptures(slotId, files) {
  const slot = SLOTS.find((s) => s.id === slotId);
  const list = (state.captures[slotId] ??= []);
  const card = $(`#slot-${slotId}`);
  card.querySelector(".shot-actions").insertAdjacentHTML("beforeend", `<span class="chip" data-busy>Processing…</span>`);
  try {
    for (const f of files) {
      if (f.type.startsWith("video/")) {
        const frames = await videoFileToFrames(f);
        frames.forEach((fr) => list.push({ ...fr, label: slot.label, isVideo: true }));
      } else if (f.type.startsWith("image/")) {
        list.push({ dataUrl: await imageFileToDataUrl(f), label: slot.label });
      }
    }
  } catch (e) {
    toast(e.message, true);
  }
  card.querySelector("[data-busy]")?.remove();
  renderSlot(slotId);
}

function renderSlot(slotId) {
  const list = state.captures[slotId] || [];
  const card = $(`#slot-${slotId}`);
  card.classList.toggle("done", list.length > 0);
  card.querySelector(".thumbs").innerHTML = list
    .map((p, i) => `<div class="thumb"><img src="${p.dataUrl}" alt=""><button data-i="${i}" aria-label="Remove">×</button>${p.isVideo ? `<span class="tag">▶ ${p.frameOf}</span>` : ""}</div>`)
    .join("");
  card.querySelectorAll(".thumb button").forEach((b) => b.addEventListener("click", () => { list.splice(Number(b.dataset.i), 1); renderSlot(slotId); }));
  const done = SLOTS.filter((s) => state.captures[s.id]?.length).length;
  $("#captureCount").textContent = `${done} of ${SLOTS.length} shots`;
  $("#captureBar").style.width = `${(done / SLOTS.length) * 100}%`;
}

$("#analyzeBtn").addEventListener("click", async () => {
  const listing = state.listing;
  state.sentPhotos = SLOTS.flatMap((s) => state.captures[s.id] || []).slice(0, 40);
  goto(3);
  $("#report").innerHTML = "";
  startLoading(state.sentPhotos.length);
  const btn = $("#analyzeBtn");
  btn.disabled = true;
  try {
    const { report } = await api("/api/analyze", {
      listing, vehicleData: state.vehicleData, photos: state.sentPhotos,
      notes: $("#buyerNotes").value, region: $("#region").value,
    });
    state.report = report;
    renderReport(report);
  } catch (e) {
    $("#report").innerHTML = `<div class="card" style="margin-top:24px"><h2>Couldn't build the report</h2><p>${esc(e.message)}</p><button class="btn" id="retryBtn">Try again</button></div>`;
    $("#retryBtn").addEventListener("click", () => $("#analyzeBtn").click());
  } finally {
    stopLoading();
    btn.disabled = false;
  }
});

let loadingTimer;
function startLoading(nPhotos) {
  const steps = [
    "Checking the listing details",
    nPhotos ? `Inspecting ${nPhotos} photo${nPhotos > 1 ? "s" : ""}` : "Working from the listing only",
    "Cross-checking with NHTSA recalls and complaints",
    "Comparing the ad with what the photos show",
    "Pricing against the market",
    "Valuing parts for the Afterlife Score",
    "Writing your negotiation script",
  ];
  $("#loadingSteps").innerHTML = steps.map((s) => `<li>${s}</li>`).join("");
  $("#loading").hidden = false;
  let i = 0;
  const tick = () => {
    $$("#loadingSteps li").forEach((li, j) => { li.className = j < i ? "done" : j === i ? "now" : ""; });
    if (i < steps.length - 1) i++;
  };
  tick();
  loadingTimer = setInterval(tick, 9000);
}
function stopLoading() { clearInterval(loadingTimer); $("#loading").hidden = true; }

// ---------- Step 3: report ----------
const VERDICT_CLASS = { Good: "good", Fair: "fair", "Walk Away": "bad" };
const SEV_CHIP = { high: "bad", critical: "bad", medium: "fair", major: "fair", low: "info", minor: "info", ok: "good" };
const CAT_COLOR = { Powertrain: "var(--cat-1)", Emissions: "var(--cat-5)", "Wheels & Tires": "var(--cat-2)", Electronics: "var(--cat-3)", Body: "var(--cat-4)", Interior: "var(--cat-6)", Other: "var(--cat-7)" };

function renderReport(r) {
  const l = state.listing;
  const cur = r.fairPrice?.currency || l.currency || "CAD";
  const m = (n) => money(n, cur);
  const name = [l.year, l.make, l.model, l.trim].filter(Boolean).join(" ") || "This vehicle";
  const vClass = VERDICT_CLASS[r.verdict] || "fair";

  const html = [];
  const specs = [
    l.askingPrice && ["Asking", m(l.askingPrice)],
    l.km && ["Odometer", `${Number(l.km).toLocaleString()} km`],
    l.location && ["Location", l.location],
    l.sellerType && l.sellerType !== "unknown" && ["Seller", l.sellerType],
    l.vin && ["VIN", l.vin],
  ].filter(Boolean);
  html.push(`<div class="report-head">
    <div><p class="eyebrow">Second Gear report</p><h1>${esc(name)}</h1>
      <div class="head-specs">${specs.map(([k, v]) => `<span>${k} <b>${esc(v)}</b></span>`).join("")}</div></div>
    <div class="row gap no-print"><button class="btn" id="printBtn">Save as PDF</button><button class="btn ghost" id="restartBtn">New car</button></div>
  </div>`);
  if (state.demo) html.push(`<div class="mini-alert warn">Demo report: sample AI output, because no API key is configured. NHTSA data shown is live.</div>`);

  // Verdict + price
  html.push(`<div class="card verdict ${vClass}">
    <div class="verdict-badge"><div>${esc(r.verdict)}<small>${esc(r.confidence)} confidence</small></div></div>
    <div>
      <h2>${esc(r.verdictHeadline)}</h2>
      ${priceScale(l.askingPrice, r.fairPrice, m)}
      <ul class="reasons">${r.reasons.map((x) => `<li><span class="dot ${x.impact}">${x.impact === "positive" ? "+" : x.impact === "negative" ? "−" : "•"}</span><span>${esc(x.point)}</span></li>`).join("")}</ul>
      <p class="fineprint">${esc(r.fairPrice.basis)}</p>
    </div>
  </div>`);

  html.push(afterlifeSection(r, m));

  // Red flags
  const flags = [...r.scamFlags].sort((a, b) => sevRank(b.severity) - sevRank(a.severity));
  html.push(`<div class="grid-auto">
    <div class="card"><div class="section-title"><h2>Scam &amp; curbsider flags</h2><span class="sub">${flags.length || "None"}</span></div>
      ${flags.length ? `<ul class="item-list">${flags.map((f) => `<li class="item ${f.severity}"><div><div class="title">${esc(f.flag)} <span class="chip">${f.source === "ai" ? "AI" : f.source === "nhtsa" ? "NHTSA" : "Rule"}</span></div><p>${esc(f.detail)}</p></div></li>`).join("")}</ul>`
        : `<div class="mini-alert ok">No scam or curbsider signals found. Still meet in public, verify ownership and pay by bank draft.</div>`}
    </div>
    <div class="card"><div class="section-title"><h2>Listing vs. reality</h2></div>
      ${r.listingVsReality.length ? `<table class="lvr"><thead><tr><th>The ad says</th><th>What we see</th><th></th></tr></thead><tbody>${r.listingVsReality.map((x) => `<tr><td><b>${esc(x.claim)}</b></td><td>${esc(x.observed)}</td><td><span class="chip ${x.status === "contradicts" ? "bad" : x.status === "consistent" ? "good" : ""}">${esc(x.status)}</span></td></tr>`).join("")}</tbody></table>`
        : `<p class="fineprint">Add photos to compare the ad with the real car.</p>`}
    </div>
  </div>`);

  // Photo findings
  if (r.photoFindings.length || state.sentPhotos.length) {
    html.push(`<div class="card"><div class="section-title"><h2>What the photos show</h2><span class="sub">${state.sentPhotos.length} photo${state.sentPhotos.length === 1 ? "" : "s"} reviewed</span></div>
      ${state.sentPhotos.length ? `<div class="photo-strip">${state.sentPhotos.map((p, i) => `<figure><img src="${p.dataUrl}" alt="${esc(p.label)}"><figcaption>#${i + 1} ${esc(p.label)}</figcaption></figure>`).join("")}</div>` : ""}
      <ul class="item-list" style="margin-top:12px">${r.photoFindings.map((f) => {
        const ph = f.photoNumber && state.sentPhotos[f.photoNumber - 1];
        return `<li class="item ${f.severity}">${ph ? `<img class="ph" src="${ph.dataUrl}" alt="">` : ""}<div><div class="title">${esc(f.area)} <span class="chip ${SEV_CHIP[f.severity]}">${esc(f.severity)}</span>${f.photoNumber ? ` <span class="chip">Photo #${f.photoNumber}</span>` : ""}</div><p>${esc(f.finding)}</p></div></li>`;
      }).join("")}</ul>
      ${r.missingPhotos.length ? `<p class="fineprint">Still worth shooting: ${r.missingPhotos.map(esc).join(", ")}.</p>` : ""}
    </div>`);
  }

  // Known issues + NHTSA
  html.push(`<div class="grid-auto">
    <div class="card"><div class="section-title"><h2>Known problems for this model</h2></div>
      <ul class="item-list">${r.knownIssues.map((k) => `<li class="item"><div><div class="title">${esc(k.issue)}</div><p><b>${esc(k.whenItHappens)}</b> · Repair ${m(k.repairCostLow)}–${m(k.repairCostHigh)}</p><p>Check: ${esc(k.howToCheck)}</p><p><em>${esc(k.evidence)}</em></p></div></li>`).join("")}</ul>
    </div>
    ${nhtsaSection(r)}
  </div>`);

  // Checklist + questions
  html.push(`<div class="grid-auto">
    <div class="card checklist"><div class="section-title"><h2>Inspection checklist</h2><span class="sub" id="checkCount"></span></div>
      ${r.checklist.map((sec, si) => `<details ${si < 2 ? "open" : ""}><summary>${esc(sec.section)} <span class="chip">${sec.items.length}</span></summary><ul>${sec.items.map((it, ii) => `<li data-k="${si}-${ii}"><input type="checkbox" aria-label="Done"><div class="ci">${esc(it.item)}${it.flaggedByPhotos ? ` <span class="chip fair">From photos</span>` : ""}<span class="why">${esc(it.why)}</span></div></li>`).join("")}</ul></details>`).join("")}
    </div>
    <div class="card"><div class="section-title"><h2>Ask the owner</h2></div>
      <div class="qa">${r.ownerQuestions.map((q) => `<div><b>${esc(q.question)}</b><small>${esc(q.why)}</small><small class="red">Red flag: ${esc(q.redFlagAnswer)}</small></div>`).join("")}</div>
    </div>
  </div>`);

  html.push(negotiationSection(r, m));
  html.push(`<p class="disclaimer">Estimates only. Second Gear is not a substitute for a pre-purchase inspection by a licensed mechanic, a vehicle history report, or a lien search.</p>`);

  $("#report").innerHTML = `<div class="report">${html.join("")}</div>`;
  wireReport(r);
}

function sevRank(s) { return { high: 3, medium: 2, low: 1 }[s] || 0; }

function priceScale(ask, fair, m) {
  if (!fair?.low || !fair?.high) return "";
  const lo = Math.min(fair.low, ask || fair.low) * 0.8;
  const hi = Math.max(fair.high, ask || fair.high) * 1.15;
  const pct = (v) => `${((v - lo) / (hi - lo)) * 100}%`;
  return `<div class="price-scale" role="img" aria-label="Fair price ${m(fair.low)} to ${m(fair.high)}${ask ? `, asking ${m(ask)}` : ""}">
    <div class="fair-band" style="left:${pct(fair.low)};width:calc(${pct(fair.high)} - ${pct(fair.low)})"></div>
    ${ask ? `<div class="marker" style="left:${pct(ask)}">Asking ${m(ask)}</div>` : ""}
    <div class="tick" style="left:${pct(fair.low)}">${m(fair.low)}</div>
    <div class="tick" style="left:${pct(fair.high)}">${m(fair.high)}</div>
  </div>`;
}

function afterlifeSection(r, m) {
  const a = r.afterlife;
  const parts = [...r.parts].sort((x, y) => y.highValue + y.lowValue - (x.highValue + x.lowValue));
  const score = a.score ?? 0;
  // Semi-circle gauge, 0–150%.
  const capped = Math.max(0, Math.min(150, score));
  const angle = Math.PI * (1 - capped / 150);
  const cx = 130, cy = 130, rad = 104;
  const nx = cx + rad * Math.cos(angle), ny = cy - rad * Math.sin(angle);
  const arc = (from, to, color) => {
    const a1 = Math.PI * (1 - from / 150), a2 = Math.PI * (1 - to / 150);
    return `<path d="M${cx + rad * Math.cos(a1)} ${cy - rad * Math.sin(a1)} A${rad} ${rad} 0 0 1 ${cx + rad * Math.cos(a2)} ${cy - rad * Math.sin(a2)}" stroke="${color}" stroke-width="20" fill="none"/>`;
  };
  const bandColor = score >= 70 ? "var(--good)" : score >= 40 ? "var(--fair)" : "var(--bad)";

  const max = Math.max(a.askingPrice, a.partOutHigh) || 1;
  const byCat = {};
  for (const p of parts) byCat[p.category] = (byCat[p.category] || 0) + (p.lowValue + p.highValue) / 2;
  const cats = Object.entries(byCat).sort((x, y) => y[1] - x[1]);
  const maxPart = Math.max(...parts.map((p) => p.highValue), 1);

  return `<div class="card afterlife">
    <div class="section-title"><h2>Afterlife Score</h2><span class="sub">What it's worth parted out vs. what they're asking</span></div>
    <div class="afterlife-top">
      <div class="gauge">
        <svg viewBox="0 0 260 150" role="img" aria-label="Afterlife Score ${score}">
          ${arc(0, 40, "var(--bad-soft)")}${arc(40, 70, "var(--fair-soft)")}${arc(70, 150, "var(--good-soft)")}
          ${arc(0, Math.max(0.5, capped), bandColor)}
          <line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <circle cx="${cx}" cy="${cy}" r="7" fill="var(--text)"/>
          <text x="${cx - rad}" y="148" font-size="11" fill="var(--muted)" text-anchor="middle">0</text>
          <text x="${cx}" y="18" font-size="11" fill="var(--muted)" text-anchor="middle">75</text>
          <text x="${cx + rad}" y="148" font-size="11" fill="var(--muted)" text-anchor="middle">150</text>
        </svg>
        <div class="score${a.score != null ? " pct" : ""}" style="color:${bandColor}">${a.score ?? "—"}</div>
        <div class="band">${esc(a.band)}</div>
      </div>
      <div class="afterlife-summary">
        <p>${esc(a.summary)} Parted out, this car would bring roughly <b>${m(a.partOutLow)}–${m(a.partOutHigh)}</b>${a.askingPrice ? `, which is <b>${a.score}%</b> of the asking price` : ""}.</p>
        <div class="vs-bars">
          <div class="vs-row"><b>Asking price</b><div class="vs-track"><div class="seg ask" style="width:${(a.askingPrice / max) * 100}%"></div><span class="label ${a.askingPrice / max > 0.35 ? "ask-label" : ""}">${m(a.askingPrice)}</span></div></div>
          <div class="vs-row"><b>Parted out</b><div class="vs-track">${cats.map(([c, v]) => `<div class="seg" title="${esc(c)}: ${m(v)}" style="width:${(v / max) * 100}%;background:${CAT_COLOR[c]}"></div>`).join("")}<span class="label">${m(a.partOutMid)}</span></div></div>
        </div>
        <div class="legend">${cats.map(([c, v]) => `<span><i style="background:${CAT_COLOR[c]}"></i>${esc(c)} ${m(v)}</span>`).join("")}</div>
      </div>
    </div>
    <table class="parts-table">
      <thead><tr><th>Most valuable parts</th><th class="range">Resale range</th><th></th><th>Demand</th></tr></thead>
      <tbody>${parts.map((p) => `<tr>
        <td><span class="part-name">${esc(p.name)}</span>${p.notes ? `<span class="part-notes">${esc(p.notes)}</span>` : ""}</td>
        <td class="range"><div class="range-bar"><i style="left:${(p.lowValue / maxPart) * 100}%;width:${Math.max(2, ((p.highValue - p.lowValue) / maxPart) * 100)}%;background:${CAT_COLOR[p.category]}"></i></div></td>
        <td class="range-text">${m(p.lowValue)}–${m(p.highValue)}</td>
        <td class="demand"><span class="chip ${p.demand === "high" ? "good" : p.demand === "medium" ? "info" : ""}">${esc(p.demand)}</span></td>
      </tr>`).join("")}</tbody>
    </table>
    <p class="fineprint">Used resale prices a recycler or parts seller might realistically get. Catalytic converter value depends on the model's precious-metal content and whether it's original.</p>
  </div>`;
}

function nhtsaSection(r) {
  const vd = state.vehicleData;
  const rec = vd?.recalls || [];
  const comps = vd?.complaints?.topComponents || [];
  const maxC = Math.max(...comps.map((c) => c.count), 1);
  return `<div class="card"><div class="section-title"><h2>Recalls &amp; complaints</h2><span class="chip info">NHTSA</span></div>
    ${vd?.decoded ? `<p class="fineprint" style="margin-top:0">VIN decoded as ${esc([vd.decoded.year, vd.decoded.make, vd.decoded.model, vd.decoded.trim].filter(Boolean).join(" "))}${vd.decoded.engine ? `, ${esc(vd.decoded.engine)}` : ""}.</p>` : ""}
    <p style="margin-top:0">${esc(r.recallsSummary)}</p>
    ${rec.slice(0, 6).map((x) => `<div class="recall"><b>${esc(x.component)}</b><span class="chip">#${esc(x.campaign)}</span><p>${esc((x.summary || "").slice(0, 260))}${(x.summary || "").length > 260 ? "…" : ""}</p></div>`).join("")}
    ${rec.length > 6 ? `<p class="fineprint">+ ${rec.length - 6} more recalls.</p>` : ""}
    ${comps.length ? `<h3 style="font-size:14px;margin:14px 0 6px">Owner complaints by component (${vd.complaints.total.toLocaleString()} total)</h3>
      ${comps.map((c) => `<div class="hbar"><span title="${esc(c.component)}">${esc(c.component.toLowerCase())}</span><div class="t"><i style="width:${(c.count / maxC) * 100}%"></i></div><span>${c.count}</span></div>`).join("")}` : ""}
    ${!vd || (vd.errors?.length && !rec.length && !comps.length) ? `<p class="fineprint">NHTSA data wasn't available for this lookup.</p>` : ""}
  </div>`;
}

function negotiationSection(r, m) {
  const n = r.negotiation;
  return `<div class="card"><div class="section-title"><h2>Negotiation script</h2><button class="btn small no-print" id="copyScript">Copy script</button></div>
    <div class="ladder">
      <div class="open"><small>Open at</small><b>${m(n.openingOffer)}</b></div>
      <div><small>Aim for</small><b>${m(n.targetPrice)}</b></div>
      <div class="walk"><small>Walk away above</small><b>${m(n.walkAwayPrice)}</b></div>
    </div>
    <div class="script">
      <p class="say">${esc(n.opener)}</p>
      ${n.talkingPoints.map((t) => `<div class="tp"><b>${esc(t.issue)}</b><span class="worth">−${m(t.worth)}</span><p class="say">${esc(t.say)}</p></div>`).join("")}
      <div class="tp"><b>Close</b><span></span><p class="say">${esc(n.closing)}</p></div>
    </div>
  </div>`;
}

function wireReport(r) {
  $("#printBtn").addEventListener("click", () => window.print());
  $("#restartBtn").addEventListener("click", () => location.reload());
  $("#copyScript")?.addEventListener("click", async () => {
    const n = r.negotiation;
    const text = [`Open at ${money(n.openingOffer)}, aim for ${money(n.targetPrice)}, walk away above ${money(n.walkAwayPrice)}.`, "", n.opener, ...n.talkingPoints.map((t) => `- ${t.issue}: ${t.say}`), "", n.closing].join("\n");
    try { await navigator.clipboard.writeText(text); toast("Script copied."); } catch { toast("Couldn't copy. Select the text instead.", true); }
  });

  // Checklist progress, remembered per vehicle in this browser.
  const key = `afterlife:check:${state.listing.vin || [state.listing.year, state.listing.make, state.listing.model].join("-")}`;
  const saved = new Set(store.get(key) || []);
  const items = $$(".checklist li[data-k]");
  const update = () => {
    const done = items.filter((li) => li.querySelector("input").checked).length;
    $("#checkCount").textContent = `${done} of ${items.length} done`;
  };
  items.forEach((li) => {
    const cb = li.querySelector("input");
    cb.checked = saved.has(li.dataset.k);
    li.classList.toggle("checked", cb.checked);
    cb.addEventListener("change", () => {
      li.classList.toggle("checked", cb.checked);
      cb.checked ? saved.add(li.dataset.k) : saved.delete(li.dataset.k);
      store.set(key, [...saved]);
      update();
    });
  });
  update();
}

// ---------- Boot ----------
fetch("/api/status").then((r) => r.json()).then((s) => {
  state.demo = s.demo;
  $("#demoBanner").hidden = !s.demo;
}).catch(() => {});
