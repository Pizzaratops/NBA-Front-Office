#!/usr/bin/env python3
"""
update_data.py
──────────────
Lädt die komplette Google-Sheet-Arbeitsmappe (als .xlsx-Export) herunter und
baut daraus data/data.json komplett neu auf, damit die Webseite (index.html)
automatisch aktuelle Zahlen anzeigt.

Wird 3x täglich von .github/workflows/update-data.yml ausgeführt.

Struktur des Sheets (ein Tab pro Team + FA26 + Finances + CtrlPanel):
  - Team-Tabs (ATL, BOS, ... WA):
      Zeile 1: Team-Vollname
      Zeile 2: Header (GM: ..., CAP HIT, 2026-27, 2027-28, 2028-29, 2029-30,
               2030-31, 2031-32, QO, PG, SG, SF, PF, C, TRADABLE ALONE,
               TRADABLE AGGREGATED, SIGNED USING, LB, EB, NB, NOTES)
      Zeile 3+: Spieler (aktiver Kader, Two-way Players, Waived Players),
                Spalte A der 3. Zeile enthält zusätzlich die "direction"
                (z.B. "Rebuild", "Contender", ...)
      Danach eine Zeile "$ | Total salaries | <Summe>"
  - Finances-Tab: 'Owner cap' und 'Left under owner cap' pro Team
  - CtrlPanel-Tab: Salary Cap / Tax / Aprons / Average Salary (Label in
    Spalte D, Wert in Spalte E)
  - FA26-Tab: alle relevanten Spieler mit 25/26 FPG-Wert; "echte" Free
    Agents sind alle, die in KEINEM Team-Tab als Spieler auftauchen.

Team-Farben, Vollnamen und Coach-Namen stehen nicht im Sheet und werden
daher aus TEAM_META (unten) übernommen bzw. aus der bestehenden
data/data.json beibehalten, falls dort schon etwas gepflegt wurde.
"""

import io
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone

import openpyxl

# ── KONFIGURATION ────────────────────────────────────────────────────────
SHEET_ID = "1REnOtl5b7IQSbxBaeGPPs6KnPwhHmwY8vltQcVh6jgQ"

DATA_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "data.json")

TEAM_ABBRS = [
    "ATL", "BOS", "BRK", "CHA", "CHI", "CLE", "DAL", "DEN", "DET", "GS",
    "HOU", "IND", "LAC", "LAL", "MEM", "MIA", "MIL", "MIN", "NOP", "NY",
    "OKC", "ORL", "PHI", "PHX", "POR", "SAC", "SAS", "TOR", "UT", "WA",
]

# Spalten (0-indiziert) mit Positions-Flags in den Team-Tabs.
POS_COLS = [10, 11, 12, 13, 14]
POS_LABELS = ["PG", "SG", "SF", "PF", "C"]

