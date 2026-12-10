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

## Mandatory comparison modes
- Default direct model comparison: common eligible races, intersection across all explicitly selected model/version pairs, after identical track/date/surface/distance filters and official verification. Pairwise comparisons must label their own distinct sample.
- Alternative: all eligible races per model/version, explicitly labeled unequal samples; show eligible count, excluded count and coverage.
- Show common race count, date range, model-specific exclusions and excluded race identities/reasons. Never treat missing or PASS as losses.
- For equal-spend comparison use the same common race set and identical expenditure or clearly labeled normalization; distinguish equal race coverage from equal spend.
- Apply the selected sample consistently to winners, exacta hits, stake, returns, ROI, drawdown and losing streaks. No mixing model versions or duplicate Morning Line results.
- Acceptance: unequal provider coverage, PASS, surface restrictions, three-way intersection, empty intersection, duplicate records, and differing wager costs; verify totals independently against the selected race keys.

## Verified race chronology
- Extract actual post time from the matching official Equibase chart, retain original text and source reference, and resolve local date/time using verified track IANA timezone and explicit chart timezone when available.
- Store offset-aware timestamp and UTC equivalent separately from scheduled post time and capture time. Reject ambiguous DST, missing AM/PM, conflicting chart timestamps and unknown timezone rather than guessing.
- Existing records without verified actual post time remain eligible for ordinary ROI; label chronological risk metrics approximate when any selected race lacks verified timing. Simultaneous timestamps require explicit tie handling.
- Test actual chart formats, cross-track timezone conversion, DST, missing/ambiguous time, conflicts and legacy backup restoration. Preserve original evidence and do not change live models.

## Confidence research protocol
- Keep flat stakes as the control. Test each pre-race signal separately before combinations: RR score gap >= 0.20, RR/Contender first-choice agreement, PP and morning-line first-choice agreement, and synthetic-only RR-Tapeta/Tapeta-Native agreement. Do not assume these signals are independent or calibrated probabilities.
- Separate winner prediction from wager profitability. Morning line is not a live price; final odds/payouts may settle historical returns but must not select or size a retrospective wager as if known before betting.
- Missing scores or model references are unknown, not disagreement. Compare on common eligible races with available signal evidence; report unknown coverage separately.
- Research flat stakes versus confidence tiers using equal total theoretical spend on identical races, preserving original stakes and showing normalization, drawdown, longest losing streak, sample sizes and ROI. No automatic live stake recommendations.
- Freeze thresholds before evaluating later untouched cards; report track/surface splits and uncertainty. Do not promote a confidence rule based solely on in-sample ROI.

## Release scope decision — December 7, 2026
User prioritizes completion over additional research. Confidence-based wagering research and implementation are deferred to the post-release backlog; the confidence protocol above is retained for future work, not an initial release acceptance gate. Complete fixed and configurable wagers, Prime Power hybrid, locked PP60-D15, historical archive integration, actual-data validation and private deployment/acceptance first. Automatic schedule retrieval is not an initial release blocker; retain verified/inferred/approximate chronology labels and never invent missing timing. Live formulas remain locked.
