'use strict';
/*
  🎬 Vervangen (eigenaar 2026-12-26): alle filmpjes van het Gebarencentrum in de app één voor één vervangen door eigen
  opnames, met zo min mogelijk handwerk. Hoort bij index.html (deelt de camera, het inloggen en de instellingen).

  * Thuis: hoeveel er vervangen zijn, per thema (volgorde van het leerpad = van makkelijk naar moeilijk), en één knop om
    verder te gaan. Woord, niveau, thema, "ook wel" en omschrijving komen uit data.json; niets invullen.
  * Serie: voorbeeld → aftellen → opnemen → volgende, zonder iets aan te raken. De duur komt uit het voorbeeld (gebaarduur.py)
    en is per woord aan te passen. Grote gekleurde rand (sein) zodat je het ook ziet als je in de camera kijkt.
  * Nakijken: alles tegelijk op één scherm. Goed = voor iedereen in de app en het oude filmpje onzichtbaar (nooit gewist).
  * De laptop blijft staan: opnames die nog niet nagekeken of verstuurd zijn, staan in IndexedDB en blijven na sluiten bewaard.
*/

// ---------------------------------------------------------------- bewaren op deze laptop
const LOKAAL = { over: 'signbattle-opnemen-over', duur: 'signbattle-opnemen-duur' };
let over = new Set(lees(LOKAAL.over, []));          // filmnummers die je oversloeg
let eigenDuur = lees(LOKAAL.duur, {});              // {filmnummer: seconden} zelf bijgesteld
inst = Object.assign({ perKeer: 10, vb: 1, tempo: 0, piep: true }, inst);
const zetInst = (k, v) => { inst[k] = v; bewaar(OPSLAG.inst, inst); };

let idb = null;
function kluis() {
  return idb ??= new Promise((ok, mis) => {
    const v = indexedDB.open('signbattle-opnemen', 1);
    v.onupgradeneeded = () => { v.result.createObjectStore('clips', { keyPath: 'id' }); v.result.createObjectStore('dingen'); };
    v.onsuccess = () => ok(v.result); v.onerror = () => mis(v.error);
  });
}
async function kluisDoe(winkel, wijze, f) {
  const db = await kluis();
  return new Promise((ok, mis) => {
    const t = db.transaction(winkel, wijze), r = f(t.objectStore(winkel));
    t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => mis(t.error);
  });
}
/** Opnames op deze laptop: {id, film, blob, hd, staat: 'nakijken' | 'uploaden' | 'hd', fout, tijd, duur}. */
let clips = [];
const bewaarClip = (c) => kluisDoe('clips', 'readwrite', (s) => s.put(c)).catch((e) => meldFout('Opname niet bewaard op de laptop: ' + e.message));
const wisClip = (c) => { clips = clips.filter((x) => x !== c); return kluisDoe('clips', 'readwrite', (s) => s.delete(c.id)).catch(() => {}); };
const clipsIn = (staat) => clips.filter((c) => c.staat === staat);
let laatsteFout = '';
function meldFout(t) { laatsteFout = t; console.error(t); if (!$('thuis').classList.contains('verborgen')) tekenMeldingen(); }

// ---------------------------------------------------------------- woorden en hun stand
let W = [];                                         // [{i, woord, g, f, niveau, duur, lengte, ook, oms, thema}], van makkelijk naar moeilijk
let opFilm = new Map();
let stand = new Map();                              // film → 'klaar' | 'half' | 'uit' | 'open'
function maakWoorden() {
  W = []; opFilm = new Map();
  data.themas.forEach((t, ti) => {
    t.items = [];
    for (const i of t.w) {
      const [woord, g, f, niveau, duur, lengte, ook, oms] = data.app[i];
      let w = opFilm.get(f);
      if (!w) { w = { woord, g, f, niveau, duur, lengte, ook, oms, thema: ti }; opFilm.set(f, w); W.push(w); }
      if (!t.items.includes(w)) t.items.push(w);
    }
  });
}
let eigenOpWoord = new Map();
function rekenStand() {
  eigenOpWoord = new Map();
  for (const v of eigenVideos) { const n = norm(v.woord); if (!eigenOpWoord.has(n)) eigenOpWoord.set(n, []); eigenOpWoord.get(n).push(v); }
  stand = new Map(W.map((w) => {
    const klaar = (eigenOpWoord.get(norm(w.woord)) || []).some((v) => v.iedereen), uit = weg.has(w.f);
    return [w.f, klaar && uit ? 'klaar' : klaar ? 'half' : uit ? 'uit' : 'open'];
  }));
}
const eigenVan = (w) => eigenOpWoord.get(norm(w.woord)) || [];
const clipVan = (w) => clips.find((c) => c.film === w.f && c.staat !== 'hd');
const isKlaar = (w) => stand.get(w.f) === 'klaar';
const wachtOpBeheer = (w) => !beheerder && ['wacht', 'goed'].includes(mijnStatus.get(norm(w.woord)));
const teDoen = (w) => !isKlaar(w) && stand.get(w.f) !== 'half' && !clipVan(w) && !over.has(w.f) && !wachtOpBeheer(w);
/** Eerst wat nu nergens te zien is (oude al uit, nog geen eigen), dan de gewone volgorde. */
const volgorde = (l = W) => l.filter(teDoen).sort((a, b) => (stand.get(b.f) === 'uit') - (stand.get(a.f) === 'uit'));
const duurVan = (w) => Math.max(1.5, Math.min(10, eigenDuur[w.f] ?? (w.duur + inst.tempo)));
const seconden = (s) => String(s).replace('.', ',') + ' s';
const tijdVoor = (l) => l.reduce((n, w) => n + w.lengte * (inst.vb || 1) + inst.aftel + duurVan(w) + 1.2, 0);
const tijdTekst = (s) => s < 90 ? 'ongeveer 1 minuut' : s < 5400 ? `± ${Math.round(s / 60)} minuten` : `± ${Math.round(s / 3600)} uur`;
let mijnStatus = new Map();

