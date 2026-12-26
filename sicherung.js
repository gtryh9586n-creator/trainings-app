'use strict';
// Automatische Sicherung in das private Repository trainings-app-daten.
// Hochgeladen wird nur der verschlüsselte Tresor (sicher.js), ohne Face ID, weil die nur auf diesem Gerät gilt.
const SICH_REPO = 'https://api.github.com/repos/gtryh9586n-creator/trainings-app-daten';
const SICH_DATEI = 'daten.json', SICH_MERKER = 'waechter-training-sicherung';
let sichLaeuft = false, sichNochmal = false, sichUhr, sichStand = '', sichKonflikt = null, wartKey = '';

// Letzter gemeinsamer Stand: sha der Datei auf GitHub und iv der Daten, die darin liegen.
const merker = () => { try { return JSON.parse(localStorage.getItem(SICH_MERKER)) || {}; } catch { return {}; } };
const merken = (sha, iv) => localStorage.setItem(SICH_MERKER, JSON.stringify({ sha, iv, zeit: Date.now() }));
const sichKey = () => S ? S.sichKey || S.rezKey : '';

async function sichHole(key, pfad, mehr = {}) {
  const a = await fetch(SICH_REPO + pfad, { cache: 'no-store', ...mehr, headers: { Authorization: `Bearer ${key}`, Accept: mehr.roh ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' } });
  if (!a.ok) throw Object.assign(new Error('GitHub ' + a.status), { status: a.status });
  return a.json();
}
async function sichSha(key) {
  const d = (await sichHole(key, '/contents/')).find(x => x.name === SICH_DATEI);
  return d ? d.sha : null;
}
async function sichLade(key, sha) {
  const t = await sichHole(key, '/git/blobs/' + sha, { roh: true });
  if (!istTresor(t)) throw new Error('Die Sicherung auf GitHub ist nicht lesbar.');
  return t;
}
const sichFehler = e => e.status === 401 ? 'Der GitHub-Schlüssel ist ungültig oder abgelaufen.'
  : e.status === 404 ? 'Bei diesem Schlüssel ist trainings-app-daten nicht ausgewählt (GitHub: Repository access).'
  : e.status === 403 ? 'Diesem Schlüssel fehlt das Schreibrecht (GitHub: Permissions, Contents auf „Read and write“).'
  : e.status ? `GitHub meldet Fehler ${e.status}. Neuer Versuch bei der nächsten Änderung.`
  : e instanceof TypeError ? 'Keine Verbindung. Die Sicherung wird später nachgeholt.' : e.message;

function sichZeige(text) { sichStand = text; const el = $('sichStand'); if (el) el.textContent = sichText(); }
function sichText() {
  if (sichStand) return sichStand;
  const m = merker();
  return m.sha ? `Zuletzt gesichert: ${new Date(m.zeit).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} Uhr.` : 'Noch keine Sicherung.';
}

function sichPlanen(ms = 8000) { clearTimeout(sichUhr); if (sichKey()) sichUhr = setTimeout(sichern, ms); }
// Gleicht ab: Eigene Änderungen gehen hoch, ein neuerer Stand von einem anderen Gerät kommt herunter.
// Haben sich beide geändert, wird nichts überschrieben, sondern gefragt.
async function sichern() {
  clearTimeout(sichUhr);
  const key = sichKey();
  if (!key || sichKonflikt) return;
  if (sichLaeuft) { sichNochmal = true; return; }
  sichLaeuft = true; sichNochmal = false;
  try {
    await schlange.catch(() => {});
    const sha = await sichSha(key), m = merker();
    if (!S) return;
    if (sha && sha !== m.sha) {
      const fern = await sichLade(key, sha);
      if (!S) return;
      if (fern.daten.iv === tresor.daten.iv) merken(sha, fern.daten.iv);
      else if (m.sha && tresor.daten.iv === m.iv && fern.pw.d === tresor.pw.d) await sichUebernehmen(fern, sha);
      else { sichKonflikt = { fern, sha }; sichZeige('Auf GitHub liegt ein anderer Stand. Bitte auf der Seite „Woche“ auswählen.'); if (seite === 'woche') zeichne(); return; }
    } else if (!sha || tresor.daten.iv !== m.iv) await sichHoch(key, sha);
    sichZeige('');
  } catch (e) {
    // Gleichzeitig von woanders geschrieben: gleich noch einmal abgleichen.
    if ([409, 422].includes(e.status)) { sichZeige('Sicherung wird wiederholt.'); sichPlanen(); } else { sichZeige(sichFehler(e)); if (S && e.status === 401) SCHLUESSEL.abgelaufen(neuerSchluessel()); }
  } finally {
    sichLaeuft = false;
    if (sichNochmal && S) sichPlanen(1000);
  }
}
// Ein neuer Schlüssel ersetzt den alten überall, wo er gilt: für die Sicherung und für die Rezept-App.
const neuerSchluessel = () => ({ repo: 'trainings-app-daten', tun: async neu => {
  const [a, b] = await Promise.allSettled([sichSha(neu), S && S.rezKey ? githubPlan(neu) : null]);
  if (!S) throw { text: 'Bitte erst entsperren.' };
  const sich = a.status === 'fulfilled', rez = !!S.rezKey && b.status === 'fulfilled';
  if (!sich && !rez) throw a.reason;
  if (sich) { S.sichKey = neu; sichStand = ''; }
  if (rez) { S.rezKey = neu; rezStand = ''; }
  await speichern(); sichern(); sendeRadtage(); zeichne();
  if (!sich) return 'Gespeichert für die Rezept-App. Für die Sicherung fehlt dem Schlüssel noch trainings-app-daten.';
  if (S && S.rezKey && !rez) return 'Gespeichert für die Sicherung. Für die Rezept-App fehlt dem Schlüssel noch rezepte-daten.';
} });
async function sichHoch(key, sha) {
  if (!sha && !(await sichHole(key, '')).private) throw new Error('trainings-app-daten ist öffentlich. Stelle es auf GitHub erst auf „Private“.');
  if (!S) return;
  const { bio, ...ohne } = tresor, iv = tresor.daten.iv;
  const j = await sichHole(key, '/contents/' + SICH_DATEI, { method: 'PUT', body: JSON.stringify({ message: 'Sicherung', content: b64(new TextEncoder().encode(JSON.stringify(ohne))), ...(sha ? { sha } : {}) }) });
  merken(j.content.sha, iv);
}
async function sichUebernehmen(fern, sha) {
  const vorher = tresor.daten.iv;
  const daten = JSON.parse(new TextDecoder().decode(await auf(schluessel, fern.daten)));
  // Wurde inzwischen etwas eingetragen, entscheidet der nächste Abgleich.
  if (!S || tresor.daten.iv !== vorher || !unveraendert(S)) { sichNochmal = true; return; }
  tresor.daten = fern.daten; tresorSchreiben(); merken(sha, fern.daten.iv);
  S = sauber(daten); gespeichertIst(S); zeichne(); melde('Neuerer Stand von GitHub geladen.');
}
function sichErsetzen(fern, sha) {
  localStorage.setItem(TRESOR, JSON.stringify(fern)); merken(sha, fern.daten.iv);
  sichKonflikt = null; sichStand = '';
}

const schluesselFeld = '<label>GitHub-Schlüssel<input id="sichKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>';
const sichNeuKarte = () => `<details class="k"><summary>Neues Handy? Daten zurückholen</summary><div class="s">Füge deinen GitHub-Schlüssel ein. Danach öffnest du die App mit deinem bisherigen Passwort.</div>${schluesselFeld}${knopf('sichHolen', 'Daten von GitHub holen', '')}</details>`;
const sichKarte = () => `<details class="k"${sichKey() && merker().sha && !sichStand ? '' : ' open'}><summary>Sicherung auf GitHub</summary><div class="s" id="sichStand" role="status">${esc(sichKey() ? sichText() : 'Noch nicht verbunden.')}</div>${sichKey()
  ? `<div class="s">${S.sichKey && S.sichKey !== S.rezKey ? 'Benutzt wird ein eigener Schlüssel für die Sicherung.' : 'Benutzt wird der Schlüssel aus der Verbindung zur Rezept-App.'}</div>${knopf('sichJetzt', 'Jetzt sichern', 'leer')}${knopf('keyTauschen', 'GitHub-Schlüssel tauschen', 'leer')}`
  : `<div class="s">Damit bleiben deine Einträge erhalten, wenn du das Handy wechselst oder verlierst. Hochgeladen wird nur verschlüsselt.</div>${schluesselFeld}${knopf('sichVerbinden', 'Verbinden')}`}</details>`;
const sichFrage = () => !sichKonflikt ? '' : `<div class="k warn"><h2>Zwei verschiedene Stände</h2><div class="s">Auf GitHub liegt ein anderer Stand als auf diesem Gerät. Welcher soll gelten?</div>${knopf('sichFern', 'Stand von GitHub nehmen', '')}${knopf('sichHier', 'Stand von diesem Gerät nehmen', 'leer')}</div>`;

const SICH_AKTION = {
  sichJetzt: async () => { sichZeige('Wird gesichert …'); await sichern(); if (!sichStand) melde('Gesichert.'); },
  keyTauschen: () => SCHLUESSEL.tauschen(neuerSchluessel()),
  sichVerbinden: async () => {
    const key = $('sichKey').value.trim();
    if (!key) return melde('Bitte den Schlüssel einfügen.');
    try { await sichSha(key); } catch (e) { return melde(sichFehler(e)); }
    if (!S) return;
    S.sichKey = key; sichStand = ''; melde('Mit GitHub verbunden.'); await speichern(); await sichern();
  },
  sichHolen: async () => {
    const key = $('sichKey').value.trim();
    if (!key) return melde('Bitte den Schlüssel einfügen.');
    let fern, sha;
    try { sha = await sichSha(key); if (sha) fern = await sichLade(key, sha); } catch (e) { return melde(sichFehler(e)); }
    if (!sha) return melde('Auf GitHub liegt noch keine Sicherung.');
    if (tresorLesen()) return;
    sichErsetzen(fern, sha); wartKey = key;
    melde('Daten geladen. Bitte mit deinem bisherigen Passwort entsperren.');
  },
  sichFern: () => {
    if (!sichKonflikt || !confirm('Die Einträge auf diesem Gerät durch den Stand von GitHub ersetzen?')) return;
    wartKey = sichKey();
    sichErsetzen(sichKonflikt.fern, sichKonflikt.sha);
    abschliessen(); melde('Stand von GitHub geladen. Bitte mit dem Passwort dazu entsperren.');
  },
  sichHier: async () => {
    if (!sichKonflikt || !confirm('Den Stand auf GitHub durch die Einträge von diesem Gerät ersetzen?')) return;
    merken(sichKonflikt.sha, ''); sichKonflikt = null; sichStand = ''; await sichern();
  }
};
