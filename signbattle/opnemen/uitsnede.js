'use strict';
// 🔍 Zoomen en bijsnijden (eigenaar 2026-12-27: "in de webapp ook kunnen zoomen/croppen").
//  * Vooraf: inzoomen en verschuiven op het camerabeeld. Onthouden per camera, dus één keer goed zetten is genoeg.
//  * Achteraf: één opname (of alle opnames van de ronde) bijsnijden. Het origineel blijft bewaard tot het versturen.
// Een uitsnede is { z, x, y }: z = hoeveel groter, x en y = het midden (0..1) in het 16:9-beeld. Altijd 16:9.

const HEEL = { z: 1, x: 0.5, y: 0.5 }, ZOOM_MAX = 3;
const isHeel = (s) => s.z < 1.01;
/** Binnen het beeld houden. */
function net({ z, x, y }) {
  z = Math.max(1, Math.min(ZOOM_MAX, z)); const h = 0.5 / z;
  return { z, x: Math.max(h, Math.min(1 - h, x)), y: Math.max(h, Math.min(1 - h, y)) };
}
/** Welk stuk [x, y, breed, hoog] van een beeld van vw × vh je tekent. */
function stuk(s, vw, vh) {
  let sw = vw, sh = vw * 9 / 16;
  if (sh > vh) { sh = vh; sw = vh * 16 / 9; }
  const w = sw / s.z, h = sh / s.z;
  return [(vw - sw) / 2 + s.x * sw - w / 2, (vh - sh) / 2 + s.y * sh - h / 2, w, h];
}

/** Scrollen (of knijpen op het touchpad) = zoomen, slepen = verschuiven, dubbelklik = heel beeld, plus een balkje met − en +. */
function zoomBaar(paneel, vlak, { lees, zet, mag = () => true, spiegel = () => false }) {
  const bar = document.createElement('div'); bar.className = 'zoombar';
  bar.innerHTML = '<button type="button" data-zm="-1" title="Uitzoomen (−)">−</button><button type="button" data-zm="0" title="Heel beeld (dubbelklik)"></button><button type="button" data-zm="1" title="Inzoomen (+)">+</button>';
  paneel.append(bar);
  const teken = () => { const s = lees(); bar.children[1].textContent = '🔍 ' + Math.round(s.z * 100) + '%'; vlak.classList.toggle('schuif', !isHeel(s)); };
  const doe = (s) => { if (!mag()) return; s = net(s); zet(isHeel(s) ? HEEL : s); teken(); };
  const plek = (e) => { const r = vlak.getBoundingClientRect(), x = (e.clientX - r.left) / r.width; return [spiegel() ? 1 - x : x, (e.clientY - r.top) / r.height]; };
  /** Zoomen rond een punt (px, py in 0..1 van wat je ziet): dat punt blijft staan. */
  const zoom = (keer, px = 0.5, py = 0.5) => {
    const s = lees(), z = Math.max(1, Math.min(ZOOM_MAX, s.z * keer));
    doe({ z, x: s.x + (px - 0.5) * (1 / s.z - 1 / z), y: s.y + (py - 0.5) * (1 / s.z - 1 / z) });
  };
  bar.onclick = (e) => { const b = e.target.closest('[data-zm]'); if (!b) return; e.stopPropagation(); b.blur(); +b.dataset.zm ? zoom(+b.dataset.zm > 0 ? 1.1 : 1 / 1.1) : doe(HEEL); };
  vlak.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.0016)), ...plek(e)); }, { passive: false });
  let sleep = null;
  vlak.addEventListener('pointerdown', (e) => { if (e.button || !mag() || isHeel(lees())) return; sleep = plek(e); vlak.setPointerCapture(e.pointerId); });
  vlak.addEventListener('pointermove', (e) => {
    if (!sleep) return;
    const p = plek(e), s = lees(); doe({ z: s.z, x: s.x - (p[0] - sleep[0]) / s.z, y: s.y - (p[1] - sleep[1]) / s.z }); sleep = p;
  });
  for (const n of ['pointerup', 'pointercancel']) vlak.addEventListener(n, () => { sleep = null; });
  vlak.addEventListener('dblclick', () => doe(HEEL));
  teken();
  return { teken, zoom };
}

// ---------------------------------------------------------------- vooraf: de camera
const camSnede = () => (inst.snede && inst.snede[inst.camera]) || HEEL;
const camMag = () => S.staat !== 'opname' && staat !== 'opname';        // tijdens het opnemen verspringt het beeld niet
const camZoom = [['srCam', 'srDoek'], ['camPaneel', 'camDoek']].map(([p, v]) => zoomBaar($(p), $(v), {
  lees: camSnede, mag: camMag, spiegel: () => inst.spiegel,
  zet: (s) => { const n = { ...inst.snede, [inst.camera]: s }; if (s === HEEL) delete n[inst.camera]; zetInst('snede', n); },
}));
const tekenZoom = () => camZoom.forEach((z) => z.teken());

