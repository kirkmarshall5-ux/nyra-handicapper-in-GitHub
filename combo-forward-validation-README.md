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
- Run `node scripts/combo-forward-capture.mjs original-pp.pdf confirmation.json new-seal.json`.
  Capture refuses expired times and an existing output path. The underlying API
  allows an existing ledger for duplicate detection. Never create a second
  candidate for the same race; registry-level duplicate detection is a remaining
  integration gate.
- Retain the original PP, confirmation, and seal privately. Register **only the
  exact digest** in a dedicated GitHub issue before scheduled post. Do not
  publish the PP, horse rankings, user identities or private data. The live
  recorder is not wired to this draft yet.

## Settlement after official results
The evaluator checks the seal, all three locked model versions, complete ranks,
field and race conditions, ordinary positive payouts, chart source and chart
off-time, and receipt creation/update times preceding both scheduled and actual
post. Later scratches, changed surface/distance, conflicting or nonstandard
charts and missing off-time prevent settlement. Preserve original capture and
reason. PASS never inherits another model rank. A field below four cannot
support the comparison ticket.

**Trust boundary:** receipt object must come from the designated authenticated
GitHub API and official results must come from a trusted original chart parser.
Passing these pure-function checks is necessary but not sufficient to establish
an independent pre-race timestamp. These functions intentionally return
candidate/conditional labels and do not automatically record certified data.
A future integration must fetch and verify the receipt independently, deduplicate
registered races, keep USD/CAD distinct, and preserve append-only evidence. No
retroactive upgrade of retrospective captures. Never count synthetic tests or
the historical real-PDF parity test in the forward ledger.

## Tests
Run `node --test combo-forward-validation.test.mjs`. The checked source model
identities are Combined v2 shadow, CA-2 v1.0, Brisnet RR current locked version.
All data in committed tests are synthetic. Separate local real-PDF parity tests
are retrospective only. Requires future dated PP and actual independently issued
receipt plus chart to certify the first genuine forward observation.
