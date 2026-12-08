# PRD: Drainage Overflow Monitor (working title)

Status: draft v1 (2026-12-07). Owner: frontend/backend developer. Competition deadline: **2026-12-21**.

## 1. Background and problem

Urban drainage performance is usually evaluated with hydraulic simulation software such as EPA SWMM. It is accurate, but each simulation takes long to run, so it is impractical for continuous real-time monitoring. Early warnings for puddles and drainage overflow therefore react late to sudden changes in rainfall intensity.

## 2. Solution

A web-based monitoring and prediction system for spatial overflow points of a drainage network. It combines SWMM accuracy with ML speed through **surrogate modeling**: an ML model (XGBoost / Random Forest) is trained offline on thousands of SWMM simulations (generated with Latin Hypercube Sampling via PySWMM), then predicts overflow in milliseconds.

Two phases are kept strictly separate:

- **Training phase (offline, Google Colab)**: owned by teammates. Output is one ready-to-use model file. Not part of this repository's runtime.
- **Operational phase (web + backend)**: this project. Uses 5-10 real drainage points stored in a database, each with 6 static parameters, plus 1 dynamic parameter (rainfall intensity).

## 3. Goals

1. Show drainage points on an interactive map of Denpasar/Bali with a clear status (Safe / Warning / Flood).
2. Show each point's physical parameters, latest prediction, and history.
3. Let users test "what-if" rainfall scenarios instantly without touching real logs.
4. Let an authorized user add a new monitoring point without retraining the model.
5. Deliver a deployed, bilingual (ID/EN) website usable as evidence in the competition report.

## 4. Non-goals (out of scope)

Login/accounts, notifications/alerts, methodology/feature-importance page, dark mode, IoT sensor integration (future work only), multi-city support, native mobile app, e2e test suite.

## 5. Users

| User | Needs |
|---|---|
| Competition judges and reviewers | Open a link, understand the idea within a minute, try the what-if slider. |
| Project team (Civil, Electrical, Web) | Verify predictions against hydraulic knowledge, take screenshots for the report. |
| Prospective drainage managers (future audience) | See which points are at risk under current and extreme rainfall. |

## 6. MVP scope and acceptance criteria

### F1. Interactive map with status pins
- Map centered on Denpasar, restricted to Bali, OpenStreetMap tiles with attribution.
- 5-10 pins, each colored and shaped by status plus a text label in the legend. Status is never color-only.
- Pins update automatically when Firestore data changes.
- **Done when**: all points render with correct status from the data source; legend visible; works at 375px and 1280px.

### F2. Point detail panel
- Selecting a pin opens a panel (side panel on desktop, bottom sheet on mobile).
- Shows name, coordinates, 6 static parameters (labels and units from the parameter schema), latest predicted overflow rate (m3/s), status, last update time (WITA), and a "stale data" badge if the last update is older than 3 hours.
- Shows a "demo data" badge when the values are stub/mock.
- **Done when**: every field renders in both languages; loading, empty, and error states exist.

### F3. History chart
- Time series of predicted overflow rate per point, with threshold reference lines, range selector (24 h / 7 days), time axis in WITA.
- **Done when**: chart reads from `readings`, handles no-data, and is readable at 375px.

### F4. What-if simulation
- A rainfall intensity slider (mm/h) bounded to the model's training range. Moving it shows predicted status for all points immediately, as an overlay, with a clear "simulation mode" banner and a reset button.
- Does **not** write to the database or history.
- If the backend reports `out_of_range`, the UI blocks or warns accordingly.
- **Done when**: slider updates all pins within about 1 s of the API response (excluding cold start); resets cleanly to live data.

### F5. Add a new monitoring point
- A form generated from the parameter schema (6 static parameters, name) plus picking coordinates by clicking the map (inside Bali bounds).
- Submission requires an admin passcode typed at submit time (kept in memory only). Backend validates ranges, enforces a point limit, and rate-limits requests.
- On success the backend computes a first prediction immediately, and the new pin appears through realtime updates. No model retraining.
- **Done when**: valid input creates a pin; invalid input shows field-level errors in the active language; wrong passcode is rejected.

## 7. Non-functional requirements

- **Bilingual**: ID and EN; browser-language detection with fallback to ID; toggle remembered; numbers/dates follow the language; technical units stay the same.
- **Responsive**: usable from 375px to desktop. Desktop-first layout.
- **Resilience**: free-tier backend may sleep. UI shows a "server waking up" state with automatic retry; live map data still comes from Firestore.
- **Accessibility**: status not by color alone, keyboard operable, sufficient contrast, labelled controls.
- **Performance**: first load of the dashboard is fast on a mid-range phone; chart and map do not block interaction.
- **Security**: Firestore is read-only for clients; all writes go through the backend; secrets never ship in the frontend bundle.
- **Data integrity**: stub/mock output is always flagged and never presented as a model result.

## 8. Dependencies and assumptions

| Item | Owner | Due | Notes |
|---|---|---|---|
| Firebase project (Spark) | Developer | 2026-12-08 | Hosting + Firestore, no credit card path |
| First 5 real points + parameter ranges | Civil | 2026-12-12 | Until then: dummy data flagged as demo |
| First (rough) model file | Electrical | 2026-12-15 | Until then: `StubPredictor` |
| Final model file | Electrical | 2026-12-19 | Drop-in replacement; no code change expected |

Provisional (to be confirmed by Civil/Electrical, tracked in `docs/DATA-MODEL.md`):
- The exact list of 6 static parameters (current list is a placeholder).
- The model output (currently assumed: overflow rate in m3/s).
- Status thresholds for Safe / Warning / Flood.
- The model's training range for rainfall intensity (slider limits).

## 9. Timeline

Feature freeze **2026-12-18**. Model swap (data-only) allowed afterward. 2026-12-19/20: final model drop-in, screenshots, report. 2026-12-21: spare day only. Details in `docs/ROADMAP.md`.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Real data or model arrives late | Mock-first architecture; stub flagged; drop-in swap |
| Free hosting sleeps or changes policy | Cold-start UI; final host decided at M5; live data via Firestore regardless |
| Scope too large for 14 days | F5 is last; cut order defined in `docs/ROADMAP.md` |
| Parameters or thresholds change late | Schema-driven forms/validation; one threshold config file |
| Stub output mistaken for results | `is_stub` flag + visible badge + report checklist (R-03) |