/** Alles van een functie of tabel, ook boven de 1.000 rijen (meer geeft de server niet in één keer). */
async function haalAlles(methode, pad) {
  const uit = [];
  for (let n = 0; ; n += 1000) {
    const l = await api(methode, pad + (pad.includes('?') ? '&' : '?') + `limit=1000&offset=${n}`, methode === 'POST' ? '{}' : undefined) || [];
    uit.push(...l);
    if (l.length < 1000) return uit;
  }
}
let laatstVers = 0;
async function versStand() {
  laatstVers = Date.now();
  await haalBestaand();
  rekenStand();
}

// ---------------------------------------------------------------- sein: ook te zien als je in de camera kijkt
let seinTimer = 0;
function sein(soort) {
  clearTimeout(seinTimer);
  $('kader').className = soort || '';
  if (soort === 'klaar') seinTimer = setTimeout(() => sein(''), 700);
}

// ---------------------------------------------------------------- thuis
let filter = 'alles';
function naarThuis() {
  toon('thuis'); sein(''); tekenThuis();
}
function tekenThuis() {
  if (!W.length) return;
  const klaar = W.filter(isKlaar).length, open = volgorde(), nu = open.slice(0, inst.perKeer || open.length);
  $('thWie').textContent = '👤 ' + sessie.user.email;
  $('thStand').textContent = klaar.toLocaleString('nl');
  $('thTotaal').textContent = `van ${W.length.toLocaleString('nl')} filmpjes vervangen`;
  $('thMeter').style.width = Math.max(klaar ? 0.6 : 0, klaar / W.length * 100) + '%';
  $('thRest').textContent = open.length ? `Nog ${open.length.toLocaleString('nl')} woorden, samen ${tijdTekst(tijdVoor(open))} opnemen.` : '🎉 Alles is opgenomen!';
  if (!verbonden) {   // stand onbekend: niet op goed geluk opnemen
    $('thStand').textContent = '…'; $('thTotaal').textContent = 'Geen verbinding met de server';
    $('thRest').textContent = 'Ik probeer het vanzelf opnieuw.'; $('thVolgende').textContent = ''; $('thLijst').innerHTML = '';
    $('thStart').disabled = true; $('thStartTekst').textContent = 'Even wachten…'; $('thStartTijd').textContent = '';
    tekenLicht(); return tekenMeldingen();
  }
  $('thVolgende').innerHTML = nu.length ? 'Nu: ' + nu.slice(0, 10).map((w) => `<b>${esc(w.woord)}</b>`).join(', ') + (nu.length > 10 ? ' …' : '') : '';
  $('thStart').disabled = !nu.length;
  $('thStartTekst').textContent = nu.length ? `🎬 Neem ${nu.length === 1 ? '1 woord' : nu.length + ' woorden'} op` : 'Niets meer te doen';
  $('thStartTijd').textContent = nu.length ? tijdTekst(tijdVoor(nu)) : '';
  keuzes('perKeer', inst.perKeer, (v) => { zetInst('perKeer', +v); tekenThuis(); });
  tekenLicht(); tekenMeldingen(); tekenLijst();
}
/** Knoppenrij met één keuze: <div id><button data-v>. */
function keuzes(id, waarde, zet) {
  document.querySelectorAll(`#${id} button`).forEach((b) => { b.classList.toggle('aan', b.dataset.v === String(waarde)); b.onclick = () => { zet(b.dataset.v); b.blur(); }; });
}
function tekenMeldingen() {
  const kijk = clipsIn('nakijken').length, weg_ = clipsIn('uploaden'), fout = weg_.filter((c) => c.fout), hd = clipsIn('hd').length;
  const half = beheerder ? W.filter((w) => stand.get(w.f) === 'half').length : 0;
  $('thMeld').innerHTML = [
    kijk && `<div class="meld zon"><span>👀 <b>${kijk} ${kijk === 1 ? 'opname' : 'opnames'}</b> om na te kijken</span><button class="knop klein" data-m="kijk">Nakijken <kbd>N</kbd></button></div>`,
    weg_.length && `<div class="meld ${fout.length ? 'rood' : ''}"><span>${fout.length ? `❌ <b>${fout.length} nog niet verstuurd.</b> Ze staan veilig op deze laptop en gaan vanzelf opnieuw. <small>${esc(fout[0].fout)}</small>` : `⏳ ${weg_.length} aan het versturen…`}</span>${fout.length ? '<button class="knop klein" data-m="stuur">Nu proberen</button>' : ''}</div>`,
    half && `<div class="meld"><span>🎥 Bij <b>${half} ${half === 1 ? 'woord' : 'woorden'}</b> staat jullie video al voor iedereen, maar het oude filmpje ook nog.</span><button class="knop klein lagune" data-m="half">🙈 Oude uitzetten</button></div>`,
    hd && `<div class="meld"><span>💾 <b>${hd}</b> ${hd === 1 ? 'kopie wacht' : 'kopieën wachten'} op de map op deze laptop.</span><button class="knop klein lagune" data-m="hd">Nu bewaren</button></div>`,
    laatsteFout && `<div class="meld rood"><span>⚠️ ${esc(laatsteFout)}</span><button class="knop wit klein" data-m="oke">Oké</button></div>`,
  ].filter(Boolean).join('');
}
$('thMeld').onclick = async (e) => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  b.disabled = true;
  switch (b.dataset.m) {
    case 'kijk': return naarNakijken();
    case 'stuur': clipsIn('uploaden').forEach((c) => { c.fout = ''; }); tekenMeldingen(); return verstuur();
    case 'oke': laatsteFout = ''; return tekenMeldingen();
    case 'hd': await hdToestemming(); await hdInhalen(); return tekenMeldingen();
    case 'half':
      for (const w of W.filter((x) => stand.get(x.f) === 'half')) {
        try { await zetOudUit(w); } catch (err) { meldFout('Oude filmpje uitzetten lukte niet: ' + err.message); break; }
      }
      return tekenThuis();
  }
};