// ---------------------------------------------------------------- achteraf: een opname
/** Speelt de opname één keer af en neemt de uitsnede opnieuw op. Geeft [klein, hd of null]. */
async function snijd(blob, hd, s) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = URL.createObjectURL(hd || blob);
  const doeken = [[640, 360, 700000], ...(hd ? [[1280, 720, 5000000]] : [])].map(([b, h, bits]) => { const d = document.createElement('canvas'); d.width = b; d.height = h; return [d, bits]; });
  let lus = 0, recs = [];
  const wacht = (goed, ms) => new Promise((ok, mis) => { v['on' + goed] = ok; v.onerror = () => mis(new Error('de opname speelt niet af')); setTimeout(() => mis(new Error('het duurde te lang')), ms); });
  try {
    await wacht('loadeddata', 10000);
    const teken = () => { for (const [d] of doeken) { const c = d.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(v, ...stuk(s, v.videoWidth, v.videoHeight), 0, 0, d.width, d.height); } };
    const door = () => { teken(); lus = requestAnimationFrame(door); };
    recs = doeken.map(([d, bits]) => recorderVan(d, bits));
    recs.forEach((r) => r.start(250)); door();
    const af = wacht('ended', 30000); await v.play(); await af; teken();
    if (document.hidden) throw new Error('laat deze pagina open staan tijdens het bijsnijden');
    const uit = Promise.all(recs.map((r) => r.klaar)); recs.forEach((r) => r.stop());
    const [klein, groot] = await uit;
    return [klein, groot || null];
  } finally {
    cancelAnimationFrame(lus); recs.forEach((r) => { if (r.state !== 'inactive') r.stop(); }); v.pause(); URL.revokeObjectURL(v.src); v.removeAttribute('src');
  }
}
/** Een clip bijsnijden, altijd vanaf het origineel; heel beeld = het origineel terug. */
async function snijdClip(c, s) {
  const bron = c.bron || c.blob, hdBron = c.bron ? c.hdBron : c.hd;
  if (isHeel(s)) { c.blob = bron; c.hd = hdBron; delete c.bron; delete c.hdBron; delete c.snede; return; }
  const [blob, hd] = await snijd(bron, hdBron, s);
  Object.assign(c, { blob, hd, bron, hdBron, snede: s });
}

const SN = { c: null, s: HEEL, lus: 0, bezig: false, klaar: null, rest: [] };
const snVideo = document.createElement('video'); snVideo.muted = snVideo.loop = snVideo.playsInline = true;
const snZoom = zoomBaar($('snVak'), $('snDoek'), { lees: () => SN.s, zet: (s) => { SN.s = s; }, mag: () => !SN.bezig });
/** c = { blob, hd?, bron?, … }; rest = andere clips die mee kunnen; klaar(clips) na het bewaren. */
function openSnijden(c, naam, klaar, rest = []) {
  Object.assign(SN, { c, s: c.snede || HEEL, bezig: false, klaar, rest });
  $('snTitel').textContent = '🔲 ' + naam; $('snTekst').textContent = 'Scroll om in te zoomen en sleep het beeld op zijn plek.'; $('snTekst').className = 'klein';
  $('snAlleRij').classList.toggle('verborgen', !rest.length); $('snAlle').checked = false; $('snAlleTekst').textContent = rest.length === 1 ? 'Ook voor de andere opname van deze ronde' : `Ook voor de andere ${rest.length} opnames van deze ronde`;
  $('snGoed').disabled = $('snDicht').disabled = false;
  snVideo.src = URL.createObjectURL(c.bron || c.blob); snVideo.play().catch(() => {});
  const teken = () => { if (snVideo.videoWidth) $('snDoek').getContext('2d').drawImage(snVideo, ...stuk(SN.s, snVideo.videoWidth, snVideo.videoHeight), 0, 0, 640, 360); SN.lus = requestAnimationFrame(teken); };
  cancelAnimationFrame(SN.lus); teken(); snZoom.teken();
  $('snijden').showModal(); $('snGoed').focus();
}
$('snGoed').onclick = async () => {
  if (SN.bezig) return;
  const lijst = [SN.c, ...($('snAlle').checked ? SN.rest : [])], s = SN.s, klaar = [];
  SN.bezig = true; $('snGoed').disabled = $('snDicht').disabled = true; $('snTekst').className = 'klein';
  try {
    for (const c of lijst) { $('snTekst').textContent = lijst.length > 1 ? `Bijsnijden… ${klaar.length + 1} van ${lijst.length}` : 'Bijsnijden…'; await snijdClip(c, s); klaar.push(c); }
  } catch (e) {
    console.error(e); $('snTekst').textContent = 'Bijsnijden lukte niet: ' + e.message + '.'; $('snTekst').className = 'klein fout';
  }
  SN.bezig = false; $('snGoed').disabled = $('snDicht').disabled = false;
  if (klaar.length) SN.klaar(klaar);
  if (klaar.length === lijst.length) $('snijden').close();
};
$('snDicht').onclick = () => $('snijden').close();
$('snijden').oncancel = (e) => { if (SN.bezig) e.preventDefault(); };
$('snijden').onclose = () => { cancelAnimationFrame(SN.lus); snVideo.pause(); URL.revokeObjectURL(snVideo.src); snVideo.removeAttribute('src'); SN.c = null; };

// los woord (➕ Andere woorden): de opname die je nu terugkijkt
let losClip = null;
$('snLos').onclick = () => {
  $('snLos').blur(); if (staat !== 'kijken' || !opnameBlob) return;
  if (!losClip || losClip.blob !== opnameBlob) losClip = { blob: opnameBlob };
  openSnijden(losClip, huidig().woord, ([c]) => {
    if (staat !== 'kijken') return;
    opnameBlob = c.blob; URL.revokeObjectURL(opnameUrl); opnameUrl = URL.createObjectURL(c.blob); $('terugkijk').src = opnameUrl; $('terugkijk').play().catch(() => {});
  });
};

document.addEventListener('keydown', (e) => {
  if (!['+', '=', '-', '_'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,textarea,select')) return;
  const z = $('snijden').open ? snZoom : document.querySelector('dialog[open]') ? null : !$('serie').classList.contains('verborgen') ? camZoom[0] : !$('opname').classList.contains('verborgen') ? camZoom[1] : null;
  if (z) { e.preventDefault(); z.zoom('+='.includes(e.key) ? 1.1 : 1 / 1.1); tekenZoom(); }
});
