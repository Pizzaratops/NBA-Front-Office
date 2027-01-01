# NBA Front Office (NBAFO)

https://pizzaratops.github.io/NBA-Front-Office/

Begleit-Tool für die NBAFO-Liga: Offseason-Guide, Roster-App (Kader, Gehälter, Optionen,
Exceptions), Free Agents, Trade Calculator/Finder und CBA-Tools. Stand der Doku: 02.11.2026.

## Seiten

| Datei | Inhalt |
|---|---|
| `index.html` | Startseite seit 01.01.2027: Jetzt, Termine, Geld, Kader, Mehr (`js/start.js`, `js/fristen.js`, `css/start.css`) |
| `guide.html` | Offseason-Guide (EN/DE) mit den Terminen der echten NBA, früher `index.html` |
| `app.html` | Roster-App: `js/app.js` + `fa-bidding.js`, `fa-ranking.js`, `fa-sl-enhance.js` |
| `daten.html` | Datenstatus (letztes Update, Quelle) |

## Startseite

`js/fristen.js` leitet aus Verträgen und Liga-Kalender ab, was bis wann zu tun ist (Options, Qualifying Offers,
Rookie-Optionen, Verlängerungen, Garantien) und was die Gehaltsgrenzen gerade erlauben. Die Termine stehen im
Sheet-Tab `Calendar` und landen über `update_data.py` in `data.json → calendar`. Für die Folgesaison gelten
dieselben Tage als „geschätzt“, bis der neue Kalender im Sheet steht. Achtung: Die Liga weicht von der NBA ab
(Rookie-Optionen bis 20.10. statt 31.10.).
Test: `node scripts/test_fristen.js`. Anderes Datum ansehen: `index.html?heute=2027-06-20`.

## Daten

```
data/data.json          ← automatisch aus dem Google Sheet (3x täglich)
data/player-values.json ← FP/G im NBAFO-Scoring je Spieler (scripts/build_player_values.py, 3x täglich)
data/fantrax.json       ← Fantrax-Liga mfr0b97kmqgsztrm: Tabelle, Wochen-Scores, Kader-Abgleich (scripts/sync_fantrax.py, 3x täglich)
data/finance.json       ← Finanzmodell + Entlastungs-Trades (scripts/build_finance.py, 3x täglich)
data/fa-sl-sample.json  ← Summer League 2026 (scripts/build_fa_sl_sample.py, 1x pro Sommer)
data/fa-ranking.json    ← FA-Ranking, Snapshot 19.07.2026 (Composite, nicht automatisch)
data/fa-value-tiers.json← Vertrags-Tiers zum Ranking, Snapshot 19.07.2026
```

### Automatische Aktualisierung

`.github/workflows/update-data.yml` läuft um 07:00, 15:00 und 23:00 UTC (und manuell über
*Actions → Auto-Update Data → Run workflow*). `scripts/update_data.py` lädt das komplette
Sheet (`1REnOtl5b7IQSbxBaeGPPs6KnPwhHmwY8vltQcVh6jgQ`) als xlsx und baut `data/data.json` neu.

Aus jedem Team-Tab (`ATL` … `WAS`; abweichende Tab-Namen wie `GSW`/`NYK`/`UTA`/`WAS`
werden automatisch erkannt, fehlende Tabs behalten den alten Stand mit `stale: true`):

- **Kader** (`players`): Gehälter 2026-27 bis 2031-32, Positionen, QO, Bird Rights, Signed via, Notizen
- **Optionen aus den Zellfarben** (Legende im Tab): `PO`, `TO`, `QO`, `NG` (nicht garantiert)
  → `flags` je Saison, `opt`/`opt_year` = nächste Option
- **Two-way** (`two_way`) und **Waived** (`waived`, `dead_money`) getrennt vom Kader
- **Exceptions** (`exceptions`): Taxpayer, MLE-Typ + Rest, BAE, DPE, TPEs (Betrag + Ablauf),
  Hard Cap, Cap Space