const CHIP = { klaar: ['groen', '✅'], half: ['zon', '🎥'], uit: ['rood', '⚠️'], open: ['', ''] };
function woordChip(w) {
  const c = clipVan(w), s = stand.get(w.f);
  const [kl, em] = c ? ['zon', c.staat === 'nakijken' ? '👀' : '⏳'] : s === 'open' && over.has(w.f) ? ['grijs', '⏭'] : s === 'open' && wachtOpBeheer(w) ? ['zon', '👑'] :
    s === 'open' && eigenVan(w).length ? ['', '🎥'] : CHIP[s];
  return `<button class="wk ${kl}" data-f="${w.f}">${em ? em + ' ' : ''}${esc(w.woord)}</button>`;
}
const themaStand = (t) => { const k = t.items.filter(isKlaar).length; return { k, n: t.items.length, over: t.items.filter(teDoen).length }; };
const FILTERS = { doen: (w) => !isKlaar(w), klaar: isKlaar, over: (w) => over.has(w.f) && !isKlaar(w) };
function tekenLijst() {
  const zoek = norm($('thZoek').value);
  keuzes('thFilter', filter, (v) => { filter = v; tekenLijst(); });
  document.querySelectorAll('#thFilter button').forEach((b) => { const f = FILTERS[b.dataset.v]; b.querySelector('i').textContent = (f ? W.filter(f).length : W.length).toLocaleString('nl'); });
  if (zoek || filter === 'klaar' || filter === 'over') {
    const l = W.filter((w) => (!FILTERS[filter] || FILTERS[filter](w)) && (!zoek || norm(w.woord).includes(zoek) || w.ook.some((s) => norm(s).includes(zoek))));
    if (zoek) l.sort((a, b) => (norm(b.woord) === zoek) - (norm(a.woord) === zoek) || (norm(b.woord).startsWith(zoek)) - (norm(a.woord).startsWith(zoek)));
    $('thLijst').innerHTML = `<div class="wks">${l.slice(0, 500).map(woordChip).join('') || '<span class="klein">Niets gevonden.</span>'}</div>` +
      (l.length > 500 ? `<p class="klein">… en nog ${l.length - 500}</p>` : '');
    return;
  }
  const open = new Set([...document.querySelectorAll('#thLijst details[open]')].map((d) => d.dataset.t));
  $('thLijst').innerHTML = NIVEAUS.map((niv) => {
    const ts = data.themas.map((t, ti) => [t, ti]).filter(([t]) => t.niveau === niv);
    const ws = [...new Set(ts.flatMap(([t]) => t.items))];
    const rijen = ts.map(([t, ti]) => {
      const s = themaStand(t);
      if (filter === 'doen' && s.k === s.n) return '';
      return `<details class="thema${s.k === s.n ? ' af' : ''}" data-t="${ti}"${open.has(String(ti)) ? ' open' : ''}><summary><span class="n">${esc(t.naam)}</span>` +
        `<span class="mm"><i style="width:${s.k / s.n * 100}%"></i></span><span class="a">${s.k === s.n ? '✅' : `${s.k}/${s.n}`}</span></summary><div class="wks"></div></details>`;
    }).join('');
    return `<h3 class="wereld">${NIVEAU_EMOJI[niv]} ${niv} <span class="klein">${ws.filter(isKlaar).length} van ${ws.length}</span></h3><div class="themas">${rijen}</div>`;
  }).join('');
  document.querySelectorAll('#thLijst details').forEach((d) => { d.ontoggle = () => vulThema(d); if (d.open) vulThema(d); });
}
function vulThema(d) {
  if (!d.open) return;
  const t = data.themas[+d.dataset.t], s = themaStand(t);
  d.querySelector('.wks').innerHTML = (s.over ? `<button class="knop klein groen" data-neem="${d.dataset.t}">🎬 Neem dit thema op (${s.over})</button>` : '') +
    t.items.filter((w) => filter !== 'doen' || !isKlaar(w)).map(woordChip).join('');
}
$('thLijst').onclick = (e) => {
  const n = e.target.closest('[data-neem]'), c = e.target.closest('[data-f]');
  if (n) startSerie(volgorde(data.themas[+n.dataset.neem].items));
  else if (c) toonWoordkaart(opFilm.get(+c.dataset.f));
};
$('thZoek').oninput = tekenLijst;
$('thStart').onclick = () => startSerie(volgorde().slice(0, inst.perKeer || undefined));
$('thAnder').onclick = () => { toon('wachtrij'); tekenInstellingen(); tekenApp(); tekenRij(); };
$('rijThuis').onclick = naarThuis;

