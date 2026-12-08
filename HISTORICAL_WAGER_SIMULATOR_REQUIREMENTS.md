# Historical wagering simulator — release requirements

Prerequisite: actual historical settlement parity and archive integrity acceptance.
Keep original rankings, official charts, model versions and live model formulas unchanged.
Separate configurable strategy definitions from historical evidence and settlement.

## Controls and settlement
- Independent win/place stakes and exacta ticket denomination; zero disables a wager.
- Ordered rank tickets, boxes, wider rank coverage, Prime Power companion and locked PP60-D15 rules.
- Deduplicate identical ordered tickets; never silently substitute missing ranks or references.
- Preserve PASS, scratch, FTS and official verification policies. Missing payouts are unavailable, not zero returns.
- Use official payout denomination; distinguish theoretical scaling from actual track minimums.
- Saved named, versioned strategies; change assumptions without reimporting cards.
- Confidence signals are optional research filters, not changes to model scores.
- Compare identical eligible race samples and equal spend separately; show exclusions and coverage.
- Report per-model/version stake, returns, net, ROI, win/exacta hit rates, chronological losing streak and peak-to-trough drawdown. Do not aggregate alternative model versions as one strategy.
- Chronology must use verified post times when available; label date/race ordering approximations.

## Acceptance
1. Existing three fixed strategies reproduce historical settlement exactly.
2. Changing stakes scales returns correctly subject to rounding and denomination.
3. Exacta boxes, ordered tickets, duplicates, missing companions and zero stakes tested.
4. PP60-D15 matches locked rules including scratch elevation.
5. Equal-spend comparisons disclose race coverage and normalization.
6. Saved strategy round trip, reload and database backup/restore do not alter evidence.
7. Actual historical batches and physical iPad/Dell acceptance before release.
8. No public publishing or live model changes.
