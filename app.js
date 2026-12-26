'use strict';
// Persönliche Angaben liegen verschlüsselt im Browser (localStorage) und als Sicherung in trainings-app-daten (sicherung.js).
const KEY = 'waechter-training-v1';
const RADIUS = 150, MIN_MINUTEN = 30;
const STAND = 'Version 13';
const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/* ---------- Datum (lokal, als JJJJ-MM-TT) ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const datum = s => new Date(s + 'T12:00:00');
const plus = (s, n) => { const d = datum(s); d.setDate(d.getDate() + n); return iso(d); };
const wtag = s => (datum(s).getDay() + 6) % 7;
const montag = s => plus(s, -wtag(s));
const heute = () => iso(new Date());
const kurz = s => datum(s).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
const lang = s => `${TAGE[wtag(s)]}, ${datum(s).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`;
function kw(s) {
  const d = datum(plus(montag(s), 3));
  return 1 + Math.floor((d - new Date(d.getFullYear(), 0, 1, 12)) / 864e5 / 7 + 1e-6);
}

/* ---------- Speicher ---------- */
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const leer = () => ({ plan: null, studio: null, wochen: {}, da: {}, offen: null, urlaub: [], rad: {}, gewicht: [], krank: [], zeiten: {}, radZeit: {}, strecke: null, buero: [], rezKey: '', sichKey: '', radGesendet: null, uebungen: [], satz: {}, start: null, ziel: null, wiegen: 'w', minTemp: 15 });
// Prüft auch importierte Sicherungen, damit nur erwartete Werte übernommen werden.
function sauber(roh) {
  const s = leer(), r = roh && typeof roh === 'object' ? roh : {};
  const zahl = v => typeof v === 'number' && isFinite(v) ? v : null;
  const tag = v => typeof v === 'string' && DATUM.test(v);
  const p = r.plan;
  if (p && tag(p.start) && tag(p.fixAb) && /^\d\d:\d\d$/.test(p.zeit) && [p.tag1, p.tag2].every(n => Number.isInteger(n) && n >= 0 && n < 7))
    s.plan = { start: p.start, fixAb: p.fixAb, zeit: p.zeit, tag1: p.tag1, tag2: p.tag2 };
  if (r.studio && zahl(r.studio.lat) !== null && zahl(r.studio.lon) !== null) s.studio = { lat: r.studio.lat, lon: r.studio.lon };
  for (const [k, v] of Object.entries(r.wochen || {})) if (tag(k) && Array.isArray(v)) s.wochen[k] = v.filter(tag).slice(0, 2);
  for (const k of Object.keys(r.da || {})) if (tag(k)) s.da[k] = true;
  if (r.offen && tag(r.offen.tag) && zahl(r.offen.seit) !== null) s.offen = { tag: r.offen.tag, seit: r.offen.seit };
  s.urlaub = (Array.isArray(r.urlaub) ? r.urlaub : []).filter(u => u && tag(u.von) && tag(u.bis)).map(u => ({ von: u.von, bis: u.bis }));
  for (const [k, v] of Object.entries(r.rad || {})) if (tag(k)) s.rad[k] = v === 'gefahren' ? 'gefahren' : 'geplant';
  s.gewicht = (Array.isArray(r.gewicht) ? r.gewicht : []).filter(g => g && tag(g.tag) && zahl(g.kg) !== null).map(g => ({ tag: g.tag, kg: g.kg }));
  s.krank = (Array.isArray(r.krank) ? r.krank : []).filter(u => u && tag(u.von) && tag(u.bis)).map(u => ({ von: u.von, bis: u.bis }));
  const zeit = v => typeof v === 'string' && /^\d\d:\d\d$/.test(v);
  for (const feld of ['zeiten', 'radZeit']) for (const [k, v] of Object.entries(r[feld] || {})) if (tag(k) && zeit(v)) s[feld][k] = v;
  const ort = o => o && typeof o.name === 'string' && zahl(o.lat) !== null && zahl(o.lon) !== null ? { name: o.name.slice(0, 80), lat: o.lat, lon: o.lon } : null;
  const st = r.strecke;
  if (st && ort(st.von) && ort(st.nach) && zeit(st.hin) && zeit(st.zurueck)) s.strecke = { von: ort(st.von), nach: ort(st.nach), hin: st.hin, zurueck: st.zurueck };
  s.buero = [...new Set(Array.isArray(r.buero) ? r.buero : [])].filter(n => Number.isInteger(n) && n >= 0 && n < 5);
  sauberUebungen(r, s);
  if (typeof r.rezKey === 'string') s.rezKey = r.rezKey.slice(0, 200);
  if (typeof r.sichKey === 'string') s.sichKey = r.sichKey.slice(0, 200);
  if (typeof r.radGesendet === 'string') s.radGesendet = r.radGesendet;
  s.start = zahl(r.start); s.ziel = zahl(r.ziel);
  if (['w', 'm', 'o'].includes(r.wiegen)) s.wiegen = r.wiegen;
  if (zahl(r.minTemp) !== null) s.minTemp = r.minTemp;
  return s;
}
let S = null; // nur gefüllt, solange die App entsperrt ist
function klartext() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
async function speichern() {
  if (!S) return;
  try { await verschluesselt(S); if (S && tresor.daten.iv !== merker().iv) sichPlanen(); }
  catch { melde('Speichern nicht möglich. Bitte nicht im privaten Modus öffnen.'); }
}