// ---------------------------------------------------------------- woordkaart: één woord bekijken, opnemen, terugzetten
let kaartW = null;
function toonWoordkaart(w) {
  kaartW = w;
  const s = stand.get(w.f), eig = eigenVan(w), v = eig.find((x) => x.iedereen) || eig.find((x) => x.eigen) || eig[0];
  $('wkTitel').textContent = w.woord;
  $('wkInfo').innerHTML = [data.themas[w.thema].naam, NIVEAU_EMOJI[w.niveau] + ' ' + w.niveau, w.ook.length ? 'Ook wel: ' + w.ook.join(', ') : '', w.oms].filter(Boolean).map((x) => `<span class="chip">${esc(x)}</span>`).join(' ');
  $('wkOud').src = film(w.g, w.f); $('wkOudTekst').textContent = weg.has(w.f) ? '🙈 Oude filmpje (staat uit)' : 'Oude filmpje';
  $('wkEigenVak').classList.toggle('verborgen', !v);
  if (v) laadEigen(v.pad, $('wkEigen'));
  $('wkEigenTekst').textContent = v ? (v.iedereen ? '🎥 Jullie video' : '🎥 Eigen video (nog niet voor iedereen)') : '';
  $('wkDuur').textContent = seconden(duurVan(w));
  $('wkKnoppen').innerHTML = [
    `<button class="knop groen" data-k="neem">🎬 ${s === 'klaar' || v ? 'Opnieuw opnemen' : 'Opnemen'}</button>`,
    v && s !== 'klaar' && beheerder && v.eigen && `<button class="knop lagune" data-k="gebruik">✅ Deze gebruiken, oude uit</button>`,
    weg.has(w.f) && beheerder && '<button class="knop wit" data-k="terug">↩️ Oude filmpje terugzetten</button>',
    s !== 'klaar' && `<button class="knop wit" data-k="over">${over.has(w.f) ? '↩️ Toch doen' : '⏭ Overslaan'}</button>`,
    '<button class="knop wit" data-k="dicht">Sluiten</button>'].filter(Boolean).join('');
  if (!$('woordkaart').open) $('woordkaart').showModal();
}
/** Eigen video afspelen met je eigen inlog. */
async function laadEigen(pad, el) {
  el.removeAttribute('src');
  try {
    const r = await fetch(`${SB}/storage/v1/object/authenticated/videos/${pad}`, { headers: { apikey: SLEUTEL, Authorization: 'Bearer ' + await token() } });
    if (r.ok) { el.src = URL.createObjectURL(await r.blob()); el.play().catch(() => {}); }
  } catch (e) { /* geen verbinding: leeg vak */ }
}
$('woordkaart').onclose = () => ['wkOud', 'wkEigen'].forEach((id) => { const v = $(id); if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); });
document.querySelectorAll('[data-wkd]').forEach((b) => b.onclick = () => { pasDuurAan(kaartW, +b.dataset.wkd); $('wkDuur').textContent = seconden(duurVan(kaartW)); });
$('wkKnoppen').onclick = async (e) => {
  const b = e.target.closest('[data-k]'), w = kaartW; if (!b) return;
  const actie = b.dataset.k;
  if (actie === 'dicht') return $('woordkaart').close();
  if (actie === 'neem') { $('woordkaart').close(); return startSerie([w]); }
  if (actie === 'over') { zetOver(w, !over.has(w.f)); $('woordkaart').close(); return tekenThuis(); }
  b.disabled = true;
  try {
    if (actie === 'gebruik') {
      const v = eigenVan(w).find((x) => x.iedereen) || eigenVan(w).find((x) => x.eigen);
      if (!v.iedereen) { await rpc('vraag_iedereen', { v: v.id }); await rpc('beoordeel', { v: v.id, goed: true }); }
      if (themasKunnen && !(v.themas || []).length) await rpc('zet_themas', { v: v.id, nieuwe: [themaNaam(data.themas[w.thema].naam)] });
      v.iedereen = true;
      await zetOudUit(w);
    } else if (actie === 'terug') {
      const r = ((await rpc('app_beheer_onzichtbaar', {})) || []).find((x) => Number(x.film) === w.f);
      if (r) await rpc('app_beheer_zichtbaar', { rij: r.id });
      weg.delete(w.f); rekenStand();
    }
    toonWoordkaart(w); tekenThuis();
  } catch (err) { alert('Dat lukte niet: ' + err.message); b.disabled = false; }
};
const rpc = (naam, body) => api('POST', '/rest/v1/rpc/' + naam, JSON.stringify(body));
async function zetOudUit(w) {
  if (!weg.has(w.f)) { await rpc('app_beheer_verberg', { film_id: w.f, gloss_id: w.g, naam: w.woord }); weg.add(w.f); }
  rekenStand();
}
function zetOver(w, aan) { aan ? over.add(w.f) : over.delete(w.f); bewaar(LOKAAL.over, [...over]); }
function pasDuurAan(w, d) { eigenDuur[w.f] = Math.max(1.5, Math.min(10, duurVan(w) + d)); bewaar(LOKAAL.duur, eigenDuur); }

// ---------------------------------------------------------------- serie: voorbeeld → aftellen → opnemen → volgende
const S = { items: [], pos: 0, staat: 'uit', recs: [], timer: 0, stop: 0, beurt: 0, keer: 0, wakker: null };
const HD = document.createElement('canvas'); HD.width = 1280; HD.height = 720;
let hdAan = false;
const nuW = () => S.items[S.pos];

