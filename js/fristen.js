// ══════════════════════════════════════════════════════════════════
// FRISTEN — macht aus data.json (Verträge + Liga-Kalender) eine Liste:
// Was muss der GM tun, bis wann, und was passiert, wenn er nichts tut?
// Reine Logik ohne DOM, läuft im Browser und in Node (scripts/test_fristen.js).
//
// Termine: Tab „Calendar“ im Liga-Sheet (data.calendar). Der gilt für eine
// Saison; für die folgende werden Tag und Monat übernommen und als
// „geschätzt“ markiert, bis im Sheet der neue Kalender steht.
// ══════════════════════════════════════════════════════════════════
(function (root) {
  // Stand des Sheets am 01.01.2027, falls data.calendar fehlt
  const FALLBACK = { season: 2026, events: [
    ['05-10', 'Draft Lottery'], ['06-26', 'FO slow draft'],
    ['06-29', 'Deadline for Team Options and Qualifying Offers'],
    ['07-20', 'End of Summer League, NG contracts for players with 2+ years experience become guaranteed'],
    ['08-01', 'Exceptionally, AUGUST Moratorium'], ['08-03', 'Free Agency kicks off'],
    ['08-07', "Last day to withdraw QO's"], ['08-31', 'Deadline for stretching waived players'],
    ['10-20', 'Season start'], ['10-20', 'NG 2nd-rounders in year 2 become guaranteed'],
    ['10-20', 'Deadline for extending contracts and exercising option years on rookie scale contracts'],
    ['12-15', 'Players who signed a contract on or before September 15 can be traded'],
    ['01-10', 'NG 2nd-rounders in year 1 become guaranteed'], ['01-15', 'DPE application deadline'],
    ['02-11', 'NBA & NBAFO Trade Deadline'], ['03-01', 'FO Playoffs'], ['03-28', 'FO Champions crowned'],
  ].map(([md, text]) => ({ md, text })) };

  const KEYS = {
    lottery: /draft lottery/i, draft: /slow draft/i, options: /team options/i, ngVet: /2\+ years/i,
    moratorium: /moratorium/i, fa: /free agency/i, qoBack: /withdraw/i, stretch: /stretching/i,
    start: /season start/i, ngY2: /rounders in year 2/i, rookie: /rookie scale/i, tradable: /can be traded/i,
    ngY1: /rounders in year 1/i, dpe: /dpe/i, deadline: /trade deadline/i, playoffs: /playoffs/i, champ: /champions/i,
  };

  // Was nicht im Sheet steht: Draftjahr, wenn NOTES nur das Jahr der Unterschrift nennt.
  const DRAFTED = { 'Cam Spencer': 2024 };
  const YEARS = ['26', '27', '28', '29', '30', '31'];

  const mio = v => (Math.abs(v) / 1e6).toFixed(1).replace('.', ',') + ' Mio.';
  const pad = n => String(n).padStart(2, '0');
  const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const daysTo = (iso, today) => Math.round((parse(iso) - parse(isoOf(today))) / 864e5);
  const label = y => `20${y}-${+y + 1}`;
  // Planungsjahr: läuft bis Anfang November, damit die Sommer- und Oktoberfristen nach dem 1. Juli nicht verschwinden.
  const seasonOf = d => (d.getMonth() * 100 + d.getDate() >= 1004 ? d.getFullYear() : d.getFullYear() - 1); // 2026-27 → 2026

  // Termin eines Schlüssels in einem bestimmten Kalenderjahr
  function calendar(data) {
    const c = data.calendar && data.calendar.events && data.calendar.events.length ? data.calendar : FALLBACK;
    return function (key, year) {
      let e = c.events.find(x => KEYS[key].test(x.text)), fromSheet = true;
      if (!e) { e = FALLBACK.events.find(x => KEYS[key].test(x.text)); fromSheet = false; }
      const own = +e.md.slice(0, 2) >= 5 ? c.season : c.season + 1; // der Liga-Kalender läuft von Mai bis März
      return { date: `${year}-${e.md}`, est: !fromSheet || own !== year };
    };
  }

  function info(p) {
    const via = p.signed_via || '';
    const note = parseInt(p.notes, 10) || null;
    const last = YEARS.filter(y => p['sal_' + y]).pop();
    return {
      last, second: /2RE/.test(via),
      rookie: /^1st Round/i.test(via) && !!p.qo,               // noch im Rookie-Vertrag
      draft: DRAFTED[p.name] || note,
    };
  }

  function verdict(sal, worth) {
    if (!sal || !worth) return { tone: 'none', text: 'kein Marktwert bekannt' };
    const r = worth / sal;
    return r >= 1.15 ? { tone: 'yes', text: 'eher ja' } : r <= 0.85 ? { tone: 'no', text: 'eher nein' } : { tone: 'even', text: 'knapp' };
  }

  function build(data, fin, today, teams) {
    const at = calendar(data), S = seasonOf(today), cur = String(S).slice(2), nxt = String(S + 1).slice(2);
    const out = [];
    const push = (key, year, o) => out.push({ ...at(key, year), todo: true, rows: [], ...o });
    const worth = (t, n) => { const T = fin && fin.teams && fin.teams[t], p = T && T.players.find(x => x.name === n); return p ? p.worth : null; };

    teams.forEach(t => {
      const T = data.teams[t], P = T.players.map(p => ({ p, ...info(p) }));
      const city = T.name.split(' ').slice(0, -1).join(' ');
      const row = (x, y, extra) => { const sal = x.p['sal_' + y], w = worth(t, x.p.name); return { team: t, name: x.p.name, sal, worth: w, verdict: verdict(sal, w), ...extra }; };
      const flag = (x, y) => (x.p.flags || {})[y];
      const names = l => l.map(r => r.name).join(', ');

      // 2nd-Rounder im ersten Jahr: wird im Januar fest
      const y1 = P.filter(x => x.second && x.draft === S && x.p['sal_' + cur]);
      if (y1.length) push('ngY1', S + 1, {
        id: `ngy1-${t}-${S}`, team: t, type: 'Gehalt wird garantiert', rows: y1.map(x => row(x, cur)),
        title: `${y1.map(x => x.p.name.split(' ').pop()).join(' und ')} behalten?`,
        what: 'Neue 2nd-Rounder: Ab diesem Tag ist ihr Gehalt für diese Saison fest. Nur wenn du jemanden loswerden willst, musst du ihn vorher entlassen.',
        idle: 'Sie bleiben im Kader. Wenn du sie behalten willst, ist das genau richtig.', safe: true,
      });

      // Sommer: Team Options + Qualifying Offers
      const to = P.filter(x => flag(x, nxt) === 'TO' && !x.rookie);
      if (to.length) { const rows = to.map(x => row(x, nxt)); push('options', S + 1, {
        id: `to-${t}-${S}`, team: t, type: 'Team Option', rows,
        title: to.length > 1 ? `${to.length} Team Options entscheiden` : `Team Option: ${to[0].p.name}`,
        what: `Du allein entscheidest, ob sie ${label(nxt)} zu diesem Gehalt bleiben.`,
        idle: 'Verlass dich nicht darauf, dass die Option von selbst gezogen wird. Sonst ist der Spieler im Sommer frei.',
        post: `${city}, team options ${label(nxt)}:\n${rows.map(r => `${r.name} – yes / no`).join('\n')}`,
      }); }
      const qo = P.filter(x => x.last === cur && x.p.qo);
      if (qo.length) { const rows = qo.map(x => { const w = worth(t, x.p.name); return { team: t, name: x.p.name, sal: x.p.qo, worth: w, verdict: verdict(x.p.qo, w) }; }); push('options', S + 1, {
        id: `qo-${t}-${S}`, team: t, type: 'Qualifying Offer', rows,
        title: `Qualifying Offer: ${names(rows)}`,
        what: 'Ein Angebot über ein Jahr. Es sichert dir das Recht, bei jedem fremden Angebot mitzuziehen (Spieler wird „restricted“). Danach hast du rund 48 Stunden zum Mitziehen.',
        idle: 'Du verlierst dieses Recht. Er kann überall unterschreiben, und du bekommst nichts dafür.',
        post: `${city} extends the Qualifying Offer to:\n${rows.map(r => `${r.name} – $${r.sal.toLocaleString('en-US')}`).join('\n')}`,
      }); }
      // höchstens 3 Jahre NBA-Erfahrung, aber kein QO im Sheet
      const ask = P.filter(x => x.last === cur && !x.p.qo && (x.second || DRAFTED[x.p.name]) && x.draft && S + 1 - x.draft <= 3);
      if (ask.length) push('options', S + 1, {
        id: `qoask-${t}-${S}`, team: t, type: 'Nachfragen', rows: ask.map(x => ({ team: t, name: x.p.name, note: `${x.p.bird === 'Full' ? 'volle' : x.p.bird === 'Early' ? 'Early' : 'Non'} Bird Rights`, worth: worth(t, x.p.name) })),
        title: `Daniel fragen: Qualifying Offer für ${ask.map(x => x.p.name.split(' ').pop()).join(' und ')}?`,
        what: 'In der echten NBA geht das bei Spielern mit höchstens 3 Jahren Erfahrung. Im Liga-Sheet steht bei ihnen kein Betrag, also lieber früh fragen.',
        idle: 'Sie werden normale Free Agents. Du kannst mitbieten, aber kein fremdes Angebot stoppen.',
        post: `Daniel, can ${city} extend a Qualifying Offer to ${ask.map(x => x.p.name).join(' and ')} this summer?`,
      });
      const po = P.filter(x => flag(x, nxt) === 'PO');
      if (po.length) push('options', S + 1, {
        id: `po-${t}-${S}`, team: t, todo: false, type: 'Player Option', rows: po.map(x => row(x, nxt, { verdict: null })),
        title: `Player Option: ${po.map(x => x.p.name).join(', ')}`,
        what: 'Das entscheidet der Spieler, nicht du. Plane beide Fälle ein: Er bleibt zu diesem Gehalt, oder er ist im Sommer frei.',
      });

      // nicht garantierte Verträge der nächsten Saison
      [['ngVet', x => S + 2 - x.draft >= 3], ['ngY2', x => S + 2 - x.draft === 2]].forEach(([key, test]) => {
        const ng = P.filter(x => flag(x, nxt) === 'NG' && x.draft && test(x));
        if (ng.length) push(key, S + 1, {
          id: `${key}-${t}-${S}`, team: t, type: 'Gehalt wird garantiert', rows: ng.map(x => row(x, nxt)), safe: true,
          title: `${ng.map(x => x.p.name).join(', ')} behalten?`,
          what: `Ab diesem Tag ist das Gehalt für ${label(nxt)} fest. Willst du ihn nicht, entlass ihn vorher.`,
          idle: 'Er bleibt, und sein Gehalt zählt voll.',
        });
      });

      // Free Agency: wer läuft aus?
      const exp = P.filter(x => x.last === cur);
      if (exp.length) push('fa', S + 1, {
        id: `fa-${t}-${S}`, team: t, type: 'Free Agency', rows: exp.map(x => ({ team: t, name: x.p.name, note: `${x.p.bird === 'Full' ? 'volle' : x.p.bird === 'Early' ? 'Early' : 'Non'} Bird Rights`, worth: worth(t, x.p.name) })),
        title: `${exp.length} auslaufende Spieler: halten oder ziehen lassen?`,
        what: 'Mit Bird Rights darfst du sie auch über dem Cap halten. Erst Angebot an Daniel, dann „Should I post it?“ mit „Yes, please“ beantworten, sonst zählt es nicht.',
        idle: 'Sie sind weg, sobald ein anderes Team sie bekommt.',
      });

      // Herbst: Rookie-Optionen für die übernächste Saison + Rookie-Verlängerung
      const aft = String(S + 2).slice(2);
      const ro = P.filter(x => x.rookie && flag(x, aft) === 'TO' && x.draft <= S);
      if (ro.length) { const rows = ro.map(x => row(x, aft)); push('rookie', S + 1, {
        id: `ro-${t}-${S}`, team: t, type: 'Rookie-Option', rows, title: `${ro.length} Rookie-Optionen für ${label(aft)}`,
        what: `Achtung, ein Jahr im Voraus: Im Herbst ${S + 1} entscheidest du schon über die Saison ${label(aft)}.`,
        idle: `Der Vertrag endet schon ${S + 2}, und du verlierst einen billigen jungen Spieler.`,
        post: `${city}, rookie scale options ${label(aft)}:\n${rows.map(r => `${r.name} – yes / no`).join('\n')}`,
      }); }
      const ext = P.filter(x => x.rookie && x.last === nxt && x.draft === S - 2);
      if (ext.length) push('rookie', S + 1, {
        id: `ext-${t}-${S}`, team: t, type: 'Verlängerung', rows: ext.map(x => ({ team: t, name: x.p.name, note: `QO 20${+nxt + 1}: ${mio(x.p.qo)}`, worth: worth(t, x.p.name) })),
        title: `Rookie-Verlängerung: ${ext.map(x => x.p.name).join(', ')}`,
        what: 'Nur diesen einen Sommer kannst du mit ihm vorzeitig verlängern. Sprich Daniel früh im Sommer an, nicht erst im Oktober.',
        idle: `Das Fenster schließt. Er spielt ${label(nxt)} zu Ende und wird danach Restricted Free Agent.`,
        post: `Daniel, ${city} would like to talk about a rookie scale extension for ${ext.map(x => x.p.name).join(' and ')}. What is he looking for?`,
      });

      // Trade Exceptions
      (T.exceptions.tpes || []).forEach((e, i) => {
        const m = /^(\d\d)\.(\d\d)\.(?:20)?(\d\d)$/.exec(e.expires || ''); if (!m) return;
        const min = data.cba.vet_min_1y || 2185116;
        out.push({ date: `20${m[3]}-${m[2]}-${m[1]}`, est: false, id: `tpe-${t}-${i}-${m[0]}`, team: t, todo: e.amount >= min, type: 'Trade Exception', rows: [],
          title: `Trade Exception über ${mio(e.amount)} verfällt`,
          what: e.amount >= min ? 'Damit kannst du einen Spieler bis zu diesem Gehalt holen, ohne Gehalt abzugeben.' : 'Zu klein für einen normalen Vertrag. Du kannst sie ignorieren.',
          idle: e.amount >= min ? 'Sie ist weg, ohne Ersatz.' : null });
      });
    });

    // beide Teams
    const expiring = y => teams.flatMap(t => data.teams[t].players.filter(p => info(p).last === y).map(p => ({ team: t, name: p.name, sal: p['sal_' + y], worth: worth(t, p.name) })));
    push('deadline', S + 1, { id: `deadline-${S}`, type: 'Trades', rows: expiring(cur), title: 'Letzter Tag für Trades',
      what: 'Diese Spieler laufen im Sommer aus. Wen du dann nicht halten willst oder kannst, tausch vorher. Fang zwei Wochen früher an: Der Partner muss zustimmen und die Liga freigeben.',
      idle: 'Bis zum Sommer kannst du nicht mehr tauschen. Auslaufende Spieler können dann ohne Gegenwert gehen.' });
    const note = (key, year, title, what, type) => push(key, year, { id: `${key}-${year}`, todo: false, title, what, type: type || 'Liga' });
    note('dpe', S + 1, 'Antrag auf eine Verletzten-Ausnahme (DPE)', 'Nur wenn ein Spieler für den Rest der Saison ausfällt. Ihr Gehalt zählt mit, sie hilft also nur mit Luft bis zum Deckel (siehe „Geld“).');
    note('playoffs', S + 1, 'Playoffs beginnen', 'Jetzt geht es um den Titel.');
    note('champ', S + 1, 'Meister steht fest', 'Danach beginnt die Planung für den Sommer.');
    note('lottery', S + 1, 'Draft Lottery', 'Das echte NBA-Ergebnis gilt auch in der Liga.');
    push('draft', S + 1, { id: `draft-${S}`, type: 'Draft', title: 'Draft der Liga', what: 'Langsamer Draft mit 12 Stunden je Pick. Schreib dir vorher eine Reihenfolge auf.', idle: 'Deine Zeit läuft ab, während die anderen warten.' });
    note('moratorium', S + 1, 'Moratorium: keine Trades', 'Neue Zahlen für Cap und Aprons werden gesetzt. Reden geht, offiziell wird nichts.');
    note('qoBack', S + 1, 'Letzter Tag, um ein Qualifying Offer zurückzuziehen', 'Nur wichtig, wenn du den Platz doch brauchst.');
    note('stretch', S + 1, 'Letzter Tag, um entlassene Spieler zu strecken', '„Stretch“ verteilt das Restgehalt eines Entlassenen auf mehr Jahre.');
    note('start', S + 1, 'Saisonstart', 'Kader auf höchstens 15 Spieler plus 3 Two-Way bringen.');
    note('tradable', today.getFullYear(), 'Neue Verträge werden tradebar', 'Gilt für Spieler, die bis zum 15. September unterschrieben haben.');

    const rank = x => (x.todo ? 0 : 1);
    return out.sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b) || String(a.team).localeCompare(String(b.team)));
  }

  // Was geht finanziell? Alles aus data.json, Regeln: CBA 2023 mit den Werten der Liga.
  function money(data, t) {
    const T = data.teams[t], C = data.cba, ex = T.exceptions || {}, f = T.finances || {}, sal = T.total_salary;
    const limits = [f.fo_hard_cap && { v: f.fo_hard_cap, n: 'Deckel laut Liga-Sheet' }, ex.hard_cap && { v: ex.hard_cap, n: 'Hard Cap' }].filter(Boolean).sort((a, b) => a.v - b.v);
    const limit = limits[0] || { v: C.apron2, n: '2nd Apron' };
    let room = limit.v - sal; if (Math.abs(room) < 1000) room = 0;
    const space = C.cap - sal, min = C.vet_min_1y, n = T.players.length, full = n >= 15;
    const zone = sal <= C.cap ? 0 : sal <= C.apron1 ? 1 : sal <= C.apron2 ? 2 : 3;
    const mle = Math.max(0, Math.min(ex.mle_left || 0, room, sal > C.apron1 || /Taxpayer/.test(ex.mle_type || '') && !/Non/.test(ex.mle_type) ? C.apron2 - sal : C.apron1 - sal));
    const seat = full ? ' Außerdem ist der Kader mit 15 voll, erst muss jemand gehen.' : '';
    const can = [];
    can.push(space > 0 ? { ok: 'yes', h: 'Freie Spieler mit Geld holen', t: `Ja, bis ${mio(space)} sind frei.` }
      : { ok: 'no', h: 'Freie Spieler mit Geld holen', t: `Nein. Du liegst ${mio(space)} über dem Cap, das Geld ist alle.` });
    can.push(room < min ? { ok: 'no', h: 'Jemanden zum Mindestgehalt holen', t: `Nein. Das kostet ${mio(min)}, bis zum Deckel ${room > 0 ? `sind aber nur ${mio(room)}` : 'ist aber nichts mehr'} frei. Erst Gehalt abgeben.` }
      : { ok: full ? 'maybe' : 'yes', h: 'Jemanden zum Mindestgehalt holen', t: `${full ? 'Vom Geld her ja' : 'Ja'}, das kostet ${mio(min)}.${seat}` });
    if (ex.mle_left) can.push(mle < min ? { ok: 'no', h: 'Mid-Level Exception (MLE)', t: `Nein. Im Sheet stehen zwar ${mio(ex.mle_left)}, wegen des Deckels ${mle > 0 ? `sind aber nur ${mio(mle)} nutzbar` : 'kannst du sie aber nicht nutzen'}.` }
      : { ok: full ? 'maybe' : 'yes', h: 'Mid-Level Exception (MLE)', t: `${full ? 'Vom Geld her ja' : 'Ja'}, aber nur bis ${mio(mle)}${mle < ex.mle_left ? ` statt ${mio(ex.mle_left)}, sonst reißt du den Deckel` : ''}.${seat}` });
    can.push(zone === 0 ? { ok: 'yes', h: 'Traden', t: 'Ja. Solange du nach dem Trade unter dem Cap bleibst, müssen die Gehälter nicht zusammenpassen.' }
      : zone === 1 ? { ok: 'yes', h: 'Traden', t: 'Ja. Du darfst etwas mehr Gehalt aufnehmen, als du abgibst, solange du unter dem 1st Apron und dem Deckel bleibst.' }
      : { ok: 'maybe', h: 'Traden', t: 'Ja, aber es darf höchstens so viel Gehalt reinkommen, wie rausgeht.' });
    if (zone > 1) can.push(zone === 2 ? { ok: 'maybe', h: 'Mehrere Gehälter für einen Star bündeln', t: 'Ja, wenn du nach dem Trade unter dem 2nd Apron bleibst.' } : { ok: 'no', h: 'Mehrere Gehälter für einen Star bündeln', t: 'Nein, über dem 2nd Apron ist das verboten.' });
    can.push({ ok: 'yes', h: 'Eigene Spieler im Sommer halten', t: 'Ja, mit Bird Rights auch über dem Cap. Ihr Gehalt zählt danach trotzdem mit.' });
    can.forEach(c => { c.t = c.t.replace(/Mio\.\./g, 'Mio.'); });
    return { sal, limit, room, space, zone, can, n };
  }

  function nextMonday(today) { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate()); d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); return isoOf(d); }

  // Kalenderdatei mit Erinnerung 7 Tage und 1 Tag vorher
  function ics(items, teamName, stamp) {
    const esc = s => String(s).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');
    const enc = new TextEncoder();
    const fold = l => { let r = '', n = 0; for (const ch of l) { const b = enc.encode(ch).length; if (n + b > 73) { r += '\r\n '; n = 1; } r += ch; n += b; } return r; };
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NBAFO//Fristen//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:NBAFO Fristen'];
    items.forEach(x => {
      const end = parse(x.date); end.setDate(end.getDate() + 1);
      const title = `NBAFO${x.team ? ' ' + teamName(x.team) : ''}: ${x.title}${x.est ? ' (Datum geschätzt)' : ''}`;
      const body = [x.what, x.rows.length ? 'Betrifft: ' + x.rows.map(r => r.name).join(', ') : '', x.idle ? 'Wenn du nichts tust: ' + x.idle : ''].filter(Boolean).join('\n');
      L.push('BEGIN:VEVENT', `UID:${x.id}@nbafo`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${x.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${isoOf(end).replace(/-/g, '')}`, `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(body)}`);
      ['-P7D', '-P1D'].forEach(a => L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:${a}`, 'END:VALARM'));
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  const api = { build, money, info, ics, nextMonday, daysTo, parse, isoOf, mio, label, seasonOf, YEARS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Fristen = api;
})(this);
