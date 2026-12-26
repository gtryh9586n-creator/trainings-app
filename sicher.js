'use strict';
// Verschlüsselung der Daten auf dem Gerät. Ein zufälliger Datenschlüssel verschlüsselt alles;
// er selbst liegt nur verschlüsselt vor: mit dem Passwort und, wenn möglich, mit Face ID (WebAuthn PRF).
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
async function ausPrf(bytes) {
  const basis = await crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode('waechter-training') }, basis, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

let tresor = null, roh = null, schluessel = null, schlange = Promise.resolve(), angefangen = null;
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
    if (!k || k !== schluessel) return;
    tresor.daten = await zu(k, new TextEncoder().encode(text)); tresorSchreiben();
  });
  return schlange;
}
const sperren = () => { roh = null; schluessel = null; };

/* ---------- Face ID ---------- */
const faceIdMoeglich = () => !!(window.PublicKeyCredential && navigator.credentials);
async function prf(id, salt) {
  const c = await navigator.credentials.get({ publicKey: {
    challenge: zufall(32), userVerification: 'required', timeout: 60000,
    allowCredentials: [{ type: 'public-key', id }], extensions: { prf: { eval: { first: salt } } } } });
  const r = c.getClientExtensionResults().prf;
  if (!r || !r.results) throw new Error('Dieses Gerät unterstützt die Face-ID-Entschlüsselung nicht. Das Passwort funktioniert weiter.');
  return r.results.first;
}
async function faceIdEinrichten() {
  if (!angefangen) {
    const salt = zufall(32);
    const c = await navigator.credentials.create({ publicKey: {
      challenge: zufall(32), rp: { name: 'Wächter Training' },
      user: { id: zufall(16), name: 'training', displayName: 'Wächter Training' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      extensions: { prf: { eval: { first: salt } } }, timeout: 60000 } });
    const r = c.getClientExtensionResults().prf;
    angefangen = { id: new Uint8Array(c.rawId), salt, wert: r && r.results ? r.results.first : null };
  }
  const { id, salt } = angefangen;
  let wert = angefangen.wert;
  // Ohne Ergebnis beim nächsten Versuch neu beginnen, etwa nach Wechsel des Passwort-Managers.
  if (!wert) try { wert = await prf(id, salt); }
  catch (e) { if (e.name !== 'NotAllowedError') angefangen = null; throw e; }
  tresor.bio = { id: b64(id), salt: b64(salt), ...await zu(await ausPrf(wert), roh) };
  angefangen = null; tresorSchreiben();
}
async function mitFaceId() {
  const b = tresor.bio;
  return oeffnen(await ausPrf(await prf(ab64(b.id), ab64(b.salt))), b);
}
