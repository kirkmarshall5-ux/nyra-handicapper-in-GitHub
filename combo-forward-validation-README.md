# Combo forward-validation foundation (research only)

This draft creates a new candidate ledger format separate from all retrospective
records. No production or simulator import changes, no model or PASS rule tuning,
no data files committed. Baseline targets: 100 common settled races with currencies
reported separately; interim coverage is descriptive only. Keep the frozen $2 win
and three $2 rank-1-over-ranks-2/3/4 hypothetical exactas constant.

## Capture before results exist
- Use original Brisnet Premium Plus PDF, PDF.js exactly 4.10.38.
- One race per record. Prepare a confirmation JSON with fields:
  track, date (YYYY-MM-DD), race (number), surface (Dirt/Turf/Synthetic),
  distanceFurlongs (number), verifiedByUser (true), confirmedBy (reviewer),
  observedAt (full ISO timestamp), rosterSource (official HTTPS reference),
  field (array of {n,name} for every confirmed active starter),
  manualAdmissions (array of program strings for confirmed AE/MTO/restore entries),
  postTimeEvidence ({scheduledPost: full ISO timestamp with timezone,
  sourceType: TRACK_OFFICIAL or NYRA_OFFICIAL or MANUAL_OFFICIAL_REFERENCE,
  sourceUrl: official HTTPS reference, verifiedByUser:true, observedAt: full ISO timestamp}).
- Run `node scripts/combo-forward-capture.mjs original-pp.pdf confirmation.json`.
  Capture refuses expired times and atomically publishes one sealed record per
  existing historical track identity, date and race number in the current user's
  home directory under `.nyra-combo-forward/captures`. Keep this directory
  private and backed up; do not rename, delete, or edit captures. Duplicate
  protection is local to this registry, not across devices. Known track aliases
  follow the existing historical matching helper; unknown aliases are not inferred.
  Prior draft registry keys cannot bypass duplicate rejection.
  Retain any earlier manual captures separately for review; do not count them twice.
- Retain the original PP, confirmation, and sealed local record privately before
  the race. No GitHub issue, external timestamp service or receipt is required.
  The local SHA-256 checks content consistency; it does not prove capture time.
  The live recorder is not wired to this draft yet.

## Settlement after official results
The evaluator checks the local seal, all three locked model versions, complete
ranks, field and race conditions, ordinary positive payouts and official chart
identity. If verified actual chart off-time is available, reject a capture at or
after that time; otherwise explicitly label the result local-time-only. Later
scratches, changed surface/distance, conflicting or nonstandard charts prevent
settlement. Preserve the original capture and reason. PASS never inherits
another model rank. A field below four cannot support the comparison ticket.

**Trust boundary:** Only treat pre-race saved selections as local forward
research, not independently timestamped predictions. Keep the local and
retrospective cohorts separate. The local capture registry rejects duplicate normalized PP headings. Settlement
aggregation still needs to deduplicate registered races, keep USD/CAD distinct,
and preserve append-only evidence. Never count
synthetic tests or the historical real-PDF parity test in the forward ledger.

## Tests
Run `node --test combo-forward-validation.test.mjs`. The checked source model
identities are Combined v2 shadow, CA-2 v1.0, Brisnet RR current locked version.
All data in committed tests are synthetic. Separate local real-PDF parity tests
are retrospective only. Requires a future dated PP saved locally before the race and a matching official chart to begin the local forward cohort.

## December 24 retrospective integration test (not forward evidence)
Original Oaklawn 2026-12-20 Brisnet PP and Equibase chart: 10 PP races,
9 parseable chart races, 1 excluded coupled-entry race. With a controlled
historical fixture clock and chart-derived roster in a temporary registry,
9 seals registered and reopened, 9 duplicates rejected, 8 common settled
races / 24 settled model results / 3 PASS decisions. The unmodified live-clock
CLI refused the completed PP and created no capture. Neither fixture nor
chart-derived selections enter the prospective research ledger. 15 targeted
unit tests pass; the genuine pre-race capture and device workflow remain open.
