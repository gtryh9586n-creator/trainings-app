'use strict';
// Verschlüsselung der Daten auf dem Gerät. Ein zufälliger Datenschlüssel verschlüsselt alles;
// er selbst liegt nur verschlüsselt vor: mit dem Passwort und, wenn möglich, mit Face ID (faceid.js).
const TRESOR = 'waechter-training-tresor';
const RUNDEN = 600000;
const zufall = n => crypto.getRandomValues(new Uint8Array(n));
const b64 = a => { let s = ''; new Uint8Array(a).forEach(x => s += String.fromCharCode(x)); return btoa(s); };
const ab64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const alsSchluessel = roh => crypto.subtle.importKey('raw', roh, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function zu(k, bytes) { const iv = zufall(12); return { iv: b64(iv), d: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, bytes)) }; }
const auf = async (k, p) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ab64(p.iv) }, k, ab64(p.d)));
async function ausPasswort(pw, salt) {
  const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: RUNDEN }, basis, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// Zuletzt gespeicherter Inhalt, damit Antippen ohne Änderung nichts neu schreibt.
let zuletzt = null;
const gespeichertIst = d => { zuletzt = JSON.stringify(d); };
const unveraendert = d => JSON.stringify(d) === zuletzt;
let tresor = null, roh = null, schluessel = null, schlange = Promise.resolve();
function tresorLesen() {
  try {
    const t = JSON.parse(localStorage.getItem(TRESOR));
    tresor = istTresor(t) ? t : null;
  } catch { tresor = null; }
  return tresor;
}
const istTresor = t => !!(t && t.v === 1 && t.salt && t.pw && t.daten);
const tresorSchreiben = () => localStorage.setItem(TRESOR, JSON.stringify(tresor));

async function neuerTresor(pw, daten) {
  const salt = zufall(16);
  roh = zufall(32); schluessel = await alsSchluessel(roh);
  tresor = { v: 1, salt: b64(salt), pw: await zu(await ausPasswort(pw, salt), roh), daten: await zu(schluessel, new TextEncoder().encode(JSON.stringify(daten))) };
  tresorSchreiben();
}
async function oeffnen(k, paket) {
  roh = await auf(k, paket); schluessel = await alsSchluessel(roh);
  return JSON.parse(new TextDecoder().decode(await auf(schluessel, tresor.daten)));
}
const mitPasswort = async pw => oeffnen(await ausPasswort(pw, ab64(tresor.salt)), tresor.pw);
// Schreibvorgänge nacheinander, damit ein älterer Stand nie einen neueren überschreibt.
function verschluesselt(daten) {
  const text = JSON.stringify(daten), k = schluessel;
  schlange = schlange.catch(() => {}).then(async () => {
    if (!k || k !== schluessel || text === zuletzt) return;
    const daten = await zu(k, new TextEncoder().encode(text));
    if (k !== schluessel) return;
    tresor.daten = daten; tresorSchreiben(); zuletzt = text;
  });
  return schlange;
}
const sperren = () => { roh = null; schluessel = null; zuletzt = null; };

/* ---------- Face ID (faceid.js) ---------- */
const mitGesicht = () => !!tresor && GESICHT.moeglich() && GESICHT.gilt(tresor.bio);
async function faceIdEinrichten() {
  const t = tresor, bio = await GESICHT.einrichten('Wächter Training', roh);
  if (t !== tresor) throw new Error('Bitte noch einmal versuchen.');
  tresor.bio = bio; tresorSchreiben();
}
async function mitFaceId() {
  roh = await GESICHT.oeffnen(tresor.bio); schluessel = await alsSchluessel(roh);
  return JSON.parse(new TextDecoder().decode(await auf(schluessel, tresor.daten)));
}
