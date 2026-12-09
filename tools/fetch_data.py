#!/usr/bin/env python3
"""Fetch prices + news for the watchlist and write data.json. Standard library only."""
import json, re, sys, time, urllib.request, urllib.parse, xml.etree.ElementTree as ET
from datetime import datetime, timezone

WATCHLIST = ["NVDA","AAPL","MSFT","TSLA","AMZN","GOOGL","META","AMD","PLTR","NFLX"]
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}

POS = set("beat beats surge surges soar soars jump jumps rally rallies record growth gain gains profit upgrade upgrades strong boost wins win rises rise climbs bullish outperform breakthrough approval expands partnership".split())
NEG = set("miss misses fall falls drop drops plunge plunges slump slumps loss losses downgrade downgrades weak cut cuts lawsuit probe investigation recall fear fears bearish decline declines warns warning layoffs ban fine crash tumbles".split())

def get(url, tries=3):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=15).read()
        except Exception as e:
            err = e; time.sleep(1 + i)
    raise err

def sentiment(text):
    words = re.findall(r"[a-z]+", text.lower())
    p = sum(w in POS for w in words); n = sum(w in NEG for w in words)
    return (p > n) - (p < n)

def sma(v,n,i=None):
    i=len(v) if i is None else i
    return sum(v[i-n:i])/n if i>=n else None

def rsi(v,n=14):
    if len(v)<n+1: return None
    g=l=0
    for i in range(len(v)-n,len(v)):
        d=v[i]-v[i-1]
        if d>0: g+=d
        else: l-=d
    return 100.0 if l==0 else round(100-100/(1+g/l),1)

def cross(v):
    # returns 'golden'/'death' if SMA50 crossed SMA200 within last 5 days
    if len(v)<206: return None
    for k in range(0,5):
        i=len(v)-k
        a1,b1=sma(v,50,i),sma(v,200,i); a0,b0=sma(v,50,i-1),sma(v,200,i-1)
        if a0<=b0 and a1>b1: return 'golden'
        if a0>=b0 and a1<b1: return 'death'
    return None

def prices(sym):
    j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=1y&interval=1d"))
    r = j["chart"]["result"][0]; q = r["indicators"]["quote"][0]; m = r["meta"]
    rows = [(t, c, v) for t, c, v in zip(r["timestamp"], q["close"], q["volume"]) if c is not None]
    closes = [round(c, 2) for _, c, _ in rows]; vols = [v or 0 for _, _, v in rows]
    price = m.get("regularMarketPrice", closes[-1]); prev = closes[-2] if len(closes) > 1 else price
    avgv = sum(vols[-21:-1]) / max(1, len(vols[-21:-1]))
    rets = [(closes[i]/closes[i-1]-1) for i in range(1, len(closes))]
    sd = (sum(x*x for x in rets[-60:]) / max(1, len(rets[-60:]))) ** .5 or 1e-9
    return {"price": round(price, 2), "prev": prev, "changePct": round((price/prev-1)*100, 2),
            "dates": [t for t, _, _ in rows][-250:], "closes": closes[-250:],
            "volRatio": round(vols[-1]/avgv, 2) if avgv else 1,
            "moveSigma": round(((price/prev-1))/sd, 2), "name": m.get("shortName") or sym,
            "marketState": m.get("marketState", ""),
            "rsi": rsi(closes), "sma20": sma(closes,20), "sma50": sma(closes,50), "sma200": sma(closes,200), "cross": cross(closes)}

def news(sym):
    q = urllib.parse.quote(f"{sym} stock")
    root = ET.fromstring(get(f"https://news.google.com/rss/search?q={q}+when:3d&hl=en-US&gl=US&ceid=US:en"))
    out = []
    for it in root.iter("item"):
        t = it.findtext("title") or ""
        out.append({"title": t, "link": it.findtext("link"), "date": it.findtext("pubDate"),
                    "source": (it.findtext("source") or ""), "s": sentiment(t)})
        if len(out) >= 6: break
    return out

def main():
    data = {"updated": datetime.now(timezone.utc).isoformat(), "stocks": {}}
    for s in WATCHLIST:
        try:
            d = prices(s)
            try: d["news"] = news(s)
            except Exception as e: d["news"] = []; print("news fail", s, e, file=sys.stderr)
            sc = sum(n["s"] for n in d["news"])
            d["sentiment"] = sc
            d["signals"] = []
            if d["volRatio"] >= 1.8: d["signals"].append({"type": "volume", "v": d["volRatio"], "text": f"Volume {d['volRatio']}x the 20-day average", "level": min(95, int(40 + d["volRatio"]*15))})
            if abs(d["moveSigma"]) >= 2: d["signals"].append({"type": "move", "v": d["changePct"], "z": abs(d["moveSigma"]), "text": f"Move of {d['changePct']}% is {abs(d['moveSigma'])} standard deviations", "level": min(95, int(40 + abs(d["moveSigma"])*15))})
            if abs(sc) >= 3: d["signals"].append({"type": "news", "v": sc, "text": ("Mostly positive" if sc > 0 else "Mostly negative") + " headlines", "level": 55})
            if d["rsi"] is not None and d["rsi"] >= 70: d["signals"].append({"type": "rsi", "v": d["rsi"], "text": "RSI high", "level": 50})
            if d["rsi"] is not None and d["rsi"] <= 30: d["signals"].append({"type": "rsi", "v": d["rsi"], "text": "RSI low", "level": 50})
            if d["cross"]: d["signals"].append({"type": d["cross"], "v": 0, "text": d["cross"], "level": 60})
            data["stocks"][s] = d
        except Exception as e:
            print("FAIL", s, e, file=sys.stderr)
    if not data["stocks"]: sys.exit("no data")
    json.dump(data, open(__import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "..", "docs", "data.json"), "w"), separators=(",", ":"))
    print("ok", len(data["stocks"]), "stocks")
main()