# Statische Team-Infos, die NICHT im Sheet stehen (Farben, Vollname, Coach).
# Werden als Fallback benutzt bzw. mit bestehender data.json gemerged.
TEAM_META = {
    "ATL": {"name": "Atlanta Hawks", "c1": "#E03A3E", "c2": "#C1D32F", "coach": ""},
    "BOS": {"name": "Boston Celtics", "c1": "#007A33", "c2": "#BA9653", "coach": ""},
    "BRK": {"name": "Brooklyn Nets", "c1": "#000000", "c2": "#AAAAAA", "coach": ""},
    "CHA": {"name": "Charlotte Hornets", "c1": "#1D1160", "c2": "#00788C", "coach": "Stan Van Gundy"},
    "CHI": {"name": "Chicago Bulls", "c1": "#CE1141", "c2": "#000000", "coach": ""},
    "CLE": {"name": "Cleveland Cavaliers", "c1": "#860038", "c2": "#FDBB30", "coach": ""},
    "DAL": {"name": "Dallas Mavericks", "c1": "#00538C", "c2": "#B8C4CA", "coach": "Rick Carlisle"},
    "DEN": {"name": "Denver Nuggets", "c1": "#0E2240", "c2": "#FEC524", "coach": "Andre Miller"},
    "DET": {"name": "Detroit Pistons", "c1": "#C8102E", "c2": "#006BB6", "coach": ""},
    "GS": {"name": "Golden State Warriors", "c1": "#1D428A", "c2": "#FFC72C", "coach": ""},
    "HOU": {"name": "Houston Rockets", "c1": "#CE1141", "c2": "#C4CED4", "coach": ""},
    "IND": {"name": "Indiana Pacers", "c1": "#002D62", "c2": "#FDBB30", "coach": "Rick Carlisle"},
    "LAC": {"name": "LA Clippers", "c1": "#C8102E", "c2": "#1D428A", "coach": ""},
    "LAL": {"name": "Los Angeles Lakers", "c1": "#552583", "c2": "#FDB927", "coach": ""},
    "MEM": {"name": "Memphis Grizzlies", "c1": "#5D76A9", "c2": "#12173F", "coach": ""},
    "MIA": {"name": "Miami Heat", "c1": "#98002E", "c2": "#F9A01B", "coach": ""},
    "MIL": {"name": "Milwaukee Bucks", "c1": "#00471B", "c2": "#EEE1C6", "coach": ""},
    "MIN": {"name": "Minnesota Timberwolves", "c1": "#0C2340", "c2": "#236192", "coach": ""},
    "NOP": {"name": "New Orleans Pelicans", "c1": "#0C2340", "c2": "#C8102E", "coach": ""},
    "NY": {"name": "New York Knicks", "c1": "#006BB6", "c2": "#F58426", "coach": "Quin Snyder"},
    "OKC": {"name": "OKC Thunder", "c1": "#007AC1", "c2": "#EF3B24", "coach": ""},
    "ORL": {"name": "Orlando Magic", "c1": "#0077C0", "c2": "#C4CED4", "coach": ""},
    "PHI": {"name": "Philadelphia 76ers", "c1": "#006BB6", "c2": "#ED174C", "coach": "Ime Udoka"},
    "PHX": {"name": "Phoenix Suns", "c1": "#1D1160", "c2": "#E56020", "coach": "Jeff Hornacek"},
    "POR": {"name": "Portland Trail Blazers", "c1": "#E03A3E", "c2": "#000000", "coach": ""},
    "SAC": {"name": "Sacramento Kings", "c1": "#5A2D81", "c2": "#63727A", "coach": ""},
    "SAS": {"name": "San Antonio Spurs", "c1": "#8A8D8F", "c2": "#000000", "coach": ""},
    "TOR": {"name": "Toronto Raptors", "c1": "#CE1141", "c2": "#000000", "coach": "Jeff Van Gundy"},
    "UT": {"name": "Utah Jazz", "c1": "#002B5C", "c2": "#F9A01B", "coach": ""},
    "WA": {"name": "Washington Wizards", "c1": "#002B5C", "c2": "#E31837", "coach": ""},
}

# Team-Vollname (wie er im Finances-Tab steht) → Abkürzung.
NAME_TO_ABBR = {
    "Atlanta Hawks": "ATL", "Boston Celtics": "BOS", "Brooklyn Nets": "BRK",
    "Charlotte Hornets": "CHA", "Chicago Bulls": "CHI", "Cleveland Cavaliers": "CLE",
    "Dallas Mavericks": "DAL", "Denver Nuggets": "DEN", "Detroit Pistons": "DET",
    "Golden State Warriors": "GS", "Houston Rockets": "HOU", "Indiana Pacers": "IND",
    "LA Clippers": "LAC", "Los Angeles Clippers": "LAC", "Los Angeles Lakers": "LAL",
    "Memphis Grizzlies": "MEM", "Miami Heat": "MIA", "Milwaukee Bucks": "MIL",
    "Minnesota Timberwolves": "MIN", "New Orleans Pelicans": "NOP",
    "New York Knicks": "NY", "OKC Thunder": "OKC", "Oklahoma City Thunder": "OKC",
    "Orlando Magic": "ORL", "Philadelphia 76ers": "PHI", "Phoenix Suns": "PHX",
    "Portland Trail Blazers": "POR", "Sacramento Kings": "SAC",
    "San Antonio Spurs": "SAS", "Toronto Raptors": "TOR", "Utah Jazz": "UT",
    "Washington Wizards": "WA",
}

# Default my_teams, falls in der bestehenden data.json noch nichts steht.
DEFAULT_MY_TEAMS = ["PHI", "UT"]


