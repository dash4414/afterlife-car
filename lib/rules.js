// Deterministic checks that don't need the model. These back up (and are merged with) the AI flags,
// so the report always catches the classic scam signals even if the model misses one.

const SCAM_PATTERNS = [
  { re: /\bdeposits?\b|hold (it|the car) for you|to hold it/i, flag: "Deposit requested before viewing", severity: "high",
    detail: "Never pay a deposit for a car you haven't seen and verified. This is the most common Marketplace and Kijiji scam." },
  { re: /\bwire\b|western union|moneygram|gift ?cards?|crypto|bitcoin|zelle|friends (and|&) family/i, flag: "Untraceable payment method mentioned", severity: "high",
    detail: "Wires, gift cards, crypto and 'friends & family' payments can't be reversed. Pay by bank draft at the seller's bank or at the registry office." },
  { re: /\b(shipping|ship it|delivered to you|delivery available)\b|escrow|ebay motors protection/i, flag: "Shipping or third-party escrow offered", severity: "high",
    detail: "Sellers who can't meet in person and offer shipping or 'escrow' are almost always fake listings." },
  { re: /\b(deployed|military|out of (town|the country)|moving overseas|relocat(ing|ed) for work)\b/i, flag: "Seller says they're away", severity: "medium",
    detail: "An absent seller is a common story used to explain why you can't see the car." },
  { re: /\b(urgent|must sell (today|asap)|first \$?\d+ takes it|today only)\b/i, flag: "Pressure to act fast", severity: "medium",
    detail: "Urgency is used to stop buyers from inspecting. A real seller can wait a day for a pre-purchase inspection." },
  { re: /\bselling for (a|my) (friend|cousin|uncle|brother|sister|family member)\b|\bnot (in )?my name\b/i, flag: "Seller isn't the registered owner", severity: "high",
    detail: "Ask to see ownership/registration and ID with matching names. Selling someone else's car is a classic curbsider tell." },
  { re: /\b(rebuilt|salvage|flood|branded title|irreparable|written off)\b/i, flag: "Branded / rebuilt title mentioned", severity: "medium",
    detail: "A branded title cuts resale value 20–40% and can make insurance harder. Price it accordingly." },
  { re: /\bas[- ]is\b|no safety|without (a )?safety|not certified/i, flag: "Sold as-is / no safety certificate", severity: "low",
    detail: "As-is cars often need work to pass a safety. Budget for it or get a quote before you agree on a price." },
];

export function ruleBasedFlags({ listing, vehicleData }) {
  const flags = [];
  const text = `${listing.rawText || ""}\n${listing.description || ""}`;

  for (const p of SCAM_PATTERNS) {
    if (p.re.test(text)) flags.push({ flag: p.flag, severity: p.severity, detail: p.detail, source: "rule" });
  }

  if (!listing.vin && !vehicleData?.vin) {
    flags.push({ flag: "No VIN shared yet", severity: "medium", source: "rule",
      detail: "Ask for the VIN before you drive out. A seller who won't share it is hiding something (liens, write-off, or a different car)." });
  }
  const v = vehicleData?.vin;
  if (v && !v.valid) {
    flags.push({ flag: "VIN fails validation", severity: v.checkDigitMismatch ? "high" : "medium", source: "rule",
      detail: `${v.reason} Check the VIN on the dash plate and the driver's door jamb and make sure they match the paperwork.` });
  }

  const d = vehicleData?.decoded;
  if (d) {
    const mismatches = [];
    if (d.year && listing.year && Number(d.year) !== Number(listing.year)) mismatches.push(`year ${d.year} (ad says ${listing.year})`);
    if (d.make && listing.make && !sameish(d.make, listing.make)) mismatches.push(`make ${d.make} (ad says ${listing.make})`);
    if (d.model && listing.model && !sameish(d.model, listing.model)) mismatches.push(`model ${d.model} (ad says ${listing.model})`);
    if (mismatches.length) {
      flags.push({ flag: "VIN doesn't match the ad", severity: "high", source: "nhtsa",
        detail: `NHTSA decodes this VIN as ${mismatches.join(", ")}. Either the ad is wrong or the VIN belongs to a different car.` });
    }
  }

  if (listing.sellerType === "private" && Number(listing.sellerOtherListings) >= 3) {
    flags.push({ flag: "Possible curbsider", severity: "high", source: "rule",
      detail: `This "private" seller has ${listing.sellerOtherListings} other vehicles listed. Unlicensed dealers posing as private sellers skip disclosure laws and often sell write-offs or odometer-rolled cars.` });
  }
  return flags;
}

export function priceFlag(askingPrice, fairPrice) {
  if (!askingPrice || !fairPrice?.low) return null;
  if (askingPrice < fairPrice.low * 0.7) {
    const pct = Math.round((1 - askingPrice / fairPrice.low) * 100);
    return { flag: "Price far below market", severity: "high", source: "rule",
      detail: `Asking is ${pct}% below the low end of fair value. Too-good-to-be-true pricing is the hook for most fake listings, or it hides a major problem.` };
  }
  return null;
}

function sameish(a, b) {
  const n = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
  const x = n(a), y = n(b);
  return x === y || x.includes(y) || y.includes(x) || (x === "chevrolet" && y === "chevy") || (y === "chevrolet" && x === "chevy");
}

// Afterlife Score: part-out value vs asking price.
export function computeAfterlife(askingPrice, parts = []) {
  const low = parts.reduce((s, p) => s + (Number(p.lowValue) || 0), 0);
  const high = parts.reduce((s, p) => s + (Number(p.highValue) || 0), 0);
  const mid = Math.round((low + high) / 2);
  const ask = Number(askingPrice) || 0;
  const ratio = ask > 0 ? mid / ask : null;
  const score = ratio == null ? null : Math.round(ratio * 100);
  let band = "Unknown", summary = "Add an asking price to calculate the Afterlife Score.";
  if (score != null) {
    if (score >= 100) [band, summary] = ["Worth more parted out", "The parts are worth more than the asking price. Your downside is covered, even if the engine dies tomorrow."];
    else if (score >= 70) [band, summary] = ["Strong afterlife", "Most of what you pay is recoverable in parts. A bad surprise won't wipe you out."];
    else if (score >= 40) [band, summary] = ["Moderate afterlife", "Parts would get back a good chunk of your money, but a major failure still hurts."];
    else [band, summary] = ["Thin afterlife", "You're paying mostly for the car as a running vehicle. Inspect carefully: a major failure leaves little to recover."];
  }
  return { partOutLow: low, partOutHigh: high, partOutMid: mid, askingPrice: ask, ratio, score, band, summary };
}
