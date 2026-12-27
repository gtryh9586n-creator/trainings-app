'use strict';
// Eigener Trainingsplan: Übungen mit Gerät, Gewicht, Sätzen und optionalem Foto.
const ARTEN = {
  geraet: ['Gerät', '<path d="M5 3v18M19 3v18M5 7h14M9 7v6h6V7M7 21h10"/>'],
  kurz: ['Kurzhantel', '<path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/>'],
  lang: ['Langhantel', '<path d="M2 10v4M5 6v12M8 8v8M16 8v8M19 6v12M22 10v4M8 12h8"/>'],
  kabel: ['Kabelzug', '<circle cx="12" cy="5" r="2"/><path d="M12 7v9M8 16h8v4H8zM4 3h16"/>'],
  koerper: ['Körper', '<circle cx="12" cy="4" r="2"/><path d="M4 8l8 2 8-2M12 10v5l-4 6M12 15l4 6"/>'],
  cardio: ['Cardio', '<path d="M3 12h4l3-7 4 14 3-7h4"/>']
};
const VORSCHLAEGE = { Heimtrainer: 'cardio', Beinpresse: 'geraet', Brustpresse: 'geraet', Latzug: 'kabel', 'Rudern sitzend': 'kabel', Schulterdrücken: 'kurz', 'Bizeps-Curls': 'kurz', Kniebeuge: 'lang', Kreuzheben: 'lang', Plank: 'koerper', Ausfallschritte: 'koerper', Crosstrainer: 'cardio', Laufband: 'cardio' };
const symbol = art => `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ARTEN[art][1]}</svg>`;
const BILD = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
let gruppe = 'A', bearbeite = null;
// Studioübung, Ersatz an der Kraftstation, Art, Einstellung. Gleicher Name heißt: gleiche Übung.
const STATION = [
  ['Butterfly Reverse', 'Reverse Fly am Kabel', 'kabel', 'Kabel unten, Einzelgriff, vorgebeugt, je Seite'],
  ['Brustpresse', 'Brustpresse', 'geraet', 'Pressarme, 5-kg-Schritte'],
  ['Beinpresse', 'Beinpresse', 'geraet', 'Beinpresse einstecken, höchstens 70 kg'],
  ['Adduktorenmaschine', 'Adduktoren am Kabel', 'kabel', 'Kabel unten, Knöchelriemen, Bein nach innen, je Seite'],
  ['Abduktorenmaschine', 'Abduktoren am Kabel', 'kabel', 'Kabel unten, Knöchelriemen, Bein nach außen, je Seite'],
  ['Butterfly', 'Butterfly', 'geraet', 'Butterfly-Arme'],
  ['Schulterpresse', 'Schulterdrücken am Kabel', 'kabel', 'Kabel unten, kurze Stange, nach oben drücken'],
  ['Beinstrecker', 'Beinstrecker', 'geraet', 'Fußrollen am Sitz'],
  ['Latzug breit', 'Latzug breit', 'kabel', 'Kabel oben, Latzugstange'],
  ['Rückenstrecker', 'Rumänisches Kreuzheben am Kabel', 'kabel', 'Kabel unten, kurze Stange, Rücken gerade'],
  ['Trizepsmaschine', 'Trizepsdrücken am Kabel', 'kabel', 'Kabel oben, Trizepsgriff, Ellenbogen am Körper'],
  ['Preacher Curl Maschine', 'Preacher Curls am Armpolster', 'kabel', 'Beinpresse gegen Armpolster tauschen, Kabel unten']
];
// Hinweise der ersten Fassung (2026-12-27); unveränderte werden beim Laden durch die für die HGX150 ersetzt.
const STATION_ALT = ['Kabel unten, vorgebeugt, Arm seitlich heben, je Seite', 'Wie im Studio', 'Wie im Studio', 'Kabel unten, Fußschlaufe, Bein nach innen, je Seite', 'Kabel unten, Fußschlaufe, Bein nach außen, je Seite', 'Wie im Studio', 'Kabel unten, Stange von den Schultern hochdrücken', 'Wie im Studio', 'Wie im Studio', 'Kabel unten, Rücken gerade, Hüfte nach hinten', 'Kabel oben, Ellenbogen am Körper', 'Kabel unten, Stange, Ellenbogen am Körper'];
function stationNeu(u) {
  if (!vonStation(u)) return;
  const i = STATION.findIndex((x, n) => (x[1] === u.name || (n === 11 && u.name === 'Bizeps-Curls am Kabel')) && STATION_ALT[n] === u.geraet);
  if (i >= 0) [, u.name, , u.geraet] = STATION[i];
}
const vonStation = u => u.id.startsWith('ks');

