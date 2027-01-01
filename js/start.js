// ══════════════════════════════════════════════════════════════════
// STARTSEITE — fünf Ansichten: Jetzt · Termine · Geld · Kader · Mehr
// Grundsatz: oben genau eine Sache, Einzelheiten nur zum Aufklappen.
// Fristen und Regeln kommen aus js/fristen.js, Daten aus data/*.json.
// ══════════════════════════════════════════════════════════════════
(async function () {
  const F = window.Fristen, view = document.getElementById('view');
  const SHEET = 'https://docs.google.com/spreadsheets/d/1REnOtl5b7IQSbxBaeGPPs6KnPwhHmwY8vltQcVh6jgQ/';
  const FANTRAX = 'https://www.fantrax.com/fantasy/league/mfr0b97kmqgsztrm/team/roster';
  const LINEUP = { PHI: FANTRAX, UT: FANTRAX + ';teamId=rtnyu27cmqgszttc' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = async f => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };

  let D, FIN = null;
  try { D = await get('data/data.json'); } catch (e) { view.innerHTML = '<p>Die Daten konnten nicht geladen werden. Bitte die Seite neu laden.</p>'; return; }
  try { FIN = await get('data/finance.json'); } catch (e) { /* ohne Marktwerte */ }

  const fake = /[?&]heute=(\d{4}-\d\d-\d\d)/.exec(location.search); // zum Testen: ?heute=2027-06-20
  const today = fake ? F.parse(fake[1]) : new Date();
  const TEAMS = (D.my_teams || ['PHI', 'UT']).filter(t => D.teams[t]);
  const ALL = F.build(D, FIN, today, TEAMS);
  const short = t => ({ PHI: 'Philly', UT: 'Utah' }[t] || D.teams[t].name.split(' ').slice(0, -1).join(' '));
  const mio = F.mio;

  // ── Häkchen (nur in diesem Browser) ──
  const KEY = 'nbafo-erledigt';
  let done = {}; try { done = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* egal */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) { /* egal */ } };
  const ui = { team: 'alle', only: true, money: TEAMS[0], roster: TEAMS[0] };

  // ── Bausteine ──
  const fmt = (iso, o) => F.parse(iso).toLocaleDateString('de-DE', o || { weekday: 'short', day: 'numeric', month: 'long' });
  const left = iso => { const n = F.daysTo(iso, today); return n < -1 ? `seit ${-n} Tagen vorbei` : n === -1 ? 'gestern' : n === 0 ? 'heute' : n === 1 ? 'morgen' : n < 60 ? `in ${n} Tagen` : `in ${Math.round(n / 30.4)} Monaten`; };
  const urgency = iso => { const n = F.daysTo(iso, today); return n <= 3 ? 'hot' : n <= 14 ? 'warm' : 'calm'; };
  const tag = t => t ? `<span class="tag t-${t}">${esc(short(t))}</span>` : '<span class="tag t-both">beide Teams</span>';
  const est = x => x.est ? '<span class="est" title="Aus dem Kalender der laufenden Saison übernommen. Der neue Liga-Kalender steht noch nicht im Sheet.">Datum geschätzt</span>' : '';
  const ICON = { yes: '✅', no: '⛔', maybe: '⚠️' };

  function rows(x) {
    if (!x.rows.length) return '';
    return `<ul class="rows">${x.rows.map(r => `<li><b>${esc(r.name)}</b>${!x.team && r.team ? ` ${tag(r.team)}` : ''}
      <span class="num">${r.sal ? `kostet ${mio(r.sal)}` : esc(r.note || '')}${r.worth ? ` · wert ca. ${mio(r.worth)}` : ''}</span>
      ${r.verdict ? `<span class="v v-${r.verdict.tone}">${esc(r.verdict.text)}</span>` : ''}</li>`).join('')}</ul>`;
  }
  function body(x) {
    return `<p>${esc(x.what)}</p>${rows(x)}
      ${x.idle ? `<p class="idle${x.safe ? ' safe' : ''}"><b>Wenn du nichts tust:</b> ${esc(x.idle)}</p>` : ''}
      ${x.post ? `<div class="post"><span>Text für Daniel</span><pre>${esc(x.post)}</pre><button class="btn ghost" data-copy="${esc(x.id)}">Kopieren</button></div>` : ''}`;
  }
  const tick = (id, on) => `<button class="btn ${on ? 'ghost' : 'main'}" data-done="${esc(id)}">${on ? 'Doch noch offen' : '✓ Erledigt'}</button>`;
  const open = () => ALL.filter(x => x.todo && !done[x.id] && F.daysTo(x.date, today) >= -14);

  // ── Jetzt ──
  function jetzt() {
    const list = open(), x = list[0], mon = F.nextMonday(today), wid = 'woche-' + mon;
    const md = mon.slice(5), season = md >= '10-18' || md <= ALL.find(i => i.id.startsWith('champ')).date.slice(5);
    const week = season ? `<section class="week${done[wid] ? ' off' : ''}">
        <div><b>Jede Woche: Aufstellung setzen</b><span>${done[wid] ? 'Für diese Woche erledigt.' : `Bis ${fmt(mon)}, vor dem ersten Spiel (${left(mon)})`}</span></div>
        <div class="acts">${done[wid] ? '' : TEAMS.filter(t => LINEUP[t]).map(t => `<a class="btn ghost" href="${LINEUP[t]}" target="_blank" rel="noopener">${esc(short(t))} ↗</a>`).join('')}${tick(wid, !!done[wid])}</div></section>` : '';
    const late = x && F.daysTo(x.date, today) < 0;
    const hero = x ? `<section class="hero ${urgency(x.date)}">
        <div class="eyebrow">${late ? 'Frist vorbei. Schon erledigt?' : 'Das ist als Nächstes dran'}</div>
        <div class="when"><strong>${left(x.date)}</strong><span>${fmt(x.date)} ${est(x)}</span></div>
        <h1>${esc(x.title)}</h1>${tag(x.team)}
        ${body(x)}
        <div class="acts">${tick(x.id)}</div></section>`
      : '<section class="hero calm"><h1>Alles erledigt</h1><p>Gerade steht keine Entscheidung an.</p></section>';
    const next = list.slice(1, 5);
    return `${done[wid] ? hero + week : week + hero}
      ${next.length ? `<h2>Danach</h2>${next.map(card).join('')}` : ''}
      <p class="links"><a class="btn ghost" href="#termine">Alle Termine ansehen</a><button class="btn ghost" id="ics">📅 Fristen in meinen Kalender</button></p>
      <p class="dim small">Die Kalenderdatei erinnert dich 7 Tage und 1 Tag vorher. Häkchen merkt sich nur dieser Browser.</p>`;
  }
  function card(x) {
    const d = !!done[x.id];
    return `<details class="item ${x.todo ? 'todo' : 'note'} ${d ? 'is-done' : ''} ${urgency(x.date)}"><summary>
        <span class="d"><b>${fmt(x.date, { day: 'numeric' })}</b>${fmt(x.date, { month: 'short' })}</span>
        <span class="t"><b>${d ? '✓ ' : ''}${esc(x.title)}</b><span>${x.todo || x.team ? tag(x.team) : ''} ${left(x.date)} ${est(x)}</span></span></summary>
      <div class="in">${body(x)}${x.todo ? `<div class="acts">${tick(x.id, d)}</div>` : ''}</div></details>`;
  }

  // ── Termine ──
  function termine() {
    const at = p => (ALL.find(x => x.id.startsWith(p)) || {}).date, S = F.seasonOf(today);
    const phases = [['Saison mit Trades', `${S}-10-20`, at('deadline')], ['Saison ohne Trades', at('deadline'), at('playoffs')], ['Playoffs', at('playoffs'), at('champ')],
      ['Pause', at('champ'), at('lottery')], ['Draft und Optionen', at('lottery'), at('moratorium')], ['Free Agency', at('moratorium'), at('start')]];
    const now = F.isoOf(today);
    const list = ALL.filter(x => F.daysTo(x.date, today) >= -14 && (!ui.only || x.todo) && (ui.team === 'alle' || !x.team || x.team === ui.team));
    let month = '', h = '';
    list.forEach(x => { const m = fmt(x.date, { month: 'long', year: 'numeric' }); if (m !== month) { h += `<h3>${m}</h3>`; month = m; } h += card(x); });
    return `<h1>Termine</h1>
      <ol class="phases">${phases.map(([n, a, b]) => { const on = now >= a && now < b; return `<li class="${on ? 'on' : now >= b ? 'past' : ''}"><b>${n}</b><span>${on ? 'Du bist hier · ' : ''}bis ${fmt(b, { day: 'numeric', month: 'short' })}</span></li>`; }).join('')}</ol>
      <div class="filter">${['alle', ...TEAMS].map(t => `<button data-team="${t}" aria-pressed="${ui.team === t}">${t === 'alle' ? 'Beide' : esc(short(t))}</button>`).join('')}
        <label><input type="checkbox" id="only" ${ui.only ? 'checked' : ''}> nur was ich tun muss</label></div>
      <div class="line">${h || '<p>Nichts offen.</p>'}</div>
      <p class="links"><button class="btn ghost" id="ics">📅 Fristen in meinen Kalender</button></p>
      <p class="dim small">Quelle: <a href="${SHEET}" target="_blank" rel="noopener">Liga-Sheet, Tab „Calendar“</a>. „Datum geschätzt“ heißt: Für den Sommer gibt es noch keinen neuen Kalender, hier stehen die Tage vom letzten Mal. Moratorium und Free Agency lagen zuletzt ausnahmsweise im August, das kann wieder Juli werden.</p>`;
  }

  // ── Geld ──
  function geld() {
    const C = D.cba, low = Object.keys(D.teams).sort((a, b) => D.teams[a].total_salary - D.teams[b].total_salary)[0];
    const picks = [...TEAMS]; if (!picks.includes(low) && D.teams[low].total_salary < C.cap) picks.push(low);
    const t = picks.includes(ui.money) ? ui.money : TEAMS[0], M = F.money(D, t);
    // Höhe je Stockwerk in %, nicht maßstabsgetreu
    const stops = [[0, 0], [C.cap, 38], [C.apron1, 66], [C.apron2, 86], [C.apron2 * 1.06, 100]];
    const pos = v => { for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) { const [a, pa] = stops[i - 1], [b, pb] = stops[i]; return pa + (v - a) / (b - a) * (pb - pa); } return 100; };
    const p = pos(M.sal), pc = pos(C.cap);
    const floors = [
      ['Über allem', 'Fast nichts geht mehr. Kein MLE, kein Bündeln von Gehältern.'],
      ['Nur kleine Ausnahmen', `Kleiner MLE (${mio(C.mini_mle)}), Mindestgehalt, Bird Rights. Trades nur mit höchstens so viel Gehalt rein wie raus.`],
      ['Schritt 2: Ausnahmen', `Das Geld ist alle. Jetzt helfen Bird Rights (eigene Spieler halten), großer MLE (${mio(C.mle)}), BAE (${mio(C.bae)}), Mindestgehalt und Trades.`],
      ['Schritt 1: Geld', 'Hier kaufst du jeden freien Spieler, der in den freien Platz passt. Immer zuerst aufbrauchen.'],
    ];
    const lines = [[C.apron2, '2nd Apron'], [C.apron1, '1st Apron'], [C.cap, 'Salary Cap']];
    const on = 3 - M.zone, nx = String(F.seasonOf(today) + 1).slice(2);
    const fT = FIN && FIN.teams[t], mine = TEAMS.includes(t);
    let summer = '';
    if (mine && fT && fT.fixed[nx]) {
      const g = FIN.cap_growth || 0.07, cap = C.cap * (1 + g), fixed = fT.fixed[nx], opt = Math.max(0, fT.with_to[nx] - fixed), qo = D.teams[t].players.filter(x => x.qo && !x['sal_' + nx]).reduce((a, x) => a + x.qo, 0);
      const sum = fixed + opt + qo, w = v => (v / Math.max(sum, cap) * 100).toFixed(1);
      summer = `<h2>Und im Sommer?</h2><div class="bar" role="img" aria-label="Schon fest ${mio(fixed)}, noch offen ${mio(opt + qo)}, Cap etwa ${mio(cap)}"><i class="b1" style="width:${w(fixed)}%"></i><i class="b2" style="width:${w(opt + qo)}%"></i><em style="left:${w(cap)}%"></em></div>
        <ul class="key"><li><i class="b1"></i>schon fest: ${mio(fixed)}</li><li><i class="b2"></i>deine Entscheidung (Team Options, Qualifying Offers): ${mio(opt + qo)}</li><li><i class="bc"></i>Salary Cap, geschätzt: ${mio(cap)}</li></ul>
        <p>${fixed >= cap ? '<b>Kein Schritt 1.</b> Du bist schon mit den festen Verträgen über dem Cap und arbeitest im Sommer nur mit Ausnahmen.'
          : `<b>Auf dem Papier sind ${mio(cap - fixed)} frei.</b> Aber Vorsicht: Auslaufende Spieler blockieren als Platzhalter („Cap Hold“) einen Teil davon, bis sie unterschreiben oder du auf sie verzichtest.`}</p>`;
    }
    return `<h1>So funktioniert das Geld</h1>
      <p class="lead"><b>Erst das Geld bis zum Cap ausgeben. Danach mit den Ausnahmen weitermachen.</b></p>
      <div class="filter">${picks.map(a => `<button data-money="${a}" aria-pressed="${a === t}">${esc(short(a))}${TEAMS.includes(a) ? '' : ' (Beispiel mit Platz)'}</button>`).join('')}</div>
      <div class="tower">
        <div class="col" role="img" aria-label="${esc(D.teams[t].name)}: ${mio(M.sal)} Gehalt">
          <i class="fill money" style="height:${Math.min(p, pc)}%"></i>${p > pc ? `<i class="fill extra" style="bottom:${pc}%;height:${p - pc}%"></i>` : ''}
          <span class="me" style="bottom:${p}%">${mio(M.sal)}</span></div>
        <div class="floors">${floors.map(([h, x], i) => `<div class="floor f${i}${i === on ? ' on' : ''}">${i ? `<span class="cap">${lines[i - 1][1]} · ${mio(lines[i - 1][0])}</span>` : ''}<b>${h}</b>${i === on ? `<span class="here">${esc(short(t))} steht hier</span>` : ''}<p>${x}</p></div>`).join('')}</div>
      </div>
      <p class="dim small">Die Höhen sind nicht maßstabsgetreu. Zwischen Cap und 1st Apron liegt noch die Luxury Tax (${mio(C.tax)}).</p>
      <section class="lid"><b>${esc(M.limit.n)}: ${mio(M.limit.v)}</b><span>${M.room > 0 ? `Noch ${mio(M.room)} Luft.` : 'Keine Luft mehr. Jedes neue Gehalt braucht vorher Platz.'}</span>
        <details><summary>Woher kommt der Deckel?</summary><p>${M.limit.n === 'Hard Cap' ? 'Das Team hat diese Saison einen Zug gemacht, der eine harte Obergrenze auslöst.' : 'Das Sheet führt für jedes Team eine eigene Obergrenze („Owner cap“). Laut Regelwerk (Q71) ist sie seit 2024 abgeschafft, das Sheet rechnet aber weiter damit. Bis Daniel etwas anderes sagt, plane mit ihr.'}</p></details></section>
      <h2>Was ${mine ? 'darfst du' : 'darf das Team'} gerade?</h2>
      <ul class="can">${M.can.map(c => `<li class="${c.ok}"><span aria-hidden="true">${ICON[c.ok]}</span><div><b>${c.h}</b><p>${mine ? c.t : c.t.replace('Du liegst', 'Das Team liegt').replace('Du darfst', 'Es darf').replace('du nach', 'es nach').replace('bleibst', 'bleibt')}</p></div></li>`).join('')}</ul>
      ${summer}
      <h2>Die richtige Reihenfolge im Sommer</h2>
      <ol class="steps"><li><b>Teure eigene Spieler zuerst</b>, wenn der neue Vertrag kleiner ist als ihr Platzhalter. Das schafft Platz.</li><li><b>Geld ausgeben</b> für fremde Spieler, bis zum Cap.</li><li><b>Dann Bird Rights</b> für eigene Spieler mit kleinem Platzhalter. Dafür brauchst du kein Geld.</li><li><b>Zum Schluss die Room MLE</b> (${mio(C.room_mle)}).</li></ol>
      <p class="tip"><b>Der typische Fehler:</b> Wer zuerst die eigenen billigen Spieler teuer verlängert, hat kein Geld mehr für fremde. Andersherum bekommst du beides.</p>
      <h2>Wörterbuch</h2><div class="glos">${GLOS.map(([a, b]) => `<details><summary>${a}</summary><p>${b}</p></details>`).join('')}</div>`;
  }
  const GLOS = [
    ['Salary Cap', 'Bis hierhin kannst du freie Spieler einfach mit Geld holen. Darüber brauchst du eine Ausnahme.'],
    ['1st und 2nd Apron', 'Zwei Linien weit über dem Cap. Je höher du kommst, desto weniger Ausnahmen und Trades sind erlaubt.'],
    ['Hard Cap', 'Eine Grenze, die du diese Saison auf keinen Fall überschreiten darfst. Große Ausnahmen lösen sie aus.'],
    ['Exception (Ausnahme)', 'Eine Erlaubnis, trotz leerer Kasse jemanden zu holen oder zu halten.'],
    ['Bird Rights', 'Das Recht, deinen eigenen Spieler auch über dem Cap zu halten. Voll nach 3 Jahren, „Early“ nach 2 Jahren, „Non“ nach 1 Jahr. Je weniger Jahre, desto kleiner das erlaubte Gehalt.'],
    ['MLE (Mid-Level Exception)', 'Die wichtigste Ausnahme für fremde Spieler. Es gibt eine große, eine kleine für teure Teams und eine für Teams, die unter dem Cap waren.'],
    ['BAE (Bi-Annual Exception)', 'Eine kleinere Ausnahme, die du nur jedes zweite Jahr nutzen darfst.'],
    ['TPE (Trade Exception)', 'Ein Gutschein aus einem Trade: Du darfst später einen Spieler bis zu diesem Gehalt aufnehmen, ohne einen abzugeben.'],
    ['DPE (Disabled Player Exception)', 'Eine Ausnahme als Ersatz für einen Spieler, der für die ganze Saison ausfällt.'],
    ['Team Option', 'Du entscheidest, ob der Spieler ein Jahr länger bleibt.'],
    ['Player Option', 'Der Spieler entscheidet, ob er ein Jahr länger bleibt.'],
    ['Qualifying Offer (QO)', 'Ein Ein-Jahres-Angebot. Es macht den Spieler „restricted“, und du darfst bei fremden Angeboten mitziehen.'],
    ['RFA und UFA', 'RFA (restricted): Du darfst jedes fremde Angebot mitgehen. UFA (unrestricted): Er geht, wohin er will.'],
    ['Extension (Verlängerung)', 'Ein neuer Vertrag, bevor der alte ausläuft. Dafür gibt es ein enges Zeitfenster.'],
    ['Nicht garantiert (NG)', 'Das Gehalt ist erst ab einem bestimmten Tag fest. Vorher kannst du den Spieler ohne Kosten entlassen.'],
    ['Cap Hold (Platzhalter)', 'Ein auslaufender Spieler belegt weiter Platz unter dem Cap, bis er unterschreibt oder du auf ihn verzichtest.'],
    ['Renounce (verzichten)', 'Du gibst die Bird Rights auf und bekommst dafür den Platz frei. Das lässt sich nicht zurücknehmen.'],
    ['Moratorium', 'Ein paar Tage, in denen nur geredet wird. Nichts wird offiziell.'],
  ];

  // ── Kader ──
  function kader() {
    const t = ui.roster, T = D.teams[t], ys = F.YEARS.slice(0, 5), cur = String(today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1).slice(2);
    const own = ALL.filter(x => x.team === t && !done[x.id] && F.daysTo(x.date, today) >= 0);
    const P = T.players.map(p => ({ p, i: F.info(p), next: own.find(x => x.rows.some(r => r.name === p.name)) }))
      .sort((a, b) => (a.next ? a.next.date : '9') .localeCompare(b.next ? b.next.date : '9') || b.p.sal_26 - a.p.sal_26);
    const cell = (p, y) => { const v = p['sal_' + y], f = (p.flags || {})[y]; return `<i class="${!v ? 'x' : f || 'fix'}" title="${F.label(y)}: ${v ? mio(v) + ({ TO: ', Team Option', PO: ', Player Option', NG: ', nicht garantiert' }[f] || ', fest') : 'kein Vertrag'}">${y}</i>`; };
    return `<h1>Kader</h1><div class="filter">${TEAMS.map(a => `<button data-roster="${a}" aria-pressed="${a === t}">${esc(short(a))}</button>`).join('')}</div>
      <p>${T.players.length} von 15 Plätzen belegt. Oben steht, wo zuerst etwas ansteht.</p>
      <ul class="key"><li><i class="fix"></i>fest</li><li><i class="TO"></i>du entscheidest</li><li><i class="PO"></i>Spieler entscheidet</li><li><i class="NG"></i>nicht garantiert</li></ul>
      <ul class="squad">${P.map(({ p, i, next }) => `<li><div class="who"><b>${esc(p.name)}</b><span>${esc(p.pos === '?' ? '' : p.pos)} ${mio(p['sal_' + cur] || p.sal_26)}</span></div>
        <div class="yrs">${ys.map(y => cell(p, y)).join('')}</div>
        <div class="nx">${next ? `<b>${esc(next.type)}</b> ${fmt(next.date, { day: 'numeric', month: 'short', year: 'numeric' })}` : `<span class="dim">Ruhe. Vertrag bis ${F.label(i.last || cur)}</span>`}</div></li>`).join('')}</ul>
      <p class="dim small">Die Zahlen in den Kästchen sind Saisons: 26 steht für 2026-27.</p>`;
  }

  // ── Mehr ──
  function mehr() {
    const L = [['app.html#trade', 'Trade-Rechner', 'Geht dieser Trade nach den Regeln?'], ['app.html#roster', 'Alle Kader', 'Verträge aller 30 Teams'], ['app.html#fa', 'Free Agents', 'Wer ist frei, und was ist er wert?'],
      ['app.html#liga', 'Tabelle', 'Stand und Punkte je Woche'], ['app.html#fin', 'Finanzen', 'Gehälter der nächsten Jahre, Vorschläge zum Sparen'], ['app.html#tools', 'Weitere Rechner', 'Trade Finder, Höchstangebot, Offseason-Planer'],
      ['guide.html', 'Offseason Guide', 'Der ausführliche Leitfaden, Englisch und Deutsch'], ['serie/index.html', 'CBA-Serie', 'Zehn Teile zu den Regeln, Englisch'], [SHEET, 'Liga-Sheet', 'Das Original von der Liga']];
    const u = new Date(D.meta.last_updated);
    return `<h1>Mehr</h1><div class="tiles">${L.map(([h, a, b]) => `<a href="${h}"${h.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}><b>${a}${h.startsWith('http') ? ' ↗' : ''}</b><span>${b}</span></a>`).join('')}</div>
      <p class="dim small">Daten aus dem Liga-Sheet, Stand ${u.toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} Uhr. „Wert“ ist eine Schätzung aus Fantasy-Punkten und den Veteranenverträgen der Liga.</p>`;
  }

  const V = { jetzt, termine, geld, kader, mehr };
  function render(top) {
    const k = V[location.hash.slice(1)] ? location.hash.slice(1) : 'jetzt';
    document.querySelectorAll('#tabs a').forEach(a => a.getAttribute('href') === '#' + k ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    view.className = 'v-' + k; view.innerHTML = V[k]();
    if (top) scrollTo(0, 0);
  }
  view.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const s = b.dataset;
    if (s.done) { if (done[s.done]) delete done[s.done]; else done[s.done] = F.isoOf(today); save(); render(); }
    else if (s.team) { ui.team = s.team; render(); } else if (s.money) { ui.money = s.money; render(); } else if (s.roster) { ui.roster = s.roster; render(); }
    else if (s.copy) { const x = ALL.find(i => i.id === s.copy); navigator.clipboard.writeText(x.post).then(() => { b.textContent = 'Kopiert ✓'; }, () => { b.textContent = 'Bitte von Hand markieren'; }); }
    else if (b.id === 'ics') {
      const items = open().filter(x => F.daysTo(x.date, today) >= 0), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([F.ics(items, short, stamp)], { type: 'text/calendar' })); a.download = 'nbafo-fristen.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      b.textContent = `${items.length} Fristen gespeichert ✓`;
    }
  });
  view.addEventListener('change', e => { if (e.target.id === 'only') { ui.only = e.target.checked; render(); } });
  addEventListener('hashchange', () => render(true));
  render();
})();