async function startSerie(items) {
  if (!items.length || S.staat !== 'uit') return;
  if (!MIME) { alert('Deze browser kan geen mp4 opnemen. Gebruik de nieuwste Edge of Chrome.'); return; }
  S.items = items.slice(); S.pos = 0; S.staat = 'laden';
  toon('serie'); zicht = $('srDoek'); tekenSerie(); lichtAan();
  document.documentElement.requestFullscreen?.().catch(() => {});
  navigator.wakeLock?.request('screen').then((l) => { S.wakker = l; }, () => {});
  hdAan = !!hdMap && await hdToestemming();
  try { await startCamera(); } catch (e) {
    alert('📷 Geen camera: ' + e.message + '\n\nGeef de pagina toestemming voor de camera en probeer opnieuw.');
    return stopSerie();
  }
  if (S.staat === 'laden') voorbeeld();
}
const srVideos = [$('srA'), $('srB')];
function laadVoorbeeld(v, w) {
  if (v.dataset.f === String(w.f) && v.getAttribute('src')) return;
  v.dataset.f = w.f; v.dataset.mis = ''; v.src = film(w.g, w.f); v.load();
}
srVideos.forEach((v) => {
  v.onended = () => {
    if (S.staat !== 'voorbeeld' || v !== S.video) return;
    if (inst.vb && ++S.keer >= inst.vb) aftellen(); else { v.currentTime = 0; v.play().catch(() => {}); }
  };
  v.onerror = () => { v.dataset.mis = '1'; if (S.staat === 'voorbeeld' && v === S.video) tekenSerie(); };
});
function voorbeeld() {
  stopTimers();
  const w = nuW();
  if (!w) return eindeSerie();
  const v = srVideos.find((x) => x.dataset.f === String(w.f)) || srVideos.find((x) => x !== S.video) || srVideos[0];
  S.video?.pause(); S.video = v; S.keer = 0; S.staat = 'voorbeeld';
  laadVoorbeeld(v, w);
  srVideos.forEach((x) => x.classList.toggle('verborgen', x !== v));
  v.playbackRate = v.defaultPlaybackRate = slomo ? 0.5 : 1; v.currentTime = 0; v.play().catch(() => {});
  const straks = S.items[S.pos + 1];
  if (straks) laadVoorbeeld(srVideos.find((x) => x !== v), straks);
  S.timer = setTimeout(() => { if (v.readyState < 2) { v.dataset.mis = '1'; tekenSerie(); } }, 8000);
  sein(''); tekenSerie();
}
function stopTimers() {
  clearTimeout(S.timer); clearTimeout(S.stop); S.beurt++;
  S.recs.forEach((r) => { r.onstop = r.onstart = null; if (r.state !== 'inactive') r.stop(); }); S.recs = [];
}
function aftellen() {
  stopTimers(); S.video?.pause();
  S.staat = 'aftellen'; S.tel = inst.aftel;
  const stap = () => {
    if (S.tel <= 0) return neemOp();
    sein('aftellen'); tekenSerie(); if (inst.piep) piep(660);
    $('srGetal').classList.remove('pof'); void $('srGetal').offsetWidth; $('srGetal').classList.add('pof');
    S.tel--; S.timer = setTimeout(stap, 1000);
  };
  stap();
}
function recorderVan(canvas, bits) {
  const st = [], r = new MediaRecorder(canvas.captureStream(30), { mimeType: MIME, videoBitsPerSecond: bits });
  r.ondataavailable = (e) => { if (e.data.size) st.push(e.data); };
  r.klaar = new Promise((ok) => { r.onstop = () => ok(new Blob(st, { type: 'video/mp4' })); });
  return r;
}
function neemOp() {
  const w = nuW(), beurt = S.beurt, duur = duurVan(w);
  let begonnen = false;
  S.recs = [recorderVan(doek, 700000)];
  if (hdAan) S.recs.push(recorderVan(HD, 5000000));
  // Pas groen als er echt wordt opgenomen: dan mist het begin nooit.
  const los = () => {
    if (begonnen || beurt !== S.beurt) return;
    begonnen = true; S.staat = 'opname'; S.begin = Date.now();
    sein('opname'); if (inst.piep) piep(990, 220); tekenSerie();
    const i = $('srVul'); i.style.transition = 'none'; i.style.transform = 'scaleX(1)'; void i.offsetWidth;
    i.style.transition = `transform ${duur}s linear`; i.style.transform = 'scaleX(0)';
    S.stop = setTimeout(opnameKlaar, duur * 1000);
  };
  const [een, hd] = S.recs;
  een.onstart = los; S.timer = setTimeout(los, 500);
  S.klaarmaken = () => Promise.all([een.klaar, hd ? hd.klaar : null]);
  S.recs.forEach((r) => r.start(250));
}
function opnameKlaar() {
  if (S.staat !== 'opname') return;
  clearTimeout(S.stop); clearTimeout(S.timer);
  const w = nuW(), duur = Math.round((Date.now() - S.begin) / 100) / 10;
  S.staat = 'klaar'; sein('klaar'); if (inst.piep) piep(440, 160); tekenSerie();
  const af = S.klaarmaken(); S.recs.forEach((r) => r.stop()); S.recs = [];
  af.then(([blob, hd]) => {
    clips.filter((c) => c.film === w.f && c.staat === 'nakijken').forEach(wisClip);   // nieuwe poging vervangt de vorige
    const c = { id: crypto.randomUUID(), film: w.f, blob, hd, staat: 'nakijken', tijd: Date.now(), duur };
    clips.push(c); bewaarClip(c); zetOver(w, false);
  });
  const beurt = S.beurt;
  S.af = af;
  S.timer = setTimeout(() => { if (beurt === S.beurt) { S.pos++; voorbeeld(); } }, 700);
}
async function eindeSerie() { await S.af; stopSerie(true); }
function pauze() {
  if (['uit', 'laden', 'pauze'].includes(S.staat)) return;
  if (S.staat === 'klaar') S.pos++;                      // die opname is al binnen
  stopTimers(); S.video?.pause(); S.staat = 'pauze'; sein(''); tekenSerie();
}
function stopSerie(kijken) {
  stopTimers(); S.staat = 'uit'; sein(''); stopCamera(); lichtStraksUit(); zicht = camDoek; hdAan = false;
  srVideos.forEach((v) => { v.pause(); v.removeAttribute('src'); v.dataset.f = ''; v.load(); }); S.video = null;
  S.wakker?.release().catch(() => {}); S.wakker = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (kijken && clipsIn('nakijken').length) naarNakijken(); else naarThuis();
}
function doeSerie(act) {
  const w = nuW();
  switch (act) {
    case 'door':      // spatie: verder met de volgende stap
      if (S.staat === 'voorbeeld') aftellen(); else if (S.staat === 'opname') opnameKlaar(); else if (S.staat === 'pauze') voorbeeld(); break;
    case 'opnieuw':   // tijdens het voorbeeld of de pauze: de vorige; anders deze
      if (['voorbeeld', 'pauze'].includes(S.staat)) { if (S.pos > 0) { S.pos--; aftellen(); } }
      else if (['aftellen', 'opname', 'klaar'].includes(S.staat)) aftellen();
      break;
    case 'nogeens': if (S.staat === 'pauze' || S.staat === 'aftellen') voorbeeld(); else if (S.staat === 'voorbeeld') { S.keer = 0; S.video.currentTime = 0; S.video.play().catch(() => {}); } break;
    case 'over': if (w && ['voorbeeld', 'aftellen', 'pauze'].includes(S.staat)) { zetOver(w, true); S.items.splice(S.pos, 1); voorbeeld(); } break;
    case 'pauze': pauze(); break;
    case 'stop': S.af ? S.af.then(() => stopSerie(true)) : stopSerie(true); break;
    case 'korter': case 'langer': if (w) { pasDuurAan(w, act === 'langer' ? 0.5 : -0.5); tekenSerie(); } break;
    case 'traag': slomo = !slomo; $('slomo').classList.toggle('aan', slomo); srVideos.forEach((v) => { v.playbackRate = v.defaultPlaybackRate = slomo ? 0.5 : 1; }); tekenSerie(); break;
  }
}
function tekenSerie() {
  const w = nuW(), s = S.staat;
  $('serie').dataset.staat = s;
  $('srWoord').textContent = s === 'klaar' ? 'Klaar!' : w ? w.woord : '';
  $('srGetal').textContent = s === 'aftellen' ? S.tel : s === 'klaar' ? '✓' : '';
  $('srZeg').textContent = { laden: 'Camera aan…', voorbeeld: 'Kijk even', aftellen: 'Zet je klaar', opname: 'Gebaar nu!', klaar: '', pauze: '⏸ Pauze' }[s] || '';
  $('srTeller').textContent = `${Math.min(S.pos + 1, S.items.length)} van ${S.items.length}`;
  $('srDuur').textContent = w ? seconden(duurVan(w)) : '';
  const mis = s === 'voorbeeld' && S.video?.dataset.mis;
  $('srMis').classList.toggle('verborgen', !mis);
  $('srSlomo').classList.toggle('aan', slomo);
  const vorige = S.pos > 0 && ['voorbeeld', 'pauze'].includes(s);
  $('srKnoppen').innerHTML = ({
    voorbeeld: [['groen', 'door', '⏺ Nu opnemen', 'Spatie'], vorige && ['wit', 'opnieuw', '🔁 Vorige opnieuw', 'R'], ['wit', 'over', '⏭ Overslaan', 'S'], ['wit', 'pauze', '⏸ Pauze', 'Esc']],
    aftellen: [['wit', 'nogeens', '👀 Voorbeeld', 'W'], ['wit', 'over', '⏭ Overslaan', 'S'], ['wit', 'pauze', '⏸ Pauze', 'Esc']],
    opname: [['groen', 'door', '⏹ Klaar', 'Spatie'], ['wit', 'opnieuw', '🔁 Opnieuw', 'R']],
    klaar: [['wit', 'opnieuw', '🔁 Opnieuw', 'R'], ['wit', 'pauze', '⏸ Pauze', 'Esc']],
    pauze: [['groen', 'door', '▶ Verder', 'Spatie'], vorige && ['wit', 'opnieuw', '🔁 Vorige opnieuw', 'R'], w && ['wit', 'over', '⏭ Overslaan', 'S'], ['inkt', 'stop', '🏁 Stoppen en nakijken', 'Esc']],
  }[s] || []).filter(Boolean).map(([kl, act, t, k]) => `<button class="knop ${kl}" data-act="${act}">${t}<kbd>${k}</kbd></button>`).join('');
}
$('serie').onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) { b.blur(); doeSerie(b.dataset.act); } };
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) pauze(); });   // Esc sluit eerst volledig scherm
document.addEventListener('visibilitychange', () => { if (document.hidden) pauze(); else if (Date.now() - laatstVers > 120000) versThuis(); });