function sauberUebungen(r, s) {
  const zahl = (v, max) => typeof v === 'number' && v >= 0 && v <= max ? v : 0;
  const text = v => typeof v === 'string' ? v.slice(0, 60) : '';
  s.uebungen = (Array.isArray(r.uebungen) ? r.uebungen : []).filter(u => u && /^[a-z0-9]+$/.test(u.id) && text(u.name)).map(u => ({
    id: u.id, name: text(u.name), art: ARTEN[u.art] ? u.art : 'geraet', geraet: text(u.geraet), gruppe: u.gruppe === 'B' ? 'B' : 'A',
    kg: zahl(u.kg, 1000), saetze: Math.round(zahl(u.saetze, 10)), wdh: text(u.wdh), bild: BILD.test(u.bild) ? u.bild : '',
    verlauf: (Array.isArray(u.verlauf) ? u.verlauf : []).filter(v => v && DATUM.test(v.tag)).map(v => ({ tag: v.tag, kg: zahl(v.kg, 1000) })).slice(-60)
  }));
  s.uebungen.forEach(stationNeu);
  for (const [tag, o] of Object.entries(r.satz || {})) if (DATUM.test(tag) && o && typeof o === 'object')
    s.satz[tag] = Object.fromEntries(Object.entries(o).filter(([k, n]) => /^[a-z0-9]+$/.test(k) && Number.isInteger(n)));
}

const komma = n => String(n).replace('.', ',');
function ansichtUebungen() {
  const hatB = S.uebungen.some(u => u.gruppe === 'B');
  if (!hatB) gruppe = 'A';
  const liste = S.uebungen.filter(u => u.gruppe === gruppe);
  const erledigt = S.satz[heute()] || {};
  const offen = liste.filter(u => !erledigt[u.id]).length;
  let out = hatB ? `<div class="r">${['A', 'B'].map(g => knopf('gruppe', 'Training ' + g, 'f ' + (g === gruppe ? 'hell' : 'leer'), g)).join('')}</div>` : '';
  if (!liste.length) out += '<div class="k"><div class="s">Noch keine Übung. Leg unten die erste an.</div></div>';
  if (liste.length) out += kopfzahl(offen ? `Noch ${offen} ${offen === 1 ? 'Übung' : 'Übungen'}` : 'Alles geschafft', `${liste.length - offen} von ${liste.length} erledigt`, liste.length - offen, liste.length);
  for (const u of liste) {
    const fertig = !!erledigt[u.id];
    const frueher = u.verlauf.filter(v => v.kg !== u.kg).pop();
    out += `<div class="k uebung ${fertig ? 'fertig' : ''}"><div class="kopf">${u.bild ? `<img src="${u.bild}" alt="">` : `<span class="bildchen">${symbol(u.art)}</span>`}
<button class="name" data-a="uBearbeiten" data-arg="${u.id}" aria-label="${esc(u.name)} bearbeiten"><b>${esc(u.name)}</b><span class="s">${[`${u.saetze} × ${esc(u.wdh)}`, esc(u.geraet)].filter(Boolean).join(' · ')}</span></button>
<button class="haken ${fertig ? '' : 'leer'}" data-a="fertig" data-arg="${u.id}" aria-pressed="${fertig}" aria-label="${esc(u.name)} erledigt"><span>✓</span></button></div>
${u.art === 'cardio' ? '' : `<div class="stufe">${knopf('minus', '−', 'leer', u.id)}<div><b>${komma(u.kg)} kg</b>${frueher ? `<div class="s">vorher ${komma(frueher.kg)} kg</div>` : ''}</div>${knopf('plusKg', '+', 'leer', u.id)}</div>`}</div>`;
  }
  if (liste.length) out += hatB
    ? (gruppe === 'B' ? knopf('loescheB', 'Training B löschen', 'leer') : '')
    : knopf('kopiere', 'Als zweites Training kopieren', 'leer');
  if (!S.uebungen.some(vonStation)) out += knopf('station', 'Plan für die Kraftstation anlegen', '');
  else if (gruppe === 'B' && liste.some(vonStation)) out += knopf('nurStation', 'Nur noch dieses Training behalten', 'leer');
  const unter = 'Deine Übungen';
  return ['Trainingsplan', unter, out + formular()];
}