/* ---------- Regeln ---------- */
const imUrlaub = t => S.urlaub.some(u => t >= u.von && t <= u.bis);
const istKrank = t => S.krank.some(u => t >= u.von && t <= u.bis);
const frei_ = t => imUrlaub(t) || istKrank(t);
const zeitFuer = t => S.zeiten[t] || S.plan.zeit;
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Die zwei Studiotage einer Woche (Montag als Schlüssel).
function slots(mo) {
  if (S.wochen[mo]) return S.wochen[mo];
  const a = plus(mo, S.plan.tag1), b = plus(mo, S.plan.tag2);
  return [a, b];
}
function woche(mo) {
  const tage = [...Array(7)].map((_, i) => plus(mo, i));
  const geplant = slots(mo);
  const fehltage = tage.filter(frei_).length;
  const soll = fehltage >= 5 ? 0 : Math.max(0, 2 - geplant.filter(frei_).length);
  const ist = tage.filter(t => S.da[t]).length;
  return { tage, geplant, soll, ist };
}
const ersteWoche = () => montag(S.plan.start);
function serie() {
  let n = 0, mo = montag(heute());
  const jetzt = woche(mo);
  if (mo >= ersteWoche() && jetzt.soll > 0 && jetzt.ist >= jetzt.soll) n++;
  for (mo = plus(mo, -7); mo >= ersteWoche(); mo = plus(mo, -7)) {
    const w = woche(mo);
    if (w.soll === 0) continue;
    if (w.ist < w.soll) break;
    n++;
  }
  return n;
}