// ---------------------------------------------------------------- nakijken: alles tegelijk
let kijkLijst = [], kijkUrls = [];
function naarNakijken() {
  kijkLijst = clipsIn('nakijken').sort((a, b) => a.tijd - b.tijd);
  if (!kijkLijst.length) return naarThuis();
  kijkUrls.forEach((u) => URL.revokeObjectURL(u));
  kijkUrls = kijkLijst.map((c) => URL.createObjectURL(c.blob));
  toon('nakijken');
  $('nkRaster').innerHTML = kijkLijst.map((c, i) => {
    const w = opFilm.get(c.film);
    return `<div class="nk" data-i="${i}" tabindex="0"><div class="beeld"><video src="${kijkUrls[i]}" muted loop autoplay playsinline></video>${i < 10 ? `<span class="nr">${(i + 1) % 10}</span>` : ''}<span class="oordeel"></span></div>` +
      `<div class="onder"><b>${esc(w.woord)}</b><button data-groot="${i}" title="Naast het voorbeeld bekijken">🔍</button></div>` +
      `<div class="opnieuwduur"><span>⏱ <i></i></span><button data-nd="-0.5" title="Korter">−</button><button data-nd="0.5" title="Langer">+</button></div></div>`;
  }).join('');
  $('nkUitleg').textContent = beheerder ? 'Tik op een filmpje dat opnieuw moet. De rest gaat voor iedereen in de app en het oude filmpje gaat uit.'
    : 'Tik op een filmpje dat opnieuw moet. De rest gaat naar de beheerder.';
  scrollTo(0, 0); tekenNakijken();
}
function tekenNakijken() {
  document.querySelectorAll('.nk').forEach((el) => {
    const c = kijkLijst[+el.dataset.i];
    el.classList.toggle('mis', !!c.mis); el.querySelector('.oordeel').textContent = c.mis ? '🔁' : '✓';
    el.querySelector('.opnieuwduur i').textContent = seconden(duurVan(opFilm.get(c.film)));
  });
  const mis = kijkLijst.filter((c) => c.mis).length, goed = kijkLijst.length - mis;
  $('nkKlaar').innerHTML = (goed ? `✅ ${goed} goed` : '') + (goed && mis ? ' · ' : '') + (mis ? `🔁 ${mis} opnieuw opnemen` : '') + '<kbd>Enter</kbd>';
}
$('nkRaster').onclick = (e) => {
  const el = e.target.closest('.nk'); if (!el) return;
  const c = kijkLijst[+el.dataset.i], d = e.target.closest('[data-nd]');
  if (e.target.closest('[data-groot]')) return toonVergelijk(c);
  if (d) pasDuurAan(opFilm.get(c.film), +d.dataset.nd); else c.mis = !c.mis;
  tekenNakijken();
};
function toonVergelijk(c) {
  const w = opFilm.get(c.film);
  $('vgTitel').textContent = w.woord; $('vgOud').src = film(w.g, w.f); $('vgNieuw').src = kijkUrls[kijkLijst.indexOf(c)];
  $('vergelijk').showModal();
}
$('vergelijk').onclose = () => ['vgOud', 'vgNieuw'].forEach((id) => { $(id).removeAttribute('src'); $(id).load(); });
$('vgDicht').onclick = () => $('vergelijk').close();
$('nkLater').onclick = naarThuis;
$('nkKlaar').onclick = async () => {
  const opnieuw = [];
  if (hdMap) await hdToestemming();
  for (const c of kijkLijst) {
    if (c.mis) { opnieuw.push(opFilm.get(c.film)); wisClip(c); } else { c.staat = 'uploaden'; delete c.mis; bewaarClip(c); }
  }
  kijkLijst = []; $('nkRaster').innerHTML = '';
  verstuur();
  if (opnieuw.length) startSerie(opnieuw); else naarThuis();
};

