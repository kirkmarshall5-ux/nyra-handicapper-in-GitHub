# Historical database integrity gate

The archive is a primary research asset. Preserve original snapshots, official results, source provenance and model versions. Never silently replace a conflicting result.

## Acceptance requirements
- Identical reimports are idempotent.
- Complementary Brisnet and DRF imports for the same track/date can coexist after race identity, surface, distance and active field verification.
- Unavailable model placeholders must not overwrite valid rankings.
- Different rankings for the same model/version remain explicit conflicts; different versions remain separately recoverable.
- Official result disagreements are quarantined, not overwritten.
- No double counting of track/date/race/model/version in performance statistics.
- Partial or invalid imports cannot erase existing records.
- Export and restore reproduce original records and provenance.
- Inventory distinguishes original cards, races, providers, versions, missing charts and conflicts.
- Current-model retrospective replay is distinct from certified pre-race captures.
- Test 250, 500 and 1000 cards, including import, lookup, backup and restore on desktop and iPad.

## Implementation constraint
Current snapshot validation rejects duplicate model IDs within a race. Therefore version retention requires an explicit archive representation or separate immutable evidence records; do not simply append duplicate model IDs. Existing archive migration must be non-destructive and reversible. Live scoring and wagering formulas remain locked.
