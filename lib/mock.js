// Demo-mode output used when no ANTHROPIC_API_KEY is set, so the UI can be explored offline.
// Everything here is clearly labelled as sample data in the UI.

export function mockExtract(text = "") {
  const t = String(text);
  const num = (s) => Number(String(s).replace(/[^\d.]/g, ""));
  const price = /\$\s?([\d,]{3,})/.exec(t);
  const km = /([\d,]{2,})\s?(k|km|kms|kilometers|kilometres)\b/i.exec(t);
  const ymm = /\b(19[89]\d|20[0-3]\d)\s+([A-Za-z-]+)\s+([A-Za-z0-9-]+)(?:\s+([A-Z]{1,4}\b|[A-Z][a-z]+))?/.exec(t);
  const vin = /\b([A-HJ-NPR-Z0-9]{17})\b/.exec(t.toUpperCase());
  let kmVal = km ? num(km[1]) : null;
  if (kmVal && /^k$/i.test(km[2]) && kmVal < 1000) kmVal *= 1000;
  return {
    title: t.split("\n")[0]?.slice(0, 80) || "2013 Ford Escape SE 4WD",
    year: ymm ? Number(ymm[1]) : 2013,
    make: ymm ? ymm[2] : "Ford",
    model: ymm ? ymm[3] : "Escape",
    trim: ymm?.[4] ?? "SE",
    askingPrice: price ? num(price[1]) : 7900,
    currency: "CAD",
    km: kmVal ?? 168000,
    vin: vin ? vin[1] : null,
    location: /\b(Toronto|Ottawa|Calgary|Edmonton|Vancouver|Montreal|Winnipeg|Halifax|Mississauga|Hamilton)\b/i.exec(t)?.[1] ?? null,
    sellerType: /dealer|financing available/i.test(t) ? "dealer" : "private",
    sellerName: null,
    sellerOtherListings: /(\d+)\s+other (cars|vehicles|listings)/i.exec(t)?.[1] ? Number(/(\d+)\s+other (cars|vehicles|listings)/i.exec(t)[1]) : null,
    bodyStyle: "SUV",
    colour: null,
    transmission: "Automatic",
    drivetrain: /4wd|awd|4x4/i.test(t) ? "4WD" : null,
    fuel: "Gasoline",
    description: t.slice(0, 1200),
    claims: [/no rust/i.test(t) && "No rust", /accident[- ]free|no accidents/i.test(t) && "Accident-free", /new tires/i.test(t) && "New tires", /new brakes/i.test(t) && "New brakes", /one owner/i.test(t) && "One owner"].filter(Boolean),
    disclosedIssues: [],
    rawText: t,
    extractionNotes: "DEMO MODE: fields were pulled with simple pattern matching, not AI vision. Set ANTHROPIC_API_KEY for real extraction.",
  };
}