// ---------------------------------------------------------------- versturen: voor iedereen, en het oude filmpje uit
let versturen = null;
const alGedaan = (e) => /^409|Duplicate|already exists/i.test(e.message);   // tweede poging: die stap was al gelukt
async function eenKeer(p) { try { await p; } catch (e) { if (!alGedaan(e)) throw e; } }
function verstuur() {
  return versturen ??= (async () => {
    for (let c; (c = clips.find((x) => x.staat === 'uploaden' && !x.fout));) {
      try { await verstuurClip(c); } catch (e) {
        c.fout = /Failed to fetch|NetworkError/i.test(e.message) ? 'Geen internet?' : e.message;
        bewaarClip(c); console.error(e);
      }
      rekenStand();
      if (!$('thuis').classList.contains('verborgen')) tekenThuis();
    }
  })().finally(() => { versturen = null; });
}
async function verstuurClip(c) {
  const w = opFilm.get(c.film), pad = `${sessie.user.id}/${c.id}.mp4`, themas = themasKunnen ? [themaNaam(data.themas[w.thema].naam)] : [];
  const vorige = eigenVan(w).filter((v) => v.iedereen && v.id !== c.id);
  await eenKeer(api('POST', `/storage/v1/object/videos/${pad}`, c.blob, 'video/mp4'));
  await eenKeer(api('POST', '/rest/v1/videos', JSON.stringify(Object.assign({ id: c.id, woord: w.woord, pad, synoniemen: w.ook, omschrijving: w.oms || null, niveau: w.niveau },
    themasKunnen ? { themas } : {})), 'application/json', { Prefer: 'return=minimal' }));
  await rpc('vraag_iedereen', { v: c.id });
  if (beheerder) {
    await rpc('beoordeel', { v: c.id, goed: true });
    await zetOudUit(w);
    // Opnieuw opgenomen: de vorige eigen video ook uit (niet gewist), anders staan ze er allebei.
    for (const v of vorige) { await rpc('app_beheer_verberg', { video_id: v.id, naam: v.woord }); eigenVideos = eigenVideos.filter((x) => x !== v); }
  } else mijnStatus.set(norm(w.woord), 'wacht');
  if (!eigenVideos.some((v) => v.id === c.id)) eigenVideos.push({ id: c.id, woord: w.woord, pad, synoniemen: w.ook, themas, eigen: true, iedereen: beheerder });
  opgenomen.add(norm(w.woord));
  if (c.hd && !await schrijfHd(c)) { c.staat = 'hd'; delete c.blob; await bewaarClip(c); } else await wisClip(c);
}
function herkans() { if (!sessie || !verbonden) return; clipsIn('uploaden').forEach((c) => { c.fout = ''; }); verstuur(); }
window.addEventListener('online', () => { if (verbonden) herkans(); else opnieuwVerbinden(); });
let verbindt = false;
/** Zonder verbinding gestart: elke halve minuut opnieuw, tot de stand binnen is. */
async function opnieuwVerbinden() {
  if (verbonden || verbindt || !sessie || $('thuis').classList.contains('verborgen')) return;
  verbindt = true; try { await verder(); } finally { verbindt = false; }
}
setInterval(opnieuwVerbinden, 30000);
setInterval(() => { if (clipsIn('uploaden').some((c) => c.fout) && navigator.onLine) herkans(); }, 60000);

// ---------------------------------------------------------------- 💾 kopie in hoge kwaliteit op de laptop
let hdMap = null;
async function hdToestemming() {
  if (!hdMap) return false;
  try { return (await hdMap.queryPermission({ mode: 'readwrite' })) === 'granted' || (await hdMap.requestPermission({ mode: 'readwrite' })) === 'granted'; } catch (e) { return false; }
}
async function schrijfHd(c) {
  try {
    if (!hdMap || (await hdMap.queryPermission({ mode: 'readwrite' })) !== 'granted') return false;
    const w = opFilm.get(c.film), veilig = (s) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/[. ]+$/, '').trim();
    const map = await hdMap.getDirectoryHandle(veilig(themaNaam(data.themas[w.thema].naam)), { create: true });
    const f = await (await map.getFileHandle(`${veilig(w.woord)} (${w.f}).mp4`, { create: true })).createWritable();
    await f.write(c.hd); await f.close();
    return true;
  } catch (e) { console.error(e); return false; }
}
async function hdInhalen() { for (const c of clipsIn('hd')) if (await schrijfHd(c)) await wisClip(c); }