function formular() {
  const u = S.uebungen.find(x => x.id === bearbeite);
  const v = u || { name: '', art: 'geraet', geraet: '', kg: '', saetze: 3, wdh: '10' };
  return `<details class="k" id="uForm" ${u ? 'open' : ''}><summary>${u ? 'Übung bearbeiten' : 'Übung hinzufügen'}</summary>
<label>Name<input id="eName" list="vorschlaege" enterkeyhint="next" value="${esc(v.name)}"></label>
<datalist id="vorschlaege">${Object.keys(VORSCHLAEGE).map(n => `<option value="${n}">`).join('')}</datalist>
<fieldset><legend>Art</legend><div class="arten">${Object.entries(ARTEN).map(([k, [n]]) => `<label class="tag"><input type="radio" name="eArt" value="${k}" ${v.art === k ? 'checked' : ''}><span>${symbol(k)}${n}</span></label>`).join('')}</div></fieldset>
<label>Gerätenummer oder Einstellung<input id="eGeraet" enterkeyhint="next" value="${esc(v.geraet)}"></label>
<div class="r"><label class="f">Gewicht (kg)<input id="eKg" inputmode="decimal" enterkeyhint="next" value="${v.kg === '' ? '' : komma(v.kg)}"></label><label class="f">Sätze<input id="eSaetze" inputmode="numeric" enterkeyhint="next" value="${v.saetze}"></label><label class="f">Wdh.<input id="eWdh" enterkeyhint="done" value="${esc(v.wdh)}"></label></div>
<label>Foto vom Gerät (optional)<input type="file" id="eBild" accept="image/*"></label>
${knopf('uSpeichern', 'Übung speichern')}${u ? knopf('uLoeschen', 'Übung löschen', 'leer', u.id) : ''}</details>`;
}

