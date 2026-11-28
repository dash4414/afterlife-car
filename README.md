# Second Gear: used car buying copilot

Send it the listing, walk around the car with your phone, and get:

1. **Listing intake**: paste the ad text or drop screenshots. Claude vision reads price, year, make, model, km, trim, VIN, seller claims. No scraping of Marketplace or Kijiji.
2. **Guided in-person capture**: 12 shots (exterior ×4, tires, engine bay, interior, dash warning lights, odometer, undercarriage, VIN plate, cold-start video). Videos are sampled into frames in the browser.
3. **Deal verdict**: Good / Fair / Walk Away, a fair price range with the asking price plotted on it, and the reasons.
4. **Inspection checklist and owner questions** for this exact model and year, including known failures and anything the photos flagged (with "red flag answers").
5. **Parts value**: the most valuable parts (cat converter, engine, transmission, wheels, infotainment…) with resale ranges.
6. **VIN decode, recalls and complaints** from NHTSA's free vPIC, Recalls and Complaints APIs, plus a local VIN check-digit test.
7. **Listing vs. reality**: claims in the ad compared against the photos and the VIN decode.
8. **Scam and curbsider flags**: AI flags merged with deterministic rules (deposit requests, wires/gift cards, shipping/escrow, private seller with several cars, VIN mismatch, price far below market).
9. **Negotiation script**: opening offer, target, walk-away price and talking points, each tied to an issue and a dollar amount.
10. **Afterlife Score**: part-out value ÷ asking price, shown as a gauge, an asking-vs-parted-out bar and a parts range chart.

## Run it

Needs Node 18+.

```bash
npm install
```

```bash
ANTHROPIC_API_KEY=sk-ant-... npm start
```

Open http://localhost:3000. On a phone on the same Wi-Fi, use your computer's LAN IP; the Camera buttons open the rear camera.

Without an API key the app runs in **demo mode**: AI output is clearly labelled sample data, NHTSA lookups stay live. Click "Try a sample listing" to see the whole flow.

## How it works

- `server.js`: Express server and API routes (`/api/extract`, `/api/vehicle-data`, `/api/analyze`).
- `lib/claude.js`: Claude Sonnet 5.5 (`claude-sonnet-5-5`) with vision, adaptive thinking, structured outputs (Zod schemas) and server-side refusal fallback.
- `lib/nhtsa.js`: vPIC decode, recalls, complaints grouped by component, VIN check digit.
- `lib/rules.js`: deterministic scam/curbsider rules and the Afterlife Score math.
- `public/`: the web app (no build step).

Prices and part values are AI estimates, not quotes. Always get a pre-purchase inspection, a vehicle history report and a lien check.
