# Bug log
| # | Found | Bug | Status |
|---|-------|-----|--------|
| 1 | v0.1 | Mobile: page overflowed sideways, columns cut off | Fixed v0.2 (hide sparkline/name on small screens, scroll wrappers) |
| 2 | v0.1 | Signals shown in English inside Hebrew UI | Fixed v0.2 |
| 3 | v0.1 | Chart date labels ("Dec 25") ambiguous | Fixed v0.2 (shows Dec 2025) |
| 4 | v0.2 | Yahoo blocks requests without a browser User-Agent (429) | Handled in fetch_data.py |
| 5 | v0.2 | Stooq needs a JS challenge, unusable | Not used |
| 6 | v0.2 | none found in v0.3 test run, 8/8 selftest | ok |
Open/known: sentiment is a simple word count on headlines (weak); data is delayed; no auto-test of scheduled refresh until hosted.
Self-test: open index.html?selftest, result is shown in the page title (8 PASS in v0.2).

## v0.4
| # | Bug | Status |
|---|-----|--------|
| 7 | Portfolio lived only in one browser, no backup, no way to move it | Fixed: save with backup copy, export/import file, transfer link |
| 8 | Chart axis labels clipped in Hebrew (RTL) layout | Fixed: canvas forced LTR |
| 9 | Self-test "sell all" failed after backup restore (test assumed newest state) | Fixed in test; backup is one save behind by design |
Tests: 10/10 self-test (incl. reload, data.json refresh, corrupt storage fallback) + real browser restart test with screenshot.