// Fotos klein rechnen, damit sie verschlüsselt in den Gerätespeicher passen.
async function verkleinern(datei) {
  const url = URL.createObjectURL(datei);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const f = Math.min(1, 320 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { throw new Error('Dieses Foto lässt sich nicht laden.'); }
  finally { URL.revokeObjectURL(url); }
}

function gewichtStufe(id, schritt) {
  const u = S.uebungen.find(x => x.id === id), h = heute();
  if (!u.verlauf.some(v => v.tag === h)) u.verlauf.push({ tag: h, kg: u.kg });
  // Die HGX150 hat 14 Platten zu 5 kg.
  if (vonStation(u)) u.kg = Math.min(70, Math.max(5, (schritt > 0 ? Math.floor(u.kg / 5) + 1 : Math.ceil(u.kg / 5) - 1) * 5));
  else u.kg = Math.max(0, Math.round((u.kg + schritt) * 100) / 100);
}
const UEBUNG_AKTION = {
  gruppe: g => { gruppe = g; bearbeite = null; },
  minus: id => gewichtStufe(id, -2.5),
  plusKg: id => gewichtStufe(id, 2.5),
  // Der Haken gilt nur für heute; beim nächsten Training ist alles wieder offen.
  fertig: id => {
    const tag = S.satz[heute()] || (S.satz[heute()] = {});
    if (tag[id]) delete tag[id]; else tag[id] = 1;
  },
  kopiere: () => {
    const kopien = S.uebungen.filter(u => u.gruppe === 'A').map((u, i) => ({ ...u, id: Date.now().toString(36) + i, gruppe: 'B', verlauf: u.verlauf.map(v => ({ ...v })) }));
    S.uebungen.push(...kopien); gruppe = 'B'; melde('Kopiert. Änderungen hier lassen Training A unverändert.');
  },
  loescheB: () => {
    if (!confirm('Training B mit allen Übungen löschen?')) return;
    S.uebungen = S.uebungen.filter(u => u.gruppe !== 'B'); gruppe = 'A'; bearbeite = null;
  },
  // Gleiche Übungen starten mit dem halben Studiogewicht, Ersatzübungen mit 5 kg: Gewichte sind nicht vergleichbar.
  station: () => {
    if (S.uebungen.some(u => u.gruppe === 'B') && !confirm('Dein bisheriges Training B durch den Plan für die Kraftstation ersetzen?')) return;
    const alt = S.uebungen.filter(u => u.gruppe === 'A'), zeit = Date.now().toString(36);
    const neu = STATION.map(([studio, name, art, geraet], i) => {
      const u = alt.find(x => x.name.trim().toLowerCase() === studio.toLowerCase());
      const kg = u && studio === name ? Math.min(70, Math.max(5, Math.floor(u.kg / 10) * 5)) : 5;
      return { id: 'ks' + zeit + i, name, art, geraet, gruppe: 'B', kg, saetze: 3, wdh: '10', bild: '', verlauf: [] };
    });
    S.uebungen = [...S.uebungen.filter(u => u.gruppe !== 'B'), ...neu]; gruppe = 'B'; bearbeite = null;
    melde('Kraftstation ist jetzt Training B.');
  },
  nurStation: () => {
    if (!confirm('Training A mit allen Übungen löschen und nur die Kraftstation behalten?')) return;
    S.uebungen = S.uebungen.filter(u => u.gruppe === 'B').map(u => ({ ...u, gruppe: 'A' })); gruppe = 'A'; bearbeite = null;
  },
  uBearbeiten: id => { bearbeite = id; weiter = '#eName'; },
  uSpeichern: async () => {
    const w = id => $(id).value.trim(), name = w('eName');
    if (!name) return melde('Bitte einen Namen eingeben.');
    const kg = Number(w('eKg').replace(',', '.') || 0), saetze = parseInt(w('eSaetze'), 10);
    if (!(kg >= 0 && kg <= 1000) || !(saetze >= 1 && saetze <= 10)) return melde('Bitte Gewicht und 1 bis 10 Sätze eingeben.');
    const art = document.querySelector('input[name=eArt]:checked').value;
    const datei = $('eBild').files[0], bild = datei ? await verkleinern(datei) : null;
    let u = S.uebungen.find(x => x.id === bearbeite);
    if (!u) { u = { id: Date.now().toString(36), gruppe, bild: '', verlauf: [] }; S.uebungen.push(u); }
    Object.assign(u, { name, art, kg, saetze, geraet: w('eGeraet'), wdh: w('eWdh') });
    if (bild) u.bild = bild;
    bearbeite = null; melde('Übung gespeichert.');
  },
  uLoeschen: id => {
    if (!confirm('Diese Übung löschen?')) return;
    S.uebungen = S.uebungen.filter(x => x.id !== id); bearbeite = null;
  }
};
// Bekannte Namen wählen die passende Art vor.
document.addEventListener('input', e => {
  if (e.target.id !== 'eName') return;
  const art = VORSCHLAEGE[e.target.value];
  if (art) document.querySelector(`input[name=eArt][value=${art}]`).checked = true;
});