export function mockAnalysis(listing) {
  const ask = Number(listing.askingPrice) || 7900;
  const name = [listing.year, listing.make, listing.model].filter(Boolean).join(" ") || "this vehicle";
  const low = Math.round((ask * 0.86) / 100) * 100;
  const high = Math.round((ask * 1.02) / 100) * 100;
  return {
    verdict: "Fair",
    verdictHeadline: `DEMO: ${name} is priced about at market, but known engine and rust risks mean you should only buy after a cold start and an underbody check.`,
    confidence: "medium",
    fairPrice: { low, high, currency: listing.currency || "CAD", basis: "DEMO DATA. With an API key this is estimated from comparable private sales for the same year, trim and km in your region, adjusted for condition seen in the photos." },
    reasons: [
      { point: "Asking price sits inside the estimated fair range for the km.", impact: "positive" },
      { point: "Ad claims 'no rust', but the rocker panel photo shows bubbling paint at the rear wheel arch.", impact: "negative" },
      { point: "Seller asked for a deposit to hold the vehicle before viewing.", impact: "negative" },
      { point: "Open recall for the fuel line and engine coolant issue on this model year.", impact: "negative" },
    ],
    photoFindings: [
      { area: "Rear wheel arch, driver side", finding: "Paint bubbling along the arch lip: early rust starting under the paint.", severity: "major", photoNumber: 2 },
      { area: "Tires", finding: "Front tires have roughly 4/32\" left with slight inner-edge wear, which suggests an alignment issue.", severity: "minor", photoNumber: 4 },
      { area: "Dash", finding: "Check-engine light stays on after start-up.", severity: "major", photoNumber: 7 },
      { area: "Engine bay", finding: "Coolant reservoir is below MIN with white residue on the cap.", severity: "major", photoNumber: 5 },
      { area: "Interior", finding: "Driver bolster wear is consistent with the stated km.", severity: "ok", photoNumber: 6 },
    ],
    listingVsReality: [
      { claim: "No rust", observed: "Bubbling at the rear arch and surface rust on the subframe (photos 2, 9).", status: "contradicts", severity: "high" },
      { claim: "Fully loaded SE", observed: "Small 4.2\" radio display, no SYNC 8\" touchscreen: consistent with SE, not Titanium.", status: "consistent", severity: "low" },
      { claim: `${(listing.km || 168000).toLocaleString()} km`, observed: "Odometer photo matches the ad.", status: "consistent", severity: "low" },
      { claim: "Runs perfect", observed: "Check-engine light is on in the dash photo.", status: "contradicts", severity: "medium" },
    ],
    scamFlags: [],
    knownIssues: [
      { issue: "1.6L EcoBoost coolant intrusion / cylinder head overheating", whenItHappens: "100,000–180,000 km", repairCostLow: 3500, repairCostHigh: 7000, howToCheck: "Check the coolant level when cold, look for white exhaust smoke at start-up, and ask for cooling system repair history.", evidence: "DEMO: NHTSA complaints cluster on ENGINE AND ENGINE COOLING" },
      { issue: "6F35 transmission harsh shifts / shudder", whenItHappens: "120,000+ km", repairCostLow: 1800, repairCostHigh: 4500, howToCheck: "On the test drive, feel for a 1–2 and 3–4 shift flare or a shudder under light throttle at 40–60 km/h.", evidence: "Widely reported by owners" },
      { issue: "Rear subframe and brake line rust (salt belt)", whenItHappens: "8+ years", repairCostLow: 600, repairCostHigh: 2500, howToCheck: "Look behind the rear wheels with a flashlight at the subframe mounts and hard brake lines.", evidence: "Common on salted-road vehicles" },
    ],
    checklist: [
      { section: "Paperwork", items: [
        { item: "Ownership name matches the seller's ID", why: "Confirms they can legally sell it and aren't a curbsider", flaggedByPhotos: false },
        { item: "Get a vehicle history report (CARFAX Canada) and lien check", why: "Liens follow the car to you", flaggedByPhotos: false },
      ] },
      { section: "Exterior & rust", items: [
        { item: "Press on the bubbled paint at the rear arch", why: "Soft or crunchy means rust-through", flaggedByPhotos: true },
        { item: "Check rocker panels and the bottoms of doors", why: "Common rust spots on this body", flaggedByPhotos: false },
      ] },
      { section: "Under the hood", items: [
        { item: "Cold start: watch for white smoke and listen for ticking", why: "Early sign of coolant intrusion on the 1.6L", flaggedByPhotos: true },
        { item: "Bring an OBD-II scanner and read the check-engine code", why: "The dash photo shows the light on", flaggedByPhotos: true },
      ] },
      { section: "Test drive", items: [
        { item: "Light-throttle acceleration from 40 to 60 km/h", why: "Exposes transmission shudder", flaggedByPhotos: false },
        { item: "Firm stop from 80 km/h", why: "Checks rotors and pulsation", flaggedByPhotos: false },
      ] },
    ],
    ownerQuestions: [
      { question: "Has the coolant ever needed topping up between oil changes?", why: "Coolant loss is the first symptom of the head issue", redFlagAnswer: "\"Just a little, it's normal\"" },
      { question: "Why is the check-engine light on?", why: "It's visible in your photo", redFlagAnswer: "\"It's just a sensor\" with no code or receipt" },
      { question: "Has the recall work been done? Can I see the dealer invoice?", why: "Open recalls are free to fix but must be done", redFlagAnswer: "\"I think so\" with no paperwork" },
      { question: "Can I take it to a mechanic for a pre-purchase inspection?", why: "Honest sellers say yes", redFlagAnswer: "Any refusal" },
    ],
    recallsSummary: "DEMO: With network access the app pulls live recalls from NHTSA for this year, make and model.",
    parts: [
      { name: "Engine (1.6L EcoBoost, complete)", category: "Powertrain", lowValue: 900, highValue: 1800, demand: "medium", notes: "Value drops sharply if coolant intrusion is confirmed" },
      { name: "Transmission (6F35 automatic)", category: "Powertrain", lowValue: 600, highValue: 1200, demand: "medium", notes: "4WD units sell faster" },
      { name: "Catalytic converter (OEM)", category: "Emissions", lowValue: 250, highValue: 600, demand: "high", notes: "Check it's original: aftermarket cats are worth much less" },
      { name: "Alloy wheels (set of 4)", category: "Wheels & Tires", lowValue: 300, highValue: 550, demand: "medium", notes: "17\" OEM" },
      { name: "Turbocharger", category: "Powertrain", lowValue: 200, highValue: 450, demand: "medium", notes: "" },
      { name: "Headlight assemblies (pair)", category: "Body", lowValue: 150, highValue: 350, demand: "high", notes: "Lenses not yellowed in photos" },
      { name: "Radio / SYNC module", category: "Electronics", lowValue: 80, highValue: 200, demand: "medium", notes: "" },
      { name: "Rear axle / PTU (4WD)", category: "Powertrain", lowValue: 200, highValue: 400, demand: "medium", notes: "" },
      { name: "AC compressor", category: "Other", lowValue: 100, highValue: 220, demand: "medium", notes: "" },
      { name: "Doors and tailgate", category: "Body", lowValue: 200, highValue: 500, demand: "low", notes: "Colour-dependent" },
      { name: "Shell / scrap metal", category: "Other", lowValue: 250, highValue: 400, demand: "high", notes: "Varies with steel prices" },
    ],
    negotiation: {
      openingOffer: Math.round((ask * 0.78) / 100) * 100,
      targetPrice: Math.round((ask * 0.87) / 100) * 100,
      walkAwayPrice: Math.round((ask * 0.94) / 100) * 100,
      opener: "Thanks for letting me look it over. I like it, but I found a few things I'd need to fix right away, so I can't do the asking price.",
      talkingPoints: [
        { issue: "Rust at rear arch", say: "The ad says no rust, but the rear arch is bubbling. That's a body shop job before it gets worse.", worth: 600 },
        { issue: "Check-engine light", say: "The engine light is on and I don't know why yet. I have to budget for a diagnosis and repair.", worth: 400 },
        { issue: "Front tires", say: "The fronts are near the end and wearing on the inside, so I'm looking at tires and an alignment.", worth: 500 },
      ],
      closing: "I can do this number today with a bank draft if you're okay with a quick mechanic inspection first.",
    },
    missingPhotos: ["Undercarriage", "VIN plate", "Cold start video"],
  };
}