- **CBA-Werte** aus `CtrlPanel`, **FA-Pool** aus `FA26`

Der Owner Cap ist laut Addendum Q71 seit 2024 abgeschafft und wird nicht mehr ausgegeben;
das frühere Owner-Cap-Dashboard ist jetzt **Tools → Cap & Exceptions**.

`meta.sheet_tabs` listet alle Tabs des Sheets (hilft, wenn etwas umbenannt wird).

## FP/G und Teamstärke

`scripts/build_player_values.py` rechnet aus den täglichen ESPN-Box-Scores des MFHFB-HQ-Repos
die Fantasy-Punkte im NBAFO-Scoring (Fantrax: PTS 2, OREB 2.5, DREB 2, AST 2.5, STL 5, BLK 5,
3PTM 3, TO −3, FG verfehlt −2.5, FTM 1, FT verfehlt −2, MIN 1, +/− 1.5). Die App zeigt FP/G und
L14 im Roster; **Stärke** = Summe der 8 besten FP/G (8 aktive Slots) mit Rang unter 30 (Teams-Seite,
Team-Kopf), und der Trade Calculator zeigt, wie sich die Stärke beider Teams durch den Trade ändert.

## Tabelle (Fantrax)

`scripts/sync_fantrax.py` holt über die öffentliche Fantrax-API (fxea) Liga-Infos, Tabelle und die
Kader jeder Woche (Weekly Lineups). Die Wochen-Scores rechnet es selbst nach (aktive Spieler × FP aus
`player-values.json`; Montagsspiele zählen zur neuen Woche) — der Abgleich mit den Fantrax-Punkten
liegt bei 100 %. Seite **📈 Tabelle**: Fantrax-Bilanz, Ø Punkte/Woche, Zwischenstand, Stärke-Rang,
Punkte je Woche, Rolling Rankings (kumulierte All-Play-Bilanz) und Kader-Abgleich Fantrax ↔ Sheet.

## Finanzen (💼)

`scripts/build_finance.py` → `data/finance.json`: Gehälter je Saison (2026-27 bis 2030-31; Player Options
als gezogen, Team Options wahlweise), Dead Money, Kader-Auffüllung auf 12, Cap-Projektion (Wachstum in der
App einstellbar, Standard 7 %), Probleme je Saison (Apron, auslaufende Leistungsträger mit QO/Bird Rights
und Marktwert, Options, Überbezahlungen), Liga-Finanzen aller Teams (Space, Luft, TPEs aus dem
Finances-Tab, MLE) und Entlastungs-Trades für die eigenen Teams. Spielerwert = Marktpreis nach FP/G,
gefittet über alle Veteranenverträge der Liga (Form der NBAFO-Vertragsformel, Alterskurve ab 30).

## Trade-Regeln in der App

Salary Matching nach NBA-CBA 2023, Schwellen mit dem Cap skaliert (Basis 2023-24: $136.0M):
unter dem 1st Apron nach dem Trade 200 % + $0.3M bis $9.1M, +$9.1M bis $35.2M, darüber 125 % + $0.3M;
über dem 1st Apron höchstens 100 %; über dem 2nd Apron keine Gehalts-Aggregation; Hard Cap wird
geprüft. Trade Calculator und Trade Finder prüfen beide Seiten.

## Lokal testen

```bash
pip install openpyxl
python3 scripts/update_data.py   # aktualisiert data/data.json
python3 -m http.server 8000      # http://localhost:8000/app.html
```

## Erklärserie

`serie/` enthält die CBA-Serie Teil 1–10 (Englisch); die „→ Part/Teil X“-Hinweise im Guide verlinken dorthin.
Die Beispiele rechnen mit gerundeten Cap-Werten (165/201/209/222 Mio.), die exakten stehen jeweils dabei.

## Hinweise

- Positionen, die im Sheet nicht markiert sind, ergänzt `update_data.py` aus Fantrax (`pos_src: "fantrax"`, in der App mit * markiert).
