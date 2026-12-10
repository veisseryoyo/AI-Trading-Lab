# AI Trading Lab

Two parts live in this repo:

1. **Trading Room (new, `docs/`)** - a static, Hebrew paper-money dashboard: 10 stocks, charts, news and sentiment, signals with a devil's-advocate line, a $100,000 fake portfolio, a decision journal, a backtest lab and a crisis simulator. Learning only, no real money. Cloud sync (Firebase, Google sign-in) is invite-only; a secret owner panel lives at `docs/admin.html`. Data refreshes automatically (`tools/fetch_data.py` + GitHub Actions). Bug log and changelog: `trading-room-notes/`.
2. **AI-Trading-Lab/ (original, untouched)** - Python backend (strategy, backtesting, risk, paper engine) and a Streamlit dashboard.