# Mögliche andere Tab-Namen je Team (Sheet-Schreibweisen ändern sich gelegentlich).
TAB_ALIASES = {
    "BRK": ["BKN", "Brooklyn"], "GS": ["GSW", "GOS", "Golden State", "Warriors"],
    "NOP": ["NO", "NOR", "New Orleans"], "NY": ["NYK", "New York", "Knicks"],
    "PHX": ["PHO", "Phoenix"], "SAS": ["SA", "San Antonio"],
    "UT": ["UTA", "UTAH", "Utah", "Jazz"], "WA": ["WAS", "WSH", "Washington", "Wizards"],
}


def find_team_tab(wb, abbr):
    """Findet den Tab eines Teams: exakt, dann ohne Groß/Klein/Leerzeichen, dann Aliasse."""
    if abbr in wb.sheetnames:
        return abbr
    norm = lambda x: re.sub(r"[^a-z0-9]", "", str(x).lower())
    by_norm = {norm(n): n for n in wb.sheetnames}
    for cand in [abbr] + TAB_ALIASES.get(abbr, []) + [TEAM_META.get(abbr, {}).get("name", "")]:
        if cand and norm(cand) in by_norm:
            return by_norm[norm(cand)]
    # Tab, dessen erste Zeile den Team-Vollnamen enthält
    full = TEAM_META.get(abbr, {}).get("name", "").lower()
    for n in wb.sheetnames:
        try:
            v = wb[n].cell(row=1, column=1).value
        except Exception:
            continue
        if full and isinstance(v, str) and full in v.lower():
            return n
    return None


# ── Fantrax als Ergänzung für Lücken im Sheet ─────────────────────────────
# Öffentliche Fantrax-API (keine Anmeldung, aus GitHub Actions erreichbar):
# alle NBA-Spieler mit Position. Füllt Positionen, die im Sheet fehlen ("?").
FANTRAX_PLAYERS_URL = "https://www.fantrax.com/fxea/general/getPlayerIds?sport=NBA"
FX_POS = {"PG": ["PG"], "SG": ["SG"], "SF": ["SF"], "PF": ["PF"], "C": ["C"],
          "G": ["PG", "SG"], "F": ["SF", "PF"], "GF": ["SG", "SF"], "FC": ["PF", "C"]}


def norm_name(n):
    import unicodedata
    n = unicodedata.normalize("NFD", str(n)).encode("ascii", "ignore").decode().lower()
    n = re.sub(r"[^a-z ]", "", n)
    n = re.sub(r"\s+(jr|sr|ii|iii|iv)$", "", n.strip())
    return re.sub(r"\s+", " ", n)