/* ---------- Standort ---------- */
function position() {
  return new Promise((ok, nein) => {
    if (!navigator.geolocation) return nein(new Error('Dieses Gerät liefert keinen Standort.'));
    navigator.geolocation.getCurrentPosition(p => ok(p.coords),
      () => nein(new Error('Standort nicht verfügbar. Bitte den Zugriff in den Einstellungen erlauben.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}
function meter(a, b) {
  const g = Math.PI / 180;
  const x = Math.sin((b.lat - a.lat) * g / 2) ** 2 + Math.cos(a.lat * g) * Math.cos(b.lat * g) * Math.sin((b.lon - a.lon) * g / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
}
async function amStudio() {
  const c = await position();
  if (c.accuracy > 150) throw new Error('Standort noch zu ungenau. Kurz ans Fenster gehen und erneut versuchen.');
  const m = meter(S.studio, { lat: c.latitude, lon: c.longitude });
  if (m > RADIUS) throw new Error(`Du bist etwa ${m > 2000 ? Math.round(m / 1000) + ' km' : Math.round(m) + ' m'} vom Studio entfernt.`);
}

/* ---------- Oberfläche ---------- */
let seite = 'woche', wetter = null, wetterFehler = '', uhr, weiter = '', verborgen = 0, neueVersion = false;
const $ = id => document.getElementById(id);
function melde(t) { $('meldung').textContent = t; clearTimeout(uhr); uhr = setTimeout(() => $('meldung').textContent = '', 5000); }
const ICON = {
  uebungen: '<path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/>',
  woche: '<path d="M4 5h16v16H4zM4 10h16M8 3v4M16 3v4"/>',
  rad: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-8h5l3 8M10 8l3 8H6"/>',
  gewicht: '<path d="M3 17l5-5 4 3 8-9M15 6h5v5"/>',
  verlauf: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'
};
const NAMEN = { woche: 'Woche', uebungen: 'Übungen', rad: 'Rad', gewicht: 'Gewicht', verlauf: 'Verlauf' };
const knopf = (akt, text, klasse = '', arg = '') => `<button class="${klasse}" data-a="${akt}" data-arg="${arg}">${text}</button>`;

function zeichne() {
  if (!S) return zeichneSperre();
  $('nav').innerHTML = S.plan ? Object.keys(NAMEN).map(k => `<button data-a="seite" data-arg="${k}" ${k === seite ? 'aria-current="page"' : ''}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${ICON[k]}</svg>${NAMEN[k]}</button>`).join('') : '';
  $('nav').hidden = !S.plan; $('gear').hidden = !S.plan;
  if (seite === 'einstellungen' || seite === 'plan') $('gear').setAttribute('aria-current', 'page'); else $('gear').removeAttribute('aria-current');
  const [titel, unter, html] = !S.plan || seite === 'plan' ? ansichtPlan() : { woche: ansichtWoche, uebungen: ansichtUebungen, rad: ansichtRad, gewicht: ansichtGewicht, verlauf: ansichtVerlauf, einstellungen: ansichtEinstellungen }[seite]();
  $('titel').textContent = titel; $('unter').textContent = unter; $('main').innerHTML = html;
  if (weiter) { const el = document.querySelector(weiter); weiter = ''; if (el) { const zu = el.closest('details'); if (zu) zu.open = true; el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } }
}

function zeichneSperre() {
  tresorLesen();
  $('nav').innerHTML = ''; $('nav').hidden = true; $('gear').hidden = true;
  $('titel').textContent = 'Wächter Training';
  $('unter').textContent = tresor ? 'Gesperrt' : 'Schütze deine Daten';
  const feld = (id, text, ac, hint) => `<label>${text}<input type="password" id="${id}" autocomplete="${ac}" enterkeyhint="${hint}" required></label>`;
  const nutzer = '<input class="versteckt" type="text" autocomplete="username" value="training" readonly tabindex="-1" aria-hidden="true">';
  $('main').innerHTML = tresor
    ? `${mitGesicht() ? knopf('faceId', 'Mit Face ID entsperren') : ''}<form class="k" id="fAuf">${nutzer}${feld('pw', 'Passwort', 'current-password', 'go')}<button type="submit" class="${mitGesicht() ? 'leer' : ''}">Entsperren</button></form>`
    : `<form class="k" id="fNeu">${nutzer}<div class="s">Deine Einträge werden mit diesem Passwort verschlüsselt. Face ID schaltest du danach ein.</div>${feld('pw', 'Neues Passwort, mindestens 8 Zeichen', 'new-password', 'next')}${feld('pw2', 'Passwort wiederholen', 'new-password', 'go')}<div class="s">Vergisst du es und Face ID geht nicht, sind die Daten verloren. Speichere es im Passwort-Manager.</div><button type="submit">Passwort festlegen</button></form><label class="btn">Sicherung laden<input type="file" accept="application/json,.json" data-a="import" hidden></label>${sichNeuKarte()}`;
}
function entsperrt(daten) {
  S = sauber(daten); gespeichertIst(S); seite = 'woche';
  // Lief die Sicherung bisher über den Schlüssel der Rezept-App, bleibt sie verbunden.
  if (!S.sichKey && S.rezKey && merker().sha && !wartKey) { S.sichKey = S.rezKey; speichern(); }
  if (wartKey && wartKey !== sichKey()) { S.sichKey = wartKey; speichern(); }
  wartKey = '';
  sendeRadtage(); sichPlanen(300);
}

/* ---------- Radtage an die Rezept-App ---------- */
// Übertragen werden nur die Daten der Radtage ab heute, in das private Repository rezepte-daten.
const REZ_API = 'https://api.github.com/repos/gtryh9586n-creator/rezepte-daten/contents/plan.json';
let rezStand = '', rezLaeuft = false;
const radTage = () => Object.keys(S.rad).filter(t => t >= heute() && !frei_(t)).sort();
async function githubPlan(key, neu) {
  const kopf = { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json' };
  for (let versuch = 0; ; versuch++) {
    const a = await fetch(REZ_API, { headers: kopf, cache: 'no-store' });
    if (!a.ok) throw Object.assign(new Error(a.status), { status: a.status });
    const j = await a.json();
    const plan = JSON.parse(new TextDecoder().decode(ab64(j.content.replace(/\s/g, ''))));
    if (!neu) return;
    plan.radApp = neu;
    const p = await fetch(REZ_API, { method: 'PUT', headers: kopf, body: JSON.stringify({ message: 'Fitness-App: Radtage', sha: j.sha, content: b64(new TextEncoder().encode(JSON.stringify(plan, null, 1))) }) });
    if (p.ok) return;
    if (![409, 422].includes(p.status) || versuch >= 3) throw Object.assign(new Error(p.status), { status: p.status });
  }
}
async function sendeRadtage() {
  if (!S || !S.rezKey || rezLaeuft) return;
  const tage = radTage(), text = JSON.stringify(tage);
  if (text === S.radGesendet) return;
  rezLaeuft = true;
  let ok = false;
  try {
    await githubPlan(S.rezKey, tage); ok = true; rezStand = '';
    if (S) { S.radGesendet = text; await speichern(); }
  } catch (e) {
    rezStand = e.status === 401 ? 'Der GitHub-Schlüssel ist abgelaufen.' : 'Übertragung an die Rezept-App hat nicht geklappt. Neuer Versuch bei der nächsten Änderung.';
    if (S && e.status === 401) SCHLUESSEL.abgelaufen({ ...neuerRezSchluessel(), titel: 'Dein Schlüssel für die Rezept-App ist abgelaufen' });
  }
  rezLaeuft = false;
  if (ok) sendeRadtage(); // falls sich währenddessen etwas geändert hat
}
function rezeptKarte() {
  return `<details class="k"${S.rezKey ? '' : ' open'}><summary>Rezept-App</summary>${S.rezKey
    ? `<div class="s">${rezStand || 'Verbunden. Deine Radtage werden automatisch übertragen.'}</div>${knopf('rezTauschen', 'GitHub-Schlüssel tauschen', 'leer')}${knopf('rezTrennen', 'Verbindung trennen', 'leer')}`
    : `<div class="s">Füge denselben GitHub-Schlüssel wie in der Rezept-App ein. Er wird mit deinen Trainingsdaten verschlüsselt.</div><label>GitHub-Schlüssel<input id="rezKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>${knopf('rezVerbinden', 'Verbinden', '')}`}</details>`;
}
async function gesichtAuf(leise) {
  try { const d = await mitFaceId(); if (!S) { entsperrt(d); zeichne(); } }
  catch (e) { if (!S && !(leise && e.name === 'NotAllowedError')) melde(GESICHT.meldung(e)); }
}
const gesichtSofort = () => { if (!S && mitGesicht()) GESICHT.sofort(() => { if (!S) gesichtAuf(true); }); };
const gesichtAnbieten = () => { if (!mitGesicht()) GESICHT.anbieten(faceIdEinrichten); };
function abschliessen() { GESICHT.weg(); SCHLUESSEL.zu(); if (neueVersion) return location.reload(); S = null; sperren(); sichKonflikt = null; sichStand = ''; wetter = null; $('meldung').textContent = ''; zeichne(); }

function ansichtPlan() {
  const p = S.plan || {};
  const naechsterMontag = plus(montag(heute()), 7);
  const start = p.start || naechsterMontag;
  const tage = (name, text, wert) => `<fieldset id="${name}"><legend>${text}</legend><div class="tage">${TAGE.map((t, i) => `<label class="tag"><input type="radio" name="${name}" value="${i}" aria-label="${t}" ${wert === i ? 'checked' : ''}><span>${t.slice(0, 2)}</span></label>`).join('')}</div></fieldset>`;
  return ['Dein Plan', 'Zweimal Studio pro Woche', `<div class="k">
${tage('pTag1', 'Fester Tag', p.tag1)}
${tage('pTag2', 'Zweiter Tag', p.tag2)}
<label>Uhrzeit<input type="time" id="pZeit" value="${p.zeit || '06:00'}"></label>
<label>Start<input type="date" id="pStart" value="${start}"></label>
<label>Zweiter Tag ist fix ab<input type="date" id="pFix" value="${p.fixAb || plus(start, 42)}"></label>
<div class="s">Bis dahin wählst du den zweiten Tag jede Woche neu, wenn er nicht passt.</div>
${knopf('planSpeichern', 'Plan speichern')}</div>`];
}

const kopfzahl = (gross, klein, ist, soll) => `<div class="top"><div class="z">${gross}</div><div class="s">${klein}</div>${soll ? `<progress max="${soll}" value="${Math.min(ist, soll)}" aria-label="${ist} von ${soll}"></progress>` : ''}</div>`;
function ansichtWoche() {
  const h = heute(), mo = montag(h < S.plan.start ? S.plan.start : h), w = woche(mo);
  let out = sichFrage() + kopfzahl(w.soll ? `${w.ist} von ${w.soll} Trainings` : 'Diese Woche ist Pause', `${serie()} ${serie() === 1 ? 'Woche' : 'Wochen'} in Folge geschafft`, w.ist, w.soll);
  if (!S.studio) out += `<div class="k warn"><h2>Studio speichern</h2><div class="s">Einmal tippen, während du im Studio bist. Ohne Standort gibt es kein Einchecken.</div>${knopf('studio', 'Dieses Studio speichern')}</div>`;
  const offenHeute = S.offen && S.offen.tag === h;
  const studioHeute = !S.da[h] && h >= S.plan.start && (offenHeute || w.geplant.includes(h)) && !frei_(h);
  if (studioHeute) {
    out += `<div class="k"><div class="s">Heute · ${lang(h)}</div><h2>Studio um ${zeitFuer(h)}</h2>`;
    if (offenHeute) {
      const ab = new Date(S.offen.seit + MIN_MINUTEN * 6e4).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      out += `<div>Eingecheckt. Auschecken ab ${ab}.</div>${knopf('aus', 'Auschecken')}`;
    } else out += S.studio ? knopf('ein', 'Einchecken') : '<div>Speichere zuerst dein Studio.</div>';
    out += `<div class="r">${knopf('seite', 'Übungen', 'leer f', 'uebungen')}${knopf('kalender', 'In den Kalender', 'leer f', 'studio|' + h)}</div></div>`;
  }
  const fehlt = w.soll - w.ist;
  let tage = '';
  w.geplant.slice().sort().forEach(t => {
    if (t === h && studioHeute) return;
    const status = S.da[t] ? 'Bestätigt' : istKrank(t) ? 'Krank' : imUrlaub(t) ? 'Urlaub' : t < h && t >= S.plan.start ? 'Verpasst' : t < S.plan.start ? 'Vor dem Start' : 'Geplant';
    const frei = w.tage.some(x => x >= h && x >= S.plan.start && !w.geplant.includes(x) && !S.da[x] && !frei_(x));
    const darf = (status === 'Geplant' || status === 'Verpasst') && fehlt > 0 && frei;
    const ziele = w.tage.filter(x => x >= h && x >= S.plan.start && !w.geplant.includes(x) && !S.da[x] && !frei_(x));
    const wahl = `<select data-a="verschieben" data-arg="${t}" aria-label="Neuer Tag statt ${lang(t)}"><option value="">Tag wählen</option>${ziele.map(x => `<option value="${x}">${lang(x)}</option>`).join('')}</select>`;
    const farbe = status === 'Bestätigt' ? 'gut' : status === 'Verpasst' ? 'gelb' : '';
    const kopf = `<span><b>${lang(t)}</b><br><span class="s ${farbe}">${status === 'Bestätigt' ? '✓ ' : ''}${status} · <span data-uhr="${t}">${zeitFuer(t)}</span></span></span>`;
    if (status === 'Geplant') tage += `<details><summary>${kopf}</summary><div class="r"><input class="f" type="time" data-a="zeit" data-arg="${t}" value="${zeitFuer(t)}" aria-label="Uhrzeit am ${lang(t)}">${knopf('kalender', 'In den Kalender', 'leer f', 'studio|' + t)}</div>${darf ? `<label>Verschieben auf${wahl}</label>` : ''}</details>`;
    else tage += `<div>${kopf}${darf ? `<label>Ersatztag wählen${wahl}</label>` : ''}</div>`;
  });
  if (tage) out += `<div class="list">${tage}</div>`;
  const moeglich = new Set(w.geplant.filter(t => t >= h && !S.da[t] && !frei_(t))).size;
  if (mo <= h && fehlt > 0 && moeglich < fehlt) out += `<div class="k warn"><b>Noch ${fehlt}× Studio offen.</b><div class="s">Wähle oben einen Ersatztag, solange die Woche läuft.</div></div>`;
  const krank = S.krank.find(u => u.bis >= h);
  const dauer = [[3, '3 Tage'], [7, '1 Woche'], [14, '2 Wochen']].map(([n, t]) => knopf('krankTage', t, 'leer f', n)).join('');
  const eingabe = wert => `<div class="s">Inklusive Schonzeit. Die Pause beginnt heute.</div><div class="r">${dauer}</div><label>Oder bis einschließlich<input type="date" data-a="krankBis" min="${h}" value="${wert}"></label>`;
  out += krank
    ? `<div class="k"><h2>Krank bis ${kurz(krank.bis)}</h2>${knopf('fit', 'Ab heute wieder fit', 'leer')}<details><summary>Pause ändern</summary>${eingabe(krank.bis)}</details></div>`
    : `<details class="k"><summary>Ich bin krank</summary>${eingabe('')}</details>`;
  out += '<div class="s">Was bis Mitternacht nicht ein- und ausgecheckt ist, zählt an diesem Tag nicht. Nachtragen geht nicht.</div>';
  return [h < S.plan.start ? `Start am ${kurz(S.plan.start)}` : 'Diese Woche', `KW ${kw(mo)} · ${kurz(mo)} bis ${kurz(plus(mo, 6))}`, out];
}

const streckeKarte = () => { const st = S.strecke; return `<details class="k" ${st ? '' : 'open'}><summary>${st ? `${esc(st.von.name)} → ${esc(st.nach.name)}` : 'Deine Strecke'}</summary>
<label>Start (Ort oder PLZ)<input id="oVon" enterkeyhint="next" value="${st ? esc(st.von.name.split(',')[0]) : ''}"></label>
<label>Ziel (Ort oder PLZ)<input id="oNach" enterkeyhint="next" value="${st ? esc(st.nach.name.split(',')[0]) : ''}"></label>
<div class="r"><label>Hinfahrt<input type="time" id="oHin" value="${st ? st.hin : '07:00'}"></label><label>Rückfahrt<input type="time" id="oZur" value="${st ? st.zurueck : '16:00'}"></label></div>
${knopf('strecke', 'Strecke speichern', 'leer')}
<label>Vorschlagen ab (°C zur Hinfahrt)<input type="number" data-a="temp" value="${S.minTemp}"></label></details>`; };
function ansichtRad() {
  const h = heute(), mo = montag(h), st = S.strecke;
  const zahl = [...Array(7)].filter((_, i) => S.rad[plus(mo, i)] === 'gefahren').length;
  let out = kopfzahl(`${zahl} von 2 Fahrten`, 'Bonus, kein Muss', zahl, 2) + (st ? '' : streckeKarte());
  out += `<div class="k"><h2>Deine Bürotage</h2><div class="r">${[0, 1, 2, 3, 4].map(n => `<button class="f tagknopf ${S.buero.includes(n) ? 'hell' : 'leer'}" data-a="buero" data-arg="${n}" aria-pressed="${S.buero.includes(n)}" aria-label="${TAGE[n]}">${TAGE[n].slice(0, 2)}</button>`).join('')}</div>${S.buero.length ? '' : '<div class="s">Tippe deine Bürotage an, dann zeigt die Liste nur diese.</div>'}</div>`;
  const tausch = tauschTage();
  out += Object.values(tausch).filter((v, i, a) => a.indexOf(v) === i).map(v => `<div class="k warn"><b>Tausch-Tipp</b><div>${v}</div></div>`).join('');
  if (!st) out += '<div class="s">Für die Wettervorschau bitte zuerst die Strecke speichern.</div>';
  else if (!wetter) { out += `<div class="s">${wetterFehler || 'Wetter wird geladen …'}</div>`; if (!wetterFehler) ladeWetter(); }
  let tage = '';
  for (let i = 0; i < 7; i++) {
    const t = plus(h, i), w = wetter && wetter[t], stand = S.rad[t];
    // Nur Bürotage zeigen, dazu heute, Geplantes und vorgeschlagene Tauschtage.
    if (S.buero.length && i > 0 && !stand && !S.buero.includes(wtag(t)) && !tausch[t]) continue;
    const zusatz = (S.buero.length && wtag(t) < 5 && !S.buero.includes(wtag(t)) ? ' · sonst Homeoffice' : '') + (slots(montag(t)).includes(t) ? ' · auch Studiotag' : '');
    const da = w && w.temp !== null;
    const gut = da && w.temp >= S.minTemp && w.regen <= 30;
    const info = da ? `${Math.round(w.temp)} °C · Regenrisiko ${w.regen} %${gut ? ' · passt' : w.temp < S.minTemp ? ' · zu kalt' : ' · Regen möglich'}` : 'Keine Vorhersage';
    const k = stand === 'gefahren' ? '<span class="s gut">✓ Gefahren</span>' : istKrank(t) ? '<span class="s">Krank</span>' : knopf('radPlan', stand ? 'Geplant' : 'Einplanen', stand ? 'hell' : 'leer', t);
    let mehr = '';
    if (stand === 'geplant' && !istKrank(t)) mehr += `<label>Abfahrt<input type="time" data-a="radZeit" data-arg="${t}" value="${S.radZeit[t] || (st ? st.hin : '07:00')}"></label>${knopf('kalender', 'In den Kalender', 'leer', 'rad|' + t)}`;
    if (i === 0 && stand !== 'gefahren' && !istKrank(t)) mehr += knopf('radDa', 'Heute gefahren', stand ? '' : 'leer');
    tage += `<div><div class="r"><div><b>${i === 0 ? 'Heute' : lang(t)}</b><div class="s">${info}${zusatz}</div></div>${k}</div>${mehr}</div>`;
  }
  if (tage) out += `<div class="list">${tage}</div>`;
  out += '<div class="s">Wetter und Ortssuche: Open-Meteo.com. Abgefragt werden deine Ortseingaben und deren auf etwa 10 km gerundete Lage.</div>';
  return ['Mit dem Rad', 'Die nächsten sieben Tage', out];
}
const radWetterGut = t => !!(wetter && wetter[t] && wetter[t].temp !== null && wetter[t].temp >= S.minTemp && wetter[t].regen <= 30);
// Reichen die Bürotage einer Woche nicht für zwei Fahrten, werden passende Homeoffice-Tage zum Tausch vorgeschlagen.
function tauschTage() {
  const vorschlag = {}, h = heute();
  if (!wetter || !S.buero.length) return vorschlag;
  const tage = [...Array(7)].map((_, i) => plus(h, i)).filter(t => wtag(t) < 5 && wetter[t] && !frei_(t));
  for (const mo of new Set(tage.map(montag))) {
    const woche_ = tage.filter(t => montag(t) === mo);
    const gefahren = [...Array(7)].filter((_, i) => S.rad[plus(mo, i)] === 'gefahren').length;
    const gutBuero = woche_.filter(t => S.buero.includes(wtag(t)) && S.rad[t] !== 'gefahren' && radWetterGut(t));
    let fehlt = 2 - gefahren - gutBuero.length;
    const schlecht = woche_.filter(t => S.buero.includes(wtag(t)) && !radWetterGut(t));
    for (const t of woche_) {
      if (fehlt <= 0 || !schlecht.length) break;
      if (S.buero.includes(wtag(t)) || S.rad[t] === 'gefahren' || !radWetterGut(t)) continue;
      const statt = schlecht.shift();
      vorschlag[t] = `Fahr am ${lang(t)} ins Büro und mach dafür am ${lang(statt)} Homeoffice.`;
      fehlt--;
    }
  }
  return vorschlag;
}
async function findeOrt(text) {
  const j = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=de&countryCode=DE&name=${encodeURIComponent(text)}`)).json();
  const o = j.results && j.results[0];
  if (!o) throw new Error(`„${text}“ nicht gefunden. Versuch es mit der Postleitzahl.`);
  return { name: [o.name, o.admin3 || o.admin1].filter(Boolean).join(', '), lat: o.latitude, lon: o.longitude };
}
// Je Tag: kälterer Wert zur Hinfahrt und höchstes Regenrisiko beider Orte zu Hin- und Rückfahrt.
async function ladeWetter() {
  try {
    const { von, nach, hin, zurueck } = S.strecke;
    const w = {}, hH = +hin.slice(0, 2), hZ = +zurueck.slice(0, 2);
    for (const o of [von, nach]) {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${o.lat.toFixed(1)}&longitude=${o.lon.toFixed(1)}&hourly=temperature_2m,precipitation_probability&forecast_days=7&timezone=auto`;
      const j = await (await fetch(url)).json();
      j.hourly.time.forEach((z, i) => {
        const [tag, uhrzeit] = z.split('T'), std = +uhrzeit.slice(0, 2);
        w[tag] = w[tag] || { temp: null, regen: 0 };
        const t = j.hourly.temperature_2m[i];
        if (std === hH && t !== null) w[tag].temp = w[tag].temp === null ? t : Math.min(w[tag].temp, t);
        // Eine Stunde Fahrt: Start- und Folgestunde prüfen.
        if (std === hH || std === hH + 1 || std === hZ || std === hZ + 1) w[tag].regen = Math.max(w[tag].regen, Number(j.hourly.precipitation_probability[i]) || 0);
      });
    }
    wetter = w;
  } catch { wetterFehler = 'Wetter gerade nicht abrufbar.'; }
  if (seite === 'rad') zeichne();
}

/* ---------- Kalender (.ics) ---------- */
function kalenderDatei(art, t) {
  const rad = art === 'rad';
  const zeit = rad ? S.radZeit[t] || (S.strecke ? S.strecke.hin : '07:00') : zeitFuer(t);
  const von = new Date(`${t}T${zeit}:00`), bis = new Date(von.getTime() + 36e5);
  const z = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Waechter//Training//DE', 'BEGIN:VEVENT',
    `UID:${art}-${t}@waechter-training`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(von)}`, `DTEND:${z(bis)}`,
    `SUMMARY:${rad ? 'Mit dem Rad zur Arbeit' : 'Training im Studio'}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Training', `TRIGGER:-PT${rad ? 30 : 60}M`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  a.download = `${art}-${t}.ics`; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function kurve() {
  const g = S.gewicht.slice().sort((a, b) => a.tag.localeCompare(b.tag));
  if (g.length < 2) return '<div class="s">Ab zwei Einträgen siehst du hier deinen Trend.</div>';
  const trend = g.map(p => { const f = g.filter(q => q.tag > plus(p.tag, -28) && q.tag <= p.tag); return f.reduce((a, q) => a + q.kg, 0) / f.length; });
  const alle = g.map(p => p.kg).concat(S.ziel ?? []);
  const min = Math.min(...alle) - 1, max = Math.max(...alle) + 1;
  const t0 = datum(g[0].tag), span = (datum(g[g.length - 1].tag) - t0) || 1;
  const x = p => 6 + (datum(p.tag) - t0) / span * 306, y = v => 8 + (max - v) / (max - min) * 124;
  return `<svg width="100%" viewBox="0 0 318 140" role="img" aria-label="Gewichtstrend, zuletzt ${trend[trend.length - 1].toFixed(1)} Kilogramm im Schnitt">${S.ziel !== null ? `<path d="M0 ${y(S.ziel)}H318" stroke="#A8A5A3" stroke-width="2" stroke-dasharray="6 6"/>` : ''}${g.map(p => `<circle cx="${x(p)}" cy="${y(p.kg)}" r="3" fill="#A8A5A3"/>`).join('')}<polyline points="${g.map((p, i) => `${x(p)},${y(trend[i])}`).join(' ')}" fill="none" stroke="#5FB88A" stroke-width="3"/></svg><div class="s">Grün: Schnitt der letzten 4 Wochen (zuletzt ${trend[trend.length - 1].toFixed(1).replace('.', ',')} kg) · gestrichelt: Ziel</div>`;
}
function ansichtGewicht() {
  const w = S.wiegen;
  let out = '';
  if (w !== 'o') out += `<div class="k"><h2>Trend</h2>${kurve()}</div><div class="k"><label>${w === 'w' ? 'Heute wiegen (einmal pro Woche)' : 'Heute wiegen (einmal im Monat)'}<input inputmode="decimal" id="kg"></label>${knopf('wiegen', 'Eintragen')}</div>`;
  out += `<div class="k"><div class="r"><label class="f">Start (kg)<input inputmode="decimal" enterkeyhint="next" data-a="start" value="${S.start ?? ''}"></label><label class="f">Ziel (kg)<input inputmode="decimal" enterkeyhint="done" data-a="ziel" value="${S.ziel ?? ''}"></label></div></div>`;
  out += `<div class="r">${[['w', 'Wöchentlich'], ['m', 'Monatlich'], ['o', 'Aus']].map(([k, n]) => knopf('rhythmus', n, 'f ' + (w === k ? 'hell' : 'leer'), k)).join('')}</div>`;
  return ['Gewicht', 'Nebenwert · zählt nicht zur Serie', out];
}

function rueckblick() {
  const w = woche(montag(heute()));
  const rad = w.tage.filter(t => S.rad[t] === 'gefahren').length;
  return `Mein Wochenrückblick (KW ${kw(w.tage[0])}): Studio ${w.ist} von ${w.soll}, Rad ${rad}×, Serie ${serie()}.`;
}
function ansichtVerlauf() {
  let zeilen = '';
  for (let mo = plus(montag(heute()), -7), i = 0; mo >= ersteWoche() && i < 12; mo = plus(mo, -7), i++) {
    const w = woche(mo);
    zeilen += `<div class="zeile"><span>KW ${kw(mo)}</span><span class="${w.soll && w.ist >= w.soll ? 'gut' : ''}">${w.soll && w.ist >= w.soll ? '✓ ' : ''}${w.soll === 0 ? 'Pause' : `${w.ist} von ${w.soll}`}</span></div>`;
  }
  const morgen = plus(heute(), 1);
  const url = S.urlaub.filter(u => u.bis >= heute()).map(u => `<div class="zeile"><span>${kurz(u.von)} bis ${kurz(u.bis)}</span></div>`).join('');
  return ['Verlauf', 'Was zählt, ist bestätigt', `${kopfzahl(`${serie()} ${serie() === 1 ? 'Woche' : 'Wochen'} in Folge`, 'Studio-Ziel erreicht')}
<div class="k"><h2>Letzte Wochen</h2>${zeilen || '<div class="s">Noch keine abgeschlossene Woche.</div>'}</div>
<div class="k"><h2>Urlaub vorher eintragen</h2><div class="r"><label class="f">Von<input type="date" data-a="uVon" id="uVon" min="${morgen}"></label><label class="f">Bis<input type="date" id="uBis" min="${morgen}"></label></div>${knopf('urlaub', 'Urlaub speichern', 'leer')}${url}</div>
${knopf('teilen', 'Wochenrückblick teilen', 'leer')}`];
}
function ansichtEinstellungen() {
  return ['Einstellungen', STAND, `<div class="k"><h2>Training</h2>${knopf('seite', 'Plan ändern', 'leer', 'plan')}${knopf('studio', 'Studio-Standort neu speichern', 'leer')}</div>
${streckeKarte()}
${sichKarte()}
${rezeptKarte()}
<details class="k"><summary>Sicherheit</summary>${GESICHT.moeglich() ? knopf('faceIdEin', mitGesicht() ? 'Face ID neu einrichten' : 'Face ID einrichten', 'leer') : ''}${knopf('sperre', 'Jetzt sperren', 'leer')}${knopf('export', 'Sicherung herunterladen', 'leer')}<label class="btn">Sicherung laden<input type="file" accept="application/json,.json" data-a="import" hidden></label><div class="s">Die Sicherung ist mit deinem Passwort verschlüsselt. ${STAND}</div></details>`];
}

/* ---------- Aktionen ---------- */
const zahlAus = v => { const n = Number(String(v).trim().replace(',', '.')); return String(v).trim() && isFinite(n) && n > 20 && n < 400 ? n : null; };
// Zeitfelder zeichnen nicht neu, deshalb wird die angezeigte Uhrzeit hier nachgezogen.
const uhrText = (k, v) => { const el = document.querySelector(`[data-uhr="${k}"]`); if (el) el.textContent = v; };
const AKTION = {
  seite: a => { bearbeite = null; seite = a; wetterFehler = ''; scrollTo(0, 0); },
  planSpeichern: () => {
    const v = id => $(id).value;
    const tag = n => { const el = document.querySelector(`input[name=${n}]:checked`); return el ? el.value : ''; };
    if (['pStart', 'pZeit', 'pFix'].some(id => v(id) === '') || tag('pTag1') === '' || tag('pTag2') === '') return melde('Bitte alle Felder ausfüllen.');
    if (tag('pTag1') === tag('pTag2')) return melde('Die beiden Tage müssen verschieden sein.');
    const neu = { start: v('pStart'), zeit: v('pZeit').slice(0, 5), tag1: +tag('pTag1'), tag2: +tag('pTag2'), fixAb: v('pFix') };
    // Laufende und vergangene Wochen behalten ihre bisherigen Tage.
    if (S.plan) for (let mo = ersteWoche(); mo <= montag(heute()); mo = plus(mo, 7)) S.wochen[mo] = slots(mo);
    S.plan = neu; seite = 'woche';
  },
  studio: async () => {
    if (S.studio && !confirm('Gespeichertes Studio durch den jetzigen Standort ersetzen?')) return;
    melde('Standort wird gesucht …');
    const c = await position();
    if (c.accuracy > 100) return melde('Standort noch zu ungenau. Bitte erneut versuchen.');
    S.studio = { lat: c.latitude, lon: c.longitude }; wetter = null; melde('Studio gespeichert.');
  },
  ein: async () => { melde('Standort wird geprüft …'); await amStudio(); S.offen = { tag: heute(), seit: Date.now() }; melde('Eingecheckt.'); },
  aus: async () => {
    if (!S.offen || S.offen.tag !== heute()) return;
    const rest = Math.ceil(MIN_MINUTEN - (Date.now() - S.offen.seit) / 6e4);
    if (rest > 0) return melde(`Noch ${rest} Minuten bis zum Auschecken.`);
    melde('Standort wird geprüft …'); await amStudio();
    S.da[heute()] = true; S.offen = null; melde('Bestätigt. Du warst da.');
  },
  verschieben: (alt, neu) => {
    const mo = montag(alt), t = slots(mo);
    if (!neu || neu < heute() || montag(neu) !== mo || t.includes(neu)) return;
    S.wochen[mo] = t.map(x => x === alt ? neu : x);
    weiter = `input[data-a="zeit"][data-arg="${neu}"]`;
  },
  radPlan: t => { if (S.rad[t]) delete S.rad[t]; else { S.rad[t] = 'geplant'; weiter = `input[data-a="radZeit"][data-arg="${t}"]`; } },
  buero: n => { n = +n; S.buero = S.buero.includes(n) ? S.buero.filter(x => x !== n) : [...S.buero, n]; },
  kalender: a => { const [art, t] = a.split('|'); kalenderDatei(art, t); },
  zeit: (t, v) => { if (v) { S.zeiten[t] = v; uhrText(t, v); } },
  radZeit: (t, v) => { if (v) { S.radZeit[t] = v; uhrText('rad' + t, v); } },
  strecke: async () => {
    const [a, b, hin, zurueck] = ['oVon', 'oNach', 'oHin', 'oZur'].map(id => $(id).value.trim());
    if (!a || !b || !hin || !zurueck) return melde('Bitte Start, Ziel und beide Zeiten ausfüllen.');
    melde('Orte werden gesucht …');
    S.strecke = { von: await findeOrt(a), nach: await findeOrt(b), hin, zurueck };
    wetter = null; wetterFehler = ''; melde('Strecke gespeichert. Bitte Ortsnamen kurz prüfen.');
  },
  krankTage: n => krankMelden(plus(heute(), n - 1)),
  krankBis: (_, v) => krankMelden(v),
  uVon: (_, v) => { const bis = $('uBis'); bis.min = v; if (!bis.value || bis.value < v) bis.value = v; bis.focus(); },
  faceIdEin: async () => { await faceIdEinrichten(); GESICHT.weg(); melde('Face ID ist eingerichtet.'); },
  faceId: () => gesichtAuf(),
  sperre: () => abschliessen(),
  // Bereits vergangene Krankheitstage bleiben bestehen.
  fit: () => {
    const h = heute();
    S.krank = S.krank.map(u => u.bis >= h ? { von: u.von, bis: plus(h, -1) } : u).filter(u => u.bis >= u.von);
    melde('Schön, dass du wieder fit bist.');
  },
  radDa: () => { S.rad[heute()] = 'gefahren'; },
  rezVerbinden: async () => {
    const key = $('rezKey').value.trim();
    if (!key) return melde('Bitte den Schlüssel einfügen.');
    try { await githubPlan(key); } catch { return melde('Der Schlüssel hat keinen Zugriff auf rezepte-daten.'); }
    S.rezKey = key; S.radGesendet = null; melde('Mit der Rezept-App verbunden.');
  },
  rezTrennen: () => { S.rezKey = ''; S.radGesendet = null; },
  temp: (_, v) => { if (v !== '' && isFinite(+v)) S.minTemp = +v; },
  start: (_, v) => { S.start = zahlAus(v); },
  ziel: (_, v) => { S.ziel = zahlAus(v); },
  wiegen: () => {
    const kg = zahlAus($('kg').value);
    if (kg === null) return melde('Bitte ein Gewicht in kg eingeben.');
    S.gewicht = S.gewicht.filter(g => g.tag !== heute()).concat({ tag: heute(), kg }); melde('Eingetragen.');
  },
  rhythmus: a => { S.wiegen = a; },
  urlaub: () => {
    const von = $('uVon').value, bis = $('uBis').value;
    if (!von || !bis || bis < von) return melde('Bitte Von und Bis wählen.');
    if (von <= heute()) return melde('Urlaub geht nur ab morgen.');
    S.urlaub.push({ von, bis }); melde('Urlaub gespeichert.');
  },
  teilen: async () => {
    const text = rueckblick();
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); melde('Rückblick kopiert.'); } }
    catch { /* abgebrochen */ }
  },
  export: async () => {
    await speichern();
    const { bio, ...ohne } = tresor;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(ohne)], { type: 'application/json' }));
    a.download = `training-sicherung-${heute()}.json`; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
  import: async (_, __, el) => {
    let neu;
    try { neu = JSON.parse(await el.files[0].text()); } catch { return melde('Diese Datei ist keine gültige Sicherung.'); }
    if (!istTresor(neu)) return melde('Diese Datei ist keine gültige Sicherung.');
    if (tresorLesen() && !confirm('Alle Einträge durch die Sicherung ersetzen?')) return;
    localStorage.setItem(TRESOR, JSON.stringify(neu));
    abschliessen(); melde('Sicherung geladen. Bitte mit ihrem Passwort entsperren.');
  }
};
function krankMelden(bis) {
  const h = heute();
  if (!bis || bis < h) return melde('Bitte wählen, bis wann du pausierst.');
  const laufend = S.krank.find(u => u.bis >= h);
  if (laufend) laufend.bis = bis; else S.krank.push({ von: h, bis });
  if (S.offen && S.offen.tag === h) S.offen = null;
  melde('Gute Besserung. Die Pause ist eingetragen.');
}
// Diese Eingaben speichern, ohne neu zu zeichnen, damit die iOS-Auswahlräder offen bleiben.
const OHNE_ZEICHNEN = ['keyTauschen', 'rezTauschen', 'zeit', 'radZeit', 'uVon', 'kalender', 'export'];
Object.assign(AKTION, UEBUNG_AKTION, SICH_AKTION);
async function fuehreAus(el) {
  const name = el.dataset.a;
  if (!S && !['faceId', 'import', 'sichHolen'].includes(name)) return;
  try { await AKTION[name](el.dataset.arg, el.value, el); await speichern(); sendeRadtage(); }
  catch (e) { melde(e.name === 'NotAllowedError' ? 'Face ID abgebrochen. Tippe noch einmal.' : e.message); }
  if (!OHNE_ZEICHNEN.includes(name)) zeichne();
}
document.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) fuehreAus(b); });
document.addEventListener('change', e => { if (e.target.dataset.a) fuehreAus(e.target); });
document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target.id, pw = $('pw').value, knopfEl = e.target.querySelector('button');
  if (form === 'fNeu' && pw.length < 8) return melde('Mindestens 8 Zeichen.');
  if (form === 'fNeu' && pw !== $('pw2').value) return melde('Die Passwörter sind verschieden.');
  knopfEl.disabled = true;
  try {
    if (form === 'fNeu') {
      // Bisher unverschlüsselte Einträge übernehmen und danach löschen.
      const daten = sauber(klartext());
      await neuerTresor(pw, daten); localStorage.removeItem(KEY); entsperrt(daten); seite = 'einstellungen';
      zeichne(); gesichtAnbieten();
      return;
    }
    GESICHT.abbrechen(); entsperrt(await mitPasswort(pw)); zeichne(); gesichtAnbieten();
  } catch { melde(form === 'fAuf' ? 'Falsches Passwort.' : 'Speichern nicht möglich.'); knopfEl.disabled = false; }
});
// Enter springt zum nächsten Feld.
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  const felder = [...document.querySelectorAll('main input:not([type=file]):not([type=radio]):not([type=number]):not(.versteckt)')];
  const n = felder[felder.indexOf(e.target) + 1];
  if (e.target.enterKeyHint === 'next' && n) { e.preventDefault(); n.focus(); }
  else if (e.target.enterKeyHint === 'done') e.target.blur();
});
// Im App-Umschalter nichts zeigen und nach einer Minute im Hintergrund sperren.
document.addEventListener('visibilitychange', () => {
  document.body.classList.toggle('verdeckt', document.hidden);
  if (document.hidden) { verborgen = Date.now(); if (S && tresor.daten.iv !== merker().iv) sichern(); return; }
  if (S && Date.now() - verborgen > 60000) { abschliessen(); gesichtSofort(); }
  else if (S) sichPlanen(300);
});
zeichne(); gesichtSofort();
if ('serviceWorker' in navigator) {
  const hatteStand = !!navigator.serviceWorker.controller;
  // Neue Version erst laden, wenn gesperrt ist, damit keine Eingabe verloren geht.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hatteStand) return;
    neueVersion = true;
    if (!S) location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(() => {});
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