// ---------------------------------------------------------------- 💡 verlichting via Homey (eigenaar 2026-12-26)
// Homey start een Flow zodra iemand https://webhook.homey.app/<Homey-ID>/<event> opent. Geen inlog nodig; welke lampen en hoe
// fel kies je in Homey zelf. Het ID staat alleen op deze laptop. Homey geeft geen leesbaar antwoord terug (no-cors).
const homeyId = (t) => { const s = t.trim(), m = /^https?:\/\/[^/]*homey\.app\/([^/?#]+)/i.exec(s); return m ? m[1] : /^[\w-]{8,}$/.test(s) ? s : ''; };
const lichtSein = (event) => fetch(`https://webhook.homey.app/${encodeURIComponent(inst.homey)}/${event}`, { mode: 'no-cors', cache: 'no-store' });
let lichtBrandt = false, lichtTimer = 0;
function lichtAan() {
  clearTimeout(lichtTimer);
  if (!inst.licht || !inst.homey || lichtBrandt) return;
  lichtBrandt = true;
  lichtSein('signbattle-aan').catch(() => { lichtBrandt = false; meldFout('De verlichting aanzetten lukte niet (geen verbinding met Homey).'); });
}
/** Niet meteen uit: meestal begin je zo weer. */
function lichtStraksUit() {
  clearTimeout(lichtTimer);
  if (lichtBrandt) lichtTimer = setTimeout(() => { lichtBrandt = false; lichtSein('signbattle-uit').catch(() => {}); }, 120000);
}
function tekenLicht() {
  $('thLicht').checked = !!inst.licht;
  $('thLichtUitleg').textContent = inst.licht && !inst.homey ? 'Vul eerst je Homey-ID in bij ⚙️ Instellingen.' : '';
}
function openInst() { tekenInst2(); vulCameras(); $('iHomey').value = inst.homey || ''; $('iHomeyFout').textContent = ''; $('instVenster').showModal(); }
$('thLicht').onchange = (e) => { zetInst('licht', e.target.checked); e.target.blur(); tekenLicht(); if (inst.licht && !inst.homey) { openInst(); $('iHomey').focus(); } };
$('iHomey').onchange = () => {
  const s = $('iHomey').value.trim(), id = homeyId(s);
  $('iHomeyFout').textContent = s && !id ? 'Dit lijkt geen Homey-ID.' : '';
  if (id || !s) { zetInst('homey', id); $('iHomey').value = id; }
};
for (const [knop, event] of [['iLichtAan', 'signbattle-aan'], ['iLichtUit', 'signbattle-uit']]) $(knop).onclick = async () => {
  $('iHomey').onchange();
  if (!inst.homey) { $('iHomeyFout').textContent = 'Vul eerst je Homey-ID in.'; return; }
  try { await lichtSein(event); $('iHomeyFout').textContent = '✓ Verstuurd. Reageren de lampen niet? Kijk dan de Flow in Homey na.'; } catch (e) { $('iHomeyFout').textContent = 'Geen verbinding met Homey.'; }
};

// ---------------------------------------------------------------- instellingen
function tekenInst2() {
  const opnieuw = (k, om = (v) => v) => (v) => { zetInst(k, om(v)); tekenInst2(); };
  keuzes('iVb', inst.vb, opnieuw('vb', Number)); keuzes('iAftel', inst.aftel, opnieuw('aftel', Number));
  keuzes('iPiep', inst.piep ? 1 : 0, opnieuw('piep', (v) => v === '1')); keuzes('iSpiegel', inst.spiegel ? 1 : 0, opnieuw('spiegel', (v) => v === '1'));
  $('iTempo').textContent = inst.tempo ? (inst.tempo > 0 ? '+' : '−') + seconden(Math.abs(inst.tempo)) : 'zoals voorgesteld';
  $('iMap').textContent = hdMap ? '📁 ' + hdMap.name : 'Kies een map';
  $('iMapWeg').classList.toggle('verborgen', !hdMap);
  $('iMapRij').classList.toggle('verborgen', !window.showDirectoryPicker);
}
$('thInst').onclick = openInst;
$('iDicht').onclick = () => $('instVenster').close();
$('instVenster').onclose = () => { if (!$('thuis').classList.contains('verborgen')) tekenThuis(); };
document.querySelectorAll('[data-tempo]').forEach((b) => b.onclick = () => { zetInst('tempo', Math.max(-1.5, Math.min(3, inst.tempo + +b.dataset.tempo))); tekenInst2(); });
$('iMap').onclick = async () => {
  try { hdMap = await showDirectoryPicker({ id: 'signbattle', mode: 'readwrite', startIn: 'videos' }); await kluisDoe('dingen', 'readwrite', (s) => s.put(hdMap, 'hdMap')); await hdInhalen(); } catch (e) { if (e.name !== 'AbortError') alert('Dat lukte niet: ' + e.message); }
  tekenInst2();
};
$('iMapWeg').onclick = async () => { hdMap = null; await kluisDoe('dingen', 'readwrite', (s) => s.delete('hdMap')); tekenInst2(); };
$('iUitloggen').onclick = () => { $('instVenster').close(); $('uitloggen').click(); };

// ---------------------------------------------------------------- toetsen (een presentatieklikker werkt ook: PageDown = spatie, PageUp = opnieuw)
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input[type=text],input[type=email],input[type=password],textarea,select') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase(), aan = (id) => !$(id).classList.contains('verborgen');
  if (aan('serie')) {
    const act = { ' ': 'door', enter: 'door', pagedown: 'door', arrowright: 'door', r: 'opnieuw', pageup: 'opnieuw', arrowleft: 'opnieuw', w: 'nogeens', s: 'over', arrowup: 'langer', arrowdown: 'korter', t: 'traag',
      p: 'pauze', escape: S.staat === 'pauze' ? 'stop' : 'pauze' }[k];
    if (act) { e.preventDefault(); if (!e.repeat) doeSerie(act); }
  } else if (aan('nakijken')) {
    const el = document.activeElement.closest?.('.nk'), alle = [...document.querySelectorAll('.nk')], i = alle.indexOf(el);
    if ((k === 'enter' || k === 'pagedown') && !e.repeat) { e.preventDefault(); $('nkKlaar').click(); }
    else if (/^\d$/.test(k) && kijkLijst[(+k + 9) % 10]) { const c = kijkLijst[(+k + 9) % 10]; c.mis = !c.mis; tekenNakijken(); }
    else if (k === 'escape') naarThuis();
    else if (k === ' ' && el) { e.preventDefault(); kijkLijst[i].mis = !kijkLijst[i].mis; tekenNakijken(); }
    else if (k === 'arrowright' || k === 'arrowleft') { e.preventDefault(); alle[(i + (k === 'arrowright' ? 1 : -1) + alle.length) % alle.length]?.focus(); }
  } else if (aan('thuis') && !e.repeat) {
    if ((k === ' ' || k === 'pagedown') && !e.target.closest('button,summary') && !$('thStart').disabled) { e.preventDefault(); $('thStart').click(); }
    else if (k === 'n' && clipsIn('nakijken').length) naarNakijken();
  }
});

// ---------------------------------------------------------------- begin
async function versThuis() {
  if (!sessie || !data || S.staat !== 'uit') return;
  try { await versStand(); if (!$('thuis').classList.contains('verborgen')) tekenThuis(); } catch (e) { /* straks weer */ }
}
setInterval(() => { if (!document.hidden && Date.now() - laatstVers > 600000) versThuis(); }, 60000);
let clipsGeladen = false;
/** Aangeroepen door verder() zodra je ingelogd bent en de woordenlijst er is. */
async function startVervangen() {
  if (!W.length) maakWoorden();
  if (!clipsGeladen) {
    clipsGeladen = true;
    try {
      clips = (await kluisDoe('clips', 'readonly', (s) => s.getAll())).filter((c) => opFilm.has(c.film));
      hdMap = (await kluisDoe('dingen', 'readonly', (s) => s.get('hdMap'))) || null;
    } catch (e) { meldFout('Opnames bewaren lukt niet in deze browser (' + e.message + '). Kijk ze meteen na.'); }
    navigator.storage?.persist?.().catch(() => {});
  }
  laatstVers = Date.now(); rekenStand();
  naarThuis(); herkans();
}

verder();