def fetch_fantrax_positions():
    try:
        req = urllib.request.Request(FANTRAX_PLAYERS_URL, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        print(f"  ⚠️ Fantrax nicht erreichbar ({e}) — Positionslücken bleiben.", file=sys.stderr)
        return {}
    out = {}
    for v in (data or {}).values():
        raw = str(v.get("name") or "")
        name = " ".join(reversed([x.strip() for x in raw.split(",", 1)])) if "," in raw else raw
        pos = []
        for x in re.split(r"[,/ ]+", str(v.get("position") or "")):
            for y in FX_POS.get(x.strip().upper(), []):
                if y not in pos:
                    pos.append(y)
        if name and pos:
            out[norm_name(name)] = "/".join(sorted(pos, key=POS_LABELS.index))
    print(f"  Fantrax: {len(out)} Spieler mit Position geladen.")
    return out


def workbook_export_url(sheet_id: str) -> str:
    # Lädt die GESAMTE Arbeitsmappe (alle Tabs) als .xlsx - keine gid nötig.
    return f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=xlsx"


def fetch_workbook(url: str) -> openpyxl.Workbook:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = resp.read()
    return openpyxl.load_workbook(io.BytesIO(raw), data_only=True)


def num(v):
    """Wandelt einen Zellwert robust in int um (oder None)."""
    if v is None or v == "":
        return None
    try:
        return int(v)
    except (TypeError, ValueError):
        try:
            return int(float(str(v).replace("$", "").replace(",", "").strip()))
        except (TypeError, ValueError):
            return None


def parse_gm(raw) -> str:
    if not raw:
        return ""
    text = re.sub(r"(?i)^\s*GM:\s*", "", str(raw))
    return text.split(",")[0].strip()


# Hintergrundfarben der Gehaltszellen (Legende in jedem Team-Tab, Spalte G):
# Player Option, Team Option, QO submitted, Non Guaranteed. Die Farben
# schwanken leicht (FFD966/FFD666/FFD466), deshalb nächste Legendenfarbe.
OPT_COLORS = {"PO": (0xFF, 0xD9, 0x66), "TO": (0xCC, 0xCC, 0xCC), "QO": (0xD7, 0xFF, 0x00),
              "NG": (0x9F, 0xC5, 0xE8)}
YEAR_KEYS = ["26", "27", "28", "29", "30", "31"]  # Spalten D..I


def cell_flag(cell):
    """Option/Garantie-Status einer Gehaltszelle aus der Füllfarbe (None = normal)."""
    try:
        f = cell.fill
        if not f or f.fill_type is None or f.fgColor is None or f.fgColor.type != "rgb":
            return None
        rgb = str(f.fgColor.rgb)[-6:]
        r, g, b = int(rgb[0:2], 16), int(rgb[2:4], 16), int(rgb[4:6], 16)
    except Exception:
        return None
    if (r, g, b) == (255, 255, 255):
        return None
    best, dist = None, 10 ** 9
    for k, (R, G, B) in OPT_COLORS.items():
        d = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2
        if d < dist:
            best, dist = k, d
    return best if dist <= 60 ** 2 else None


def txt(v):
    if v is None:
        return None
    if hasattr(v, "strftime"):
        return v.strftime("%Y-%m-%d")
    t = str(v).strip()
    return t or None


def parse_team_sheet(ws):
    """Liest einen Team-Tab.

    Gibt (direction, gm, players, total_salary, extra) zurück:
      players  = aktiver Kader (ohne Two-way, ohne Waived)
      extra    = {two_way, waived, dead_money, exceptions}
    Optionen (PO/TO), QO und nicht garantierte Jahre kommen aus den Zellfarben.
    """
    direction_raw = ws.cell(row=3, column=1).value
    direction = direction_raw.strip() if isinstance(direction_raw, str) else ""
    gm = parse_gm(ws.cell(row=2, column=1).value)

    players, two_way, waived = [], [], []
    total_salary = None
    section = "roster"
    end_row = ws.max_row
    for r in range(3, ws.max_row + 1):
        label = ws.cell(row=r, column=1).value
        if isinstance(label, str):
            ll = label.lower()
            if "two-way" in ll or "two way" in ll:
                section = "two_way"
            elif "waived" in ll:
                section = "waived"
        col1 = ws.cell(row=r, column=2).value
        if isinstance(col1, str) and col1.strip() == "Total salaries":
            # Spalte D = "2026-27" (aktuelle Saison) — für Cap/Apron maßgeblich
            total_salary = num(ws.cell(row=r, column=4).value)
            end_row = r
            break
        if not isinstance(col1, str) or not col1.strip():
            continue

        name = col1.strip()
        row = [ws.cell(row=r, column=c).value for c in range(1, 23)]

        if section == "two_way":
            # Gehaltsspalten enthalten hier Vertragsjahre (1/2), keine Dollar
            two_way.append({"name": name, "years": num(row[3]), "note": txt(row[6])})
            continue

        flags = {YEAR_KEYS[i]: cell_flag(ws.cell(row=r, column=4 + i)) for i in range(6)}
        flags = {k: v for k, v in flags.items() if v}
        pos_flags = [POS_LABELS[i] for i, c in enumerate(POS_COLS) if row[c] not in (None, "")]
        pos = "/".join(pos_flags) if pos_flags else "?"

        bird = None
        if row[18] not in (None, ""):
            bird = "Full"
        elif row[19] not in (None, ""):
            bird = "Early"
        elif row[20] not in (None, ""):
            bird = "Non"

        signed_via = row[17].strip() if isinstance(row[17], str) and row[17].strip() else None
        opt_years = sorted(k for k, v in flags.items() if v in ("PO", "TO"))
        entry = {
            "name": name,
            "pos": pos,
            "sal_26": num(row[3]),
            "sal_27": num(row[4]),
            "sal_28": num(row[5]),
            "sal_29": num(row[6]),
            "sal_30": num(row[7]),
            "sal_31": num(row[8]),
            "qo": num(row[9]),
            "bird": bird,
            "signed_via": signed_via,
            "tradable_alone": bool(row[15]),
            "tradable_agg": bool(row[16]),
            "trade_note": " / ".join(x for x in (txt(row[15]), txt(row[16])) if x) or None,
            "notes": txt(row[21]),
            # erste Option (für Badge/Filter) + alle markierten Jahre
            "opt": flags[opt_years[0]] if opt_years else None,
            "opt_year": ("20" + opt_years[0] + "-" + str(int(opt_years[0]) + 1)) if opt_years else None,
            "flags": flags or None,
        }
        if section == "waived":
            waived.append(entry)
        else:
            players.append(entry)

    if total_salary is None:
        total_salary = sum((p["sal_26"] or 0) for p in players + waived)

    # ── Block unter „Total salaries“: Tax, Exceptions, Cap Space ──
    ex = {"tpes": []}
    block = None
    for r in range(end_row, min(ws.max_row, end_row + 45) + 1):
        a = ws.cell(row=r, column=1).value
        b = ws.cell(row=r, column=2).value
        c = ws.cell(row=r, column=3).value
        d = ws.cell(row=r, column=4).value
        if isinstance(a, str) and a.strip():
            block = a.strip().lower()
        bl = str(b).strip().lower() if isinstance(b, str) else ""
        if bl == "tax payer?":
            ex["taxpayer"] = str(c).strip().lower() == "yes"
        elif bl == "cap room?":
            ex["cap_room"] = str(c).strip().lower() == "yes"
        elif bl.startswith("bae/mle/s&t"):
            ex["hard_cap"] = num(d)
        elif block and block.startswith("bi-annual") and bl == "left":
            ex["bae_left"] = num(d)
        elif block and block.startswith("disabled") and bl == "left":
            ex["dpe_left"] = num(d)
        elif block and block.startswith("traded player") and num(b):
            ex["tpes"].append({"amount": num(b), "expires": txt(d)})
        elif block and block.startswith("mid-level"):
            if "granted" in bl and str(d).strip().lower() == "yes":
                ex["mle_type"] = b.replace(" granted", "").strip()
            if bl == "left":
                ex["mle_left"] = num(d)
        elif block and block.startswith("cap space"):
            ex["cap_space"] = num(d)
        elif block and block.startswith("roster charge"):
            ex["roster_charge"] = num(d)

    extra = {
        "two_way": two_way,
        "waived": waived,
        "dead_money": sum((p["sal_26"] or 0) for p in waived),
        "exceptions": ex,
    }
    return direction, gm, players, total_salary, extra


def parse_finances(wb) -> dict:
    ws = wb["Finances"]
    header = [c.value for c in ws[1]]
    try:
        idx_owner_cap = header.index("Owner cap")
        idx_left = header.index("Left under owner cap")
    except ValueError:
        print("  ⚠️ 'Finances'-Tab hat unerwartete Spalten, überspringe Owner Caps.", file=sys.stderr)
        return {}

    owner_caps = {}
    for row in ws.iter_rows(min_row=2, values_only=True):
        team_name = row[0]
        if not team_name:
            continue
        abbr = NAME_TO_ABBR.get(str(team_name).strip())
        if not abbr:
            continue
        owner_caps[abbr] = {
            "owner_cap": num(row[idx_owner_cap]),
            "left": num(row[idx_left]),
        }
    return owner_caps


def parse_finances_full(wb) -> dict:
    """Finances-Tab: je Team FO Hard Cap (früher „Owner cap“), Hard-Cap-Auslöser,
    MLE/BAE-Status und ALLE Traded Player Exceptions (bis zu 3 je Team) mit Ablauf."""
    ws = wb["Finances"]
    rows = list(ws.iter_rows(min_row=1, max_row=40, values_only=True))
    head = [str(h or "").strip() for h in rows[0]]
    out = {}
    for row in rows[1:]:
        abbr = NAME_TO_ABBR.get(str(row[0] or "").strip())
        if not abbr:
            continue
        tpes = []
        for i, h in enumerate(head):
            if h == "Trade Exception" and i < len(row):
                amt = num(row[i])
                exp = row[i + 1] if i + 1 < len(row) else None
                if amt and amt > 0:
                    tpes.append({"amount": amt, "expires": txt(exp)})
        def col(name):
            for i, h in enumerate(head):
                if h.lower().startswith(name.lower()) and i < len(row):
                    return row[i]
            return None
        out[abbr] = {
            "fo_hard_cap": num(col("Owner cap")),
            "salary_wo_holds": num(col("Team salary")),
            "hard_cap_trigger": txt(col("Hard cap by")),
            "mle_status": txt(col("MLE lost")),
            "bae_status": txt(col("BAE")),
            "tpes": tpes,
        }
    return out


def parse_ctrlpanel(wb) -> dict:
    ws = wb["CtrlPanel"]
    label_map = {
        "salary cap": "cap",
        "luxury tax threshold": "tax",
        "first apron": "apron1",
        "second apron": "apron2",
        "average salary": "avgSal",
        "bi-annual exception": "bae",
        "mid level exception": "mle",
        '"mini" mle, tax payers': "mini_mle",
        "room mle": "room_mle",
        "roster charge": "roster_charge",
        "1y vet min": "vet_min_1y",
        "2y vet min": "vet_min_2y",
    }
    cba = {}
    for row in ws.iter_rows(values_only=True):
        if len(row) < 5:
            continue
        label = row[3]
        if isinstance(label, str) and label.strip().lower() in label_map:
            cba[label_map[label.strip().lower()]] = num(row[4])
    return cba


def parse_calendar(wb) -> dict:
    """Liga-Kalender: Kopf „2026/27 FO Calendar“, darunter Datum | Text.

    Das Datum steht mal als echtes Datum, mal als Text („August 1“) im Sheet.
    Der Kalender läuft von Mai bis März, das Jahr ergibt sich aus dem Kopf.
    """
    ws = wb["Calendar"]
    season, events = None, []
    for row in ws.iter_rows(values_only=True):
        cells = [c for c in row if c not in (None, "") and str(c).strip()]
        if season is None:
            m = re.search(r"(20\d\d)\s*/\s*\d\d", " ".join(str(c) for c in cells))
            if m:
                season = int(m.group(1))
                continue
        if len(cells) < 2:
            continue
        when, text = cells[0], str(cells[1]).strip()
        if isinstance(when, datetime):
            md = when.strftime("%m-%d")
        else:
            m = re.match(r"([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})\b", str(when).strip())
            if not m:
                continue
            try:
                md = datetime.strptime(f"2024 {m.group(1).title()} {m.group(2)}", "%Y %b %d").strftime("%m-%d")
            except ValueError:
                continue
        events.append({"md": md, "text": text})
    if season is None or len(events) < 5:
        raise ValueError("Kalender nicht erkannt")
    return {"season": season, "events": events}


def parse_fa26(wb, rostered: dict) -> list:
    """Liest den FA26-Tab komplett aus.

    `rostered` ist ein dict {Spielername: Team-Abkürzung} für alle Spieler,
    die auf einem Team-Roster stehen. Statt diese Spieler auszufiltern,
    markieren wir sie mit `signed_team`, damit man auf der Webseite sieht:
    "steht zwar im FA-Pool des Sheets, ist aber schon vergeben".
    """
    ws = wb["FA26"]
    fas = []
    for row in ws.iter_rows(min_row=2, values_only=True):
        name = row[0]
        if not isinstance(name, str) or not name.strip():
            continue
        name = name.strip()
        fpg_raw = row[2] if len(row) > 2 else None
        try:
            fpg = round(float(fpg_raw), 2) if fpg_raw is not None else None
        except (TypeError, ValueError):
            fpg = None
        fas.append({
            "name": name,
            "age": num(row[1]) if len(row) > 1 else None,
            "fpg": fpg,
            "signed_team": rostered.get(name),
        })
    fas.sort(key=lambda p: (p["fpg"] is None, -(p["fpg"] or 0)))
    return fas


def build_data(wb, existing: dict) -> dict:
    teams = {}
    directions = {}
    rostered = {}  # Spielername -> Team-Abkürzung

    stale = []
    for abbr in TEAM_ABBRS:
        tab = find_team_tab(wb, abbr)
        if not tab:
            # Tab fehlt/umbenannt: alten Stand behalten statt das Team zu verlieren
            old_team = existing.get("teams", {}).get(abbr)
            print(f"  ⚠️ Tab für '{abbr}' nicht gefunden (Kandidaten: {TAB_ALIASES.get(abbr, [])}). "
                  f"{'Behalte alten Stand.' if old_team else 'Kein alter Stand vorhanden.'}", file=sys.stderr)
            if old_team:
                teams[abbr] = {**old_team, "stale": True}
                directions[abbr] = existing.get("directions", {}).get(abbr, "")
                for p in old_team.get("players", []):
                    rostered[p["name"]] = abbr
                stale.append(abbr)
            continue
        if tab != abbr:
            print(f"  ↪ '{abbr}' aus Tab '{tab}' gelesen.")
        ws = wb[tab]
        direction, gm, players, total_salary, extra = parse_team_sheet(ws)
        directions[abbr] = direction
        meta = TEAM_META.get(abbr, {})
        existing_team = existing.get("teams", {}).get(abbr, {})
        teams[abbr] = {
            "abbr": abbr,
            "name": meta.get("name", existing_team.get("name", abbr)),
            "c1": meta.get("c1", existing_team.get("c1", "#888888")),
            "c2": meta.get("c2", existing_team.get("c2", "#CCCCCC")),
            "coach": existing_team.get("coach", meta.get("coach", "")),
            "gm": gm,
            "players": players,
            "total_salary": total_salary,
            **extra,
        }
        for p in players + extra["waived"]:
            rostered[p["name"]] = abbr
        for p in extra["two_way"]:
            rostered[p["name"]] = abbr

    # Owner Cap ist laut Addendum Q71 seit 2024 abgeschafft → nicht mehr ausgeben
    owner_caps = {}
    # Positionslücken (im Sheet nicht markiert) aus Fantrax füllen
    missing = [p for t in teams.values() for p in t["players"] + t.get("waived", []) if p.get("pos") in (None, "", "?")]
    if missing:
        fx = fetch_fantrax_positions()
        filled = 0
        for p in missing:
            pos = fx.get(norm_name(p["name"]))
            if pos:
                p["pos"], p["pos_src"] = pos, "fantrax"
                filled += 1
        print(f"  Positionen ergänzt: {filled}/{len(missing)} aus Fantrax"
              + (f" — weiter offen: {[p['name'] for p in missing if p.get('pos') == '?']}" if filled < len(missing) else ""))
    try:
        finances = parse_finances_full(wb)
    except Exception as e:
        print(f"  ⚠️ Finances-Tab nicht lesbar: {e}", file=sys.stderr)
        finances = {}
    for abbr, f in finances.items():
        if abbr in teams:
            teams[abbr]["finances"] = f
    cba = parse_ctrlpanel(wb)
    fas = parse_fa26(wb, rostered)

    try:
        cal = parse_calendar(wb)
    except Exception as e:
        print(f"  ⚠️ Calendar-Tab nicht lesbar, behalte alten Stand: {e}", file=sys.stderr)
        cal = existing.get("calendar")

    my_teams = existing.get("my_teams") or DEFAULT_MY_TEAMS

    return {
        "directions": directions,
        "owner_caps": owner_caps,
        "teams": teams,
        "fas": fas,
        "my_teams": my_teams,
        "calendar": cal,
        "cba": cba or existing.get("cba", {}),
        "meta": {
            "last_updated": datetime.now(timezone.utc).isoformat(),
            "source": "Google Sheets (auto-fetch)",
            "teams_count": len(teams),
            "players_count": sum(len(t["players"]) for t in teams.values()),
            "fas_count": len(fas),
            "fas_available_count": sum(1 for f in fas if not f["signed_team"]),
            "stale_teams": stale,
            "sheet_tabs": list(wb.sheetnames),
        },
    }


def main() -> int:
    existing = {}
    if os.path.exists(DATA_PATH):
        with open(DATA_PATH, encoding="utf-8") as f:
            existing = json.load(f)

    url = workbook_export_url(SHEET_ID)
    print(f"→ Lade Arbeitsmappe von {url}")
    try:
        wb = fetch_workbook(url)
    except Exception as e:
        print(f"❌ Fehler beim Laden der Arbeitsmappe: {e}", file=sys.stderr)
        return 1

    print(f"  {len(wb.sheetnames)} Tabs gefunden: {wb.sheetnames}")
    data = build_data(wb, existing)

    with open(DATA_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")

    n_teams = len(data["teams"])
    n_players = sum(len(t["players"]) for t in data["teams"].values())
    print(f"✅ data/data.json aktualisiert: {n_teams} Teams, {n_players} Spieler, {len(data['fas'])} Free Agents.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
