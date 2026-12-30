'use strict';
/*
  🎬 Vervangen (eigenaar 2026-12-26): alle filmpjes van het Gebarencentrum in de app één voor één vervangen door eigen
  opnames, met zo min mogelijk handwerk. Hoort bij index.html (deelt de camera, het inloggen en de instellingen).

  * Thuis: hoeveel er vervangen zijn, per thema (volgorde van het leerpad = van makkelijk naar moeilijk), en één knop om
    verder te gaan. Woord, niveau, thema, "ook wel" en omschrijving komen uit data.json; niets invullen.
  * Serie (eigenaar 2026-12-30): één knop 🎬 Start, en het gaat door tot je stopt. Voorbeeld → aftellen → opnemen → je opname
    meteen terugkijken naast het voorbeeld: ✅ goed (Enter) = meteen versturen, 🔁 opnieuw (R) of ⏭ overslaan (S). Goed = voor
    iedereen in de app en het oude filmpje onzichtbaar (nooit gewist). Stoppen = een venster met hoeveel je er opnam.
    De duur komt uit het voorbeeld (gebaarduur.py) en is per woord aan te passen. Grote gekleurde rand (sein) zodat je het ook
    ziet als je in de camera kijkt.
  * Nakijken: alleen nog voor opnames die op deze laptop bleven staan zonder oordeel (bijvoorbeeld gestopt midden in een opname).
  * 🌍 Rest van het woordenboek (eigenaar 2026-12-26: "ik wil dus ook die andere 20000 woorden opnemen"): dezelfde stroom, met
    veelgebruikte woorden eerst. De duur volgt uit de lengte van het voorbeeld zodra dat laadt. Deze video's krijgen het thema
    "Woordenboek": in de app dan alleen in het woordenboek en het niveau 🌍 Alles, niet in de lessen en niet vooraf gedownload.
  * 🔀 Meer gebaren voor één woord (eigenaar 2026-12-29: "banaan, blij en maken hebben 2 varianten"): zie variantItem.
  * De laptop blijft staan: opnames die nog niet nagekeken of verstuurd zijn, staan in IndexedDB en blijven na sluiten bewaard.
*/

// ---------------------------------------------------------------- bewaren op deze laptop
const LOKAAL = { over: 'signbattle-opnemen-over', duur: 'signbattle-opnemen-duur', homey: 'signbattle-opnemen-homey' };
let over = new Set(lees(LOKAAL.over, []));          // filmnummers die je oversloeg
let eigenDuur = lees(LOKAAL.duur, {});              // {filmnummer: seconden} zelf bijgesteld
inst = Object.assign({ vb: 1, tempo: 0, piep: true }, inst);
// Het Homey-ID apart: een ander open tabblad met oude instellingen kan het dan niet overschrijven.
inst.homey = lees(LOKAAL.homey, '') || inst.homey || '';
if (inst.homey) bewaar(LOKAAL.homey, inst.homey);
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
let W = [];                                         // [{woord, g, f, niveau, duur, lengte, ook, oms, thema, boek, versie}], van makkelijk naar moeilijk
let G = [];                                         // [{naam, kop, boek, items}] thema's van het leerpad, daarna de blokken van het woordenboek
const BOEK = 'Woordenboek';                         // themanaam waaraan de app deze video's herkent; niet veranderen
let opFilm = new Map();
let opWoord = new Map();                            // norm(woord) → alle filmpjes van dat woord; de eerste is het hoofdgebaar
let stand = new Map();                              // film → 'klaar' | 'half' | 'uit' | 'open'
function maakWoorden() {
  W = []; opFilm = new Map(); G = data.themas.map((t) => ({ naam: t.naam, kop: `${NIVEAU_EMOJI[t.niveau]} ${t.niveau}`, boek: false, items: [] }));
  data.themas.forEach((dt, ti) => {
    const t = G[ti];
    for (const i of dt.w) {
      const [woord, g, f, niveau, duur, lengte, ook, oms] = data.app[i];
      let w = opFilm.get(f);
      if (!w) { w = { woord, g, f, niveau, duur, lengte, ook, oms, thema: ti, boek: false }; opFilm.set(f, w); W.push(w); }
      if (!t.items.includes(w)) t.items.push(w);
    }
  });
  let i = 0;
  for (const [naam, kop, aantal, versie] of data.groepen) {
    const items = data.alles.slice(i, i += aantal).map(([woord, g, f, ook]) =>
      ({ woord, g, f, niveau: 'Expert', duur: 3.5, lengte: 3, ook: ook || [], oms: '', thema: G.length, boek: true, versie: !!versie }));
    items.forEach((w) => { opFilm.set(w.f, w); W.push(w); });
    G.push({ naam, kop, boek: true, items });
  }
  opWoord = new Map();
  for (const w of W) { const n = norm(w.woord); if (opWoord.has(n)) opWoord.get(n).push(w); else opWoord.set(n, [w]); }
}
/**
 * 🔀 Extra gebaar bij een woord. Het hangt aan het hoofdgebaar ([van]) en heeft een volgnummer [nr] (2, 3, …). [vb] = een ander
 * filmpje van hetzelfde woord uit het woordenboek dat als voorbeeld dient en daarna uitgaat; zonder [vb] is er geen voorbeeld.
 * De app leest dit uit het id van de video (SpelVideo.variantVan in Supabase.kt); aan de database is niets veranderd. Niet aanpassen:
 *   xxxxxxxx-xxxx-4xxx-yxxx-5cNNffffffff   extra gebaar NN bij filmpje f
 *   vvvvvvvv-xxxx-4xxx-yxxx-5dNNffffffff   hetzelfde, en hij vervangt filmpje v
 * In de lijsten telt een extra gebaar niet mee. Hier heeft het een nummer onder nul, zodat het nooit een filmnummer is.
 */
function variantItem(van, nr, vb) {
  const f = -(van.f * 256 + nr);
  let w = opFilm.get(f);
  if (!w || (vb && !w.vb)) {
    w = { woord: van.woord, g: vb ? vb.g : 0, f, niveau: van.niveau, duur: vb ? vb.duur : van.duur, lengte: vb ? vb.lengte : 0, ook: vb && vb.ook.length ? vb.ook : van.ook,
      oms: '', thema: van.thema, boek: van.boek, versie: true, van, nr, vb: vb || null };
    opFilm.set(f, w);
  }
  return w;
}
const hex = (n, l) => n.toString(16).padStart(l, '0');
function variantUitId(id) {
  const m = /^([0-9a-f]{8})-.{14}-5([cd])([0-9a-f]{2})([0-9a-f]{8})$/i.exec(id || ''), van = m && opFilm.get(parseInt(m[4], 16));
  if (!van || van.van) return null;
  return variantItem(van, parseInt(m[3], 16), m[2].toLowerCase() === 'd' ? opFilm.get(parseInt(m[1], 16)) : null);
}
/** Het hoofdgebaar waar extra gebaren aan hangen: het filmpje uit de app, anders het eerste in het woordenboek. */
const hoofdVan = (w) => w.van || opWoord.get(norm(w.woord))[0];
let varianten = new Map();                          // hoofdgebaar → Set van extra gebaren met een video
/** Alle extra gebaren van een woord, ook die nog op deze laptop staan of net in de serie zitten. */
const variantenVan = (w) => [...new Set([...(varianten.get(w.f) || []), ...clips.map((c) => opFilm.get(c.film)), ...S.items].filter((x) => x && x.van === w))].sort((a, b) => a.nr - b.nr);
/** Andere filmpjes van dit woord in het woordenboek waar nog geen extra gebaar van gemaakt is. */
const nogInBoek = (w) => opWoord.get(norm(w.woord)).filter((x) => x !== w && !variantenVan(w).some((v) => v.vb === x));
const nieuweVariant = (w, vb) => variantItem(w, Math.max(1, ...variantenVan(w).map((v) => v.nr)) + 1, vb);
const variantNaam = (w) => w.van ? `gebaar ${w.nr}` : '';
/** Adres van het voorbeeld; leeg als er geen is. */
const voorbeeldVan = (w) => w.van ? (w.vb ? film(w.vb.g, w.vb.f) : '') : film(w.g, w.f);
/** Lengte van het voorbeeld is bekend: daarmee de opnameduur schatten (gemeten op de 2.000 filmpjes van de app: 3% komt 0,5 s tekort). */
function meetDuur(w, lengte) {
  if (!w || !(w.boek || w.vb) || w.gemeten || !Number.isFinite(lengte) || lengte <= 0) return;
  w.gemeten = true; w.lengte = Math.round(lengte * 10) / 10;
  w.duur = Math.min(10, Math.max(2, Math.ceil((0.757 * lengte + 1.22) * 2) / 2));
}
// Een opname onthoudt in zijn nummer welk filmpje hij vervangt: van "lopen" zijn er wel 15 versies met hetzelfde woord.
function nieuwId(w) {
  const id = crypto.randomUUID();
  if (!w.van) return id.slice(0, 24) + '5b5b' + hex(w.f, 8);
  return (w.vb ? hex(w.vb.f, 8) : id.slice(0, 8)) + id.slice(8, 24) + (w.vb ? '5d' : '5c') + hex(w.nr, 2) + hex(w.van.f, 8);
}
const filmUitId = (id) => { const m = /-5b5b([0-9a-f]{8})$/i.exec(id || ''), f = m ? parseInt(m[1], 16) : 0; return opFilm.has(f) ? f : 0; };
let eigenOpWoord = new Map(), eigenOpFilm = new Map();
function rekenStand() {
  eigenOpWoord = new Map(); eigenOpFilm = new Map(); varianten = new Map();
  for (const v of eigenVideos) {
    const x = variantUitId(v.id);
    if (x) {                                        // telt niet als het hoofdgebaar; het filmpje dat hij vervangt is er wel mee klaar
      if (!varianten.has(x.van.f)) varianten.set(x.van.f, new Set());
      varianten.get(x.van.f).add(x);
      for (const k of x.vb ? [x.f, x.vb.f] : [x.f]) eigenOpFilm.set(k, [...(eigenOpFilm.get(k) || []), v]);
      continue;
    }
    const f = filmUitId(v.id), m = f ? eigenOpFilm : eigenOpWoord, k = f || norm(v.woord);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(v);
  }
  stand = new Map(W.map((w) => {
    const klaar = eigenVan(w).some((v) => v.iedereen), uit = weg.has(w.f);
    return [w.f, klaar && uit ? 'klaar' : klaar ? 'half' : uit ? 'uit' : 'open'];
  }));
}
const GEEN = [];
const eigenVan = (w) => {
  const f = eigenOpFilm.get(w.f) || GEEN, n = (!w.versie && eigenOpWoord.size && eigenOpWoord.get(norm(w.woord))) || GEEN;
  return f.length && n.length ? f.concat(n) : f.length ? f : n;
};
const inDeel = (w) => w.boek === (inst.deel === 'boek');
const clipVan = (w) => clips.find((c) => c.film === w.f && c.staat !== 'hd');
const isKlaar = (w) => stand.get(w.f) === 'klaar';
const wachtOpBeheer = (w) => !beheerder && !w.versie && ['wacht', 'goed'].includes(mijnStatus.get(norm(w.woord)));
const teDoen = (w) => !isKlaar(w) && stand.get(w.f) !== 'half' && !clipVan(w) && !over.has(w.f) && !wachtOpBeheer(w);
/** 👀 Hoe vaak het filmpje in de app bekeken is (eigenaar 2026-12-26: "zodat we de belangrijkste video's eerst kunnen opnemen"). */
const bekeken = (w) => weergaven['f' + w.f] || 0;
/** Eerst wat nu nergens te zien is (oude al uit, nog geen eigen), dan het meest bekeken, dan de gewone volgorde. */
const volgorde = (l = W.filter(inDeel)) => l.filter(teDoen).sort((a, b) => (stand.get(b.f) === 'uit') - (stand.get(a.f) === 'uit') || bekeken(b) - bekeken(a));
/** Nog een gebaar in het woordenboek voor een woord uit de app: misschien een variant (of een andere betekenis). */
const meerGebaren = (w) => !w.versie && hoofdVan(w) === w && opWoord.get(norm(w.woord)).length > 1;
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
/**
 * 📦 Opslag (eigenaar 2026-12-26). Een opname komt binnen bij Supabase (gratis 1 GB) en gaat, zodra hij voor iedereen is, naar
 * Cloudflare R2 (gratis 10 GB). De kopie bij Supabase blijft nog 14 dagen staan voor telefoons met een oudere app; raakt het
 * daar vol, dan 2 dagen. Er wordt pas gewist als Cloudflare bevestigt dat hij daar precies hetzelfde is aangekomen (grootte en md5).
 */
const OPSLAG_MAX = 1e9, BEWAAR_DAGEN = 14, OPRUIMEN_PER_KEER = 300;
let opslag = 0, bijCloudflare = null, opruimBezig = false;
async function meetOpslag() {
  if (!beheerder || !eigenVideos.length || opruimBezig) return;
  opruimBezig = true;
  try {
    fetch(VIDEOS + '/stand', { headers: { apikey: SLEUTEL } }).then((r) => r.json()).then((s) => { bijCloudflare = s; if (!$('thuis').classList.contains('verborgen')) tekenMeldingen(); }).catch(() => {});
    const er = [];
    for (let n = 0; ; n += 1000) {
      const l = await api('POST', '/storage/v1/object/list/videos', JSON.stringify({ prefix: sessie.user.id, limit: 1000, offset: n })) || [];
      er.push(...l); if (l.length < 1000) break;
    }
    const maat = (x) => (x.metadata && x.metadata.size) || 0;
    opslag = er.reduce((s, x) => s + maat(x), 0);
    const dagen = opslag > 0.6 * OPSLAG_MAX ? 2 : BEWAAR_DAGEN, openbaar = new Set(eigenVideos.filter((v) => v.iedereen).map((v) => v.pad));
    const oud = er.filter((x) => maat(x) && openbaar.has(`${sessie.user.id}/${x.name}`) && Date.now() - new Date(x.created_at) > dagen * 86400000).slice(0, OPRUIMEN_PER_KEER);
    for (const x of oud) {
      const pad = `${sessie.user.id}/${x.name}`, r = await fetch(`${VIDEOS}/v/${pad}`, { method: 'HEAD', cache: 'no-store', headers: { apikey: SLEUTEL } });
      if (!r.ok) { if (r.status >= 500) break; continue; }
      const md5 = (t) => (/^"?([0-9a-f]{32})"?$/i.exec(t || '') || [])[1], a = md5(x.metadata.eTag), b = md5(r.headers.get('etag'));
      if (r.headers.get('x-opslag') !== 'r2' || +r.headers.get('content-length') !== maat(x) || (a && b && a !== b)) continue;
      await api('DELETE', `/storage/v1/object/videos/${pad}`); opslag -= maat(x);
    }
    if (!$('thuis').classList.contains('verborgen')) tekenMeldingen();
  } catch (e) { /* volgende keer weer */ } finally { opruimBezig = false; }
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
  const boek = inst.deel === 'boek', deel = W.filter(inDeel), klaar = deel.filter(isKlaar).length, open = volgorde(deel), nu = open;
  keuzes('thDeel', boek ? 'boek' : 'app', (v) => { zetInst('deel', v); tekenThuis(); });
  document.querySelectorAll('#thDeel button').forEach((b) => {
    const l = W.filter((w) => w.boek === (b.dataset.v === 'boek')), k = l.filter(isKlaar).length;
    b.querySelector('span').textContent = verbonden ? `${k.toLocaleString('nl')} van ${l.length.toLocaleString('nl')}` : '';
    b.querySelector('i').style.width = k / l.length * 100 + '%';
  });
  $('thWie').textContent = '👤 ' + sessie.user.email;
  $('thStand').textContent = klaar.toLocaleString('nl');
  $('thTotaal').textContent = `van ${deel.length.toLocaleString('nl')} filmpjes vervangen`;
  $('thMeter').style.width = Math.max(klaar ? 0.6 : 0, klaar / deel.length * 100) + '%';
  $('thRest').textContent = open.length ? `Nog ${open.length.toLocaleString('nl')} woorden, samen ${tijdTekst(tijdVoor(open))} opnemen.` : boek ? '🎉 Alles is opgenomen!' : '🎉 Alles uit de app is opgenomen! Hierna kun je verder met de rest van het woordenboek.';
  if (!verbonden) {   // stand onbekend: niet op goed geluk opnemen
    $('thStand').textContent = '…'; $('thTotaal').textContent = 'Geen verbinding met de server';
    $('thRest').textContent = 'Ik probeer het vanzelf opnieuw.'; $('thVolgende').textContent = ''; $('thLijst').innerHTML = '';
    $('thStart').disabled = true; $('thStartTekst').textContent = 'Even wachten…'; $('thStartTijd').textContent = '';
    tekenLicht(); return tekenMeldingen();
  }
  $('thVolgende').innerHTML = nu.length ? 'Eerst: ' + nu.slice(0, 10).map((w) => `<b>${esc(w.woord)}</b>`).join(', ') + (nu.length > 10 ? ' …' : '') : '';
  $('thStart').disabled = !nu.length;
  $('thStartTekst').textContent = nu.length ? '🎬 Start' : 'Niets meer te doen';
  $('thStartTijd').textContent = nu.length ? 'Gaat door tot je stopt' : '';
  tekenLicht(); tekenMeldingen(); tekenLijst();
}
/** Knoppenrij met één keuze: <div id><button data-v>. */
function keuzes(id, waarde, zet) {
  document.querySelectorAll(`#${id} button`).forEach((b) => { b.classList.toggle('aan', b.dataset.v === String(waarde)); b.onclick = () => { zet(b.dataset.v); b.blur(); }; });
}
function tekenMeldingen() {
  tekenInlog();
  const kijk = clipsIn('nakijken').length, weg_ = clipsIn('uploaden'), fout = weg_.filter((c) => c.fout), hd = clipsIn('hd').length;
  const half = beheerder ? W.filter((w) => stand.get(w.f) === 'half').length : 0;
  $('thMeld').innerHTML = [
    kijk && `<div class="meld zon"><span>👀 <b>${kijk} ${kijk === 1 ? 'opname' : 'opnames'}</b> om na te kijken</span><button class="knop klein" data-m="kijk">Nakijken <kbd>N</kbd></button></div>`,
    weg_.length && !inlogKwijt && `<div class="meld ${fout.length ? 'rood' : ''}"><span>${fout.length ? `❌ <b>${fout.length} nog niet verstuurd.</b> Ze staan veilig op deze laptop en gaan vanzelf opnieuw. <small>${esc(fout[0].fout)}</small>` : `⏳ ${weg_.length} aan het versturen…`}</span>${fout.length ? '<button class="knop klein" data-m="stuur">Nu proberen</button>' : ''}</div>`,
    half && `<div class="meld"><span>🎥 Bij <b>${half} ${half === 1 ? 'woord' : 'woorden'}</b> staat jullie video al voor iedereen, maar het oude filmpje ook nog.</span><button class="knop klein lagune" data-m="half">🙈 Oude uitzetten</button></div>`,
    !hdMap && window.showDirectoryPicker && W.some(isKlaar) && `<div class="meld zon"><span>💾 Kies één keer een map op deze laptop. Daar komt van elke opname een kopie in hoge kwaliteit; die zijn nodig om de video's later klein én scherp in de app te zetten.</span><button class="knop klein" data-m="map">Kies een map</button></div>`,
    hd && `<div class="meld"><span>💾 <b>${hd}</b> ${hd === 1 ? 'kopie wacht' : 'kopieën wachten'} op de map op deze laptop.</span><button class="knop klein lagune" data-m="hd">Nu bewaren</button></div>`,
    opslag > OPSLAG_MAX * 0.85 && `<div class="meld rood"><span>📦 De tijdelijke opslag bij Supabase is voor <b>${Math.round(opslag / OPSLAG_MAX * 100)}%</b> vol. Wat ouder is dan 2 dagen verhuist vanzelf naar Cloudflare; wacht even met heel veel nieuwe opnames.</span></div>`,
    bijCloudflare && bijCloudflare.bytes > bijCloudflare.max * 0.8 && `<div class="meld zon"><span>📦 De gratis opslag bij Cloudflare is voor <b>${Math.round(bijCloudflare.bytes / bijCloudflare.max * 100)}%</b> vol. Er komen nooit vanzelf kosten; als hij vol is, blijven nieuwe video's bij Supabase staan.</span></div>`,
    laatsteFout && `<div class="meld rood"><span>⚠️ ${esc(laatsteFout)}</span><button class="knop wit klein" data-m="oke">Oké</button></div>`,
  ].filter(Boolean).join('');
  tekenEind();
}
$('thMeld').onclick = async (e) => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  b.disabled = true;
  switch (b.dataset.m) {
    case 'kijk': return naarNakijken();
    case 'stuur': clipsIn('uploaden').forEach((c) => { c.fout = ''; }); tekenMeldingen(); return verstuur();
    case 'oke': laatsteFout = ''; return tekenMeldingen();
    case 'map': await $('iMap').onclick(); return tekenMeldingen();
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
  return `<button class="wk ${kl}" data-f="${w.f}">${em ? em + ' ' : ''}${esc(w.woord)}${varianten.has(w.f) ? `<small title="Zoveel gebaren heeft dit woord">🔀 ${varianten.get(w.f).size + 1}</small>` : ''}${bekeken(w) ? `<small title="Zo vaak bekeken in de app">👀 ${nl(bekeken(w))}</small>` : ''}</button>`;
}
const nl = (n) => n.toLocaleString('nl');
const themaStand = (t) => { const k = t.items.filter(isKlaar).length; return { k, n: t.items.length, over: t.items.filter(teDoen).length }; };
const FILTERS = { kijk: (w) => bekeken(w) > 0, doen: (w) => !isKlaar(w), klaar: isKlaar, over: (w) => over.has(w.f) && !isKlaar(w), meer: (w) => varianten.has(w.f) || meerGebaren(w) };
function tekenLijst() {
  const zoek = norm($('thZoek').value);
  keuzes('thFilter', filter, (v) => { filter = v; tekenLijst(); });
  const deel = W.filter(inDeel);
  document.querySelectorAll('#thFilter button').forEach((b) => { const f = FILTERS[b.dataset.v]; b.querySelector('i').textContent = nl(f ? deel.filter(f).length : deel.length); });
  if (zoek || ['klaar', 'over', 'kijk', 'meer'].includes(filter)) {
    const l = (zoek ? W : deel).filter((w) => (!FILTERS[filter] || FILTERS[filter](w)) && (!zoek || norm(w.woord).includes(zoek) || w.ook.some((s) => norm(s).includes(zoek))));
    if (filter === 'kijk') l.sort((a, b) => bekeken(b) - bekeken(a));
    if (zoek) l.sort((a, b) => (norm(b.woord) === zoek) - (norm(a.woord) === zoek) || (norm(b.woord).startsWith(zoek)) - (norm(a.woord).startsWith(zoek)));
    $('thLijst').innerHTML = `<div class="wks">${l.slice(0, 500).map(woordChip).join('') || `<span class="klein">${filter === 'kijk' && !zoek ? 'Nog niets geteld. Zodra er in de app gebaren bekeken worden, staan ze hier.' : 'Niets gevonden.'}</span>`}</div>` +
      (l.length > 500 ? `<p class="klein">… en nog ${nl(l.length - 500)}</p>` : '');
    return;
  }
  const open = new Set([...document.querySelectorAll('#thLijst details[open]')].map((d) => d.dataset.t));
  const gs = G.map((t, ti) => [t, ti]).filter(([t]) => t.boek === (inst.deel === 'boek'));
  $('thLijst').innerHTML = [...new Set(gs.map(([t]) => t.kop))].map((kop) => {
    const ts = gs.filter(([t]) => t.kop === kop);
    const ws = [...new Set(ts.flatMap(([t]) => t.items))];
    const rijen = ts.map(([t, ti]) => {
      const s = themaStand(t);
      if (filter === 'doen' && s.k === s.n) return '';
      return `<details class="thema${s.k === s.n ? ' af' : ''}" data-t="${ti}"${open.has(String(ti)) ? ' open' : ''}><summary><span class="n">${esc(t.naam)}</span>` +
        `<span class="mm"><i style="width:${s.k / s.n * 100}%"></i></span><span class="a">${s.k === s.n ? '✅' : `${s.k}/${s.n}`}</span></summary><div class="wks"></div></details>`;
    }).join('');
    return `<h3 class="wereld">${esc(kop)} <span class="klein">${nl(ws.filter(isKlaar).length)} van ${nl(ws.length)}</span></h3><div class="themas">${rijen}</div>`;
  }).join('');
  document.querySelectorAll('#thLijst details').forEach((d) => { d.ontoggle = () => vulThema(d); if (d.open) vulThema(d); });
}
function vulThema(d) {
  if (!d.open) return;
  const t = G[+d.dataset.t], s = themaStand(t);
  d.querySelector('.wks').innerHTML = (s.over ? `<button class="knop klein groen" data-neem="${d.dataset.t}">🎬 Neem dit ${t.boek ? 'blok' : 'thema'} op (${s.over})</button>` : '') +
    t.items.filter((w) => filter !== 'doen' || !isKlaar(w)).map(woordChip).join('');
}
$('thLijst').onclick = (e) => {
  const n = e.target.closest('[data-neem]'), c = e.target.closest('[data-f]');
  if (n) startSerie(volgorde(G[+n.dataset.neem].items));
  else if (c) toonWoordkaart(opFilm.get(+c.dataset.f));
};
$('thZoek').oninput = tekenLijst;
$('thStart').onclick = () => startSerie(volgorde());
$('wkOud').onloadedmetadata = () => { meetDuur(kaartW, $('wkOud').duration); $('wkDuur').textContent = seconden(duurVan(kaartW)); };
$('thAnder').onclick = () => { toon('wachtrij'); tekenInstellingen(); tekenApp(); tekenRij(); };
$('rijThuis').onclick = naarThuis;

// ---------------------------------------------------------------- woordkaart: één woord bekijken, opnemen, terugzetten
let kaartW = null;
function toonWoordkaart(w) {
  kaartW = w;
  const s = stand.get(w.f), eig = eigenVan(w), v = eig.find((x) => x.iedereen) || eig.find((x) => x.eigen) || eig[0];
  $('wkTitel').textContent = w.woord;
  $('wkInfo').innerHTML = [G[w.thema].naam, G[w.thema].kop, bekeken(w) ? `👀 ${nl(bekeken(w))}× bekeken` : '', w.ook.length ? 'Ook wel: ' + w.ook.join(', ') : '', w.oms].filter(Boolean).map((x) => `<span class="chip">${esc(x)}</span>`).join(' ');
  $('wkOud').src = voorbeeldVan(w); $('wkOudTekst').textContent = weg.has(w.f) ? '🙈 Oude filmpje (staat uit)' : 'Oude filmpje';
  $('wkEigenVak').classList.toggle('verborgen', !v);
  const naam = v ? (v.iedereen ? '🎥 Jullie video' : '🎥 Eigen video (nog niet voor iedereen)') : '';
  $('wkEigenTekst').textContent = naam && '⏳ Laden…';
  if (v) laadEigen(v.pad, $('wkEigen')).then((fout) => { if (kaartW === w) $('wkEigenTekst').textContent = fout ? '⚠️ ' + fout : naam; });
  $('wkDuur').textContent = seconden(duurVan(w));
  $('wkKnoppen').innerHTML = [
    `<button class="knop groen" data-k="neem">🎬 ${s === 'klaar' || v ? 'Opnieuw opnemen' : 'Opnemen'}</button>`,
    v && s !== 'klaar' && beheerder && v.eigen && `<button class="knop lagune" data-k="gebruik">✅ Deze gebruiken, oude uit</button>`,
    weg.has(w.f) && beheerder && '<button class="knop wit" data-k="terug">↩️ Oude filmpje terugzetten</button>',
    s === 'open' && beheerder && !v && '<button class="knop wit" data-k="weg">🙈 Uitzetten zonder eigen video</button>',
    s !== 'klaar' && `<button class="knop wit" data-k="over">${over.has(w.f) ? '↩️ Toch doen' : '⏭ Overslaan'}</button>`,
    '<button class="knop wit" data-k="dicht">Sluiten</button>'].filter(Boolean).join('');
  tekenVarianten(w);
  if (!$('woordkaart').open) $('woordkaart').showModal();
}
/** 🔀 Onder de woordkaart: de extra gebaren van dit woord, wat er nog in het woordenboek staat en een leeg gebaar erbij. */
function tekenVarianten(w) {
  const hoofd = hoofdVan(w), vak = $('wkMeer');
  leegVarianten();
  if (hoofd !== w) {
    vak.innerHTML = `<h3>🔀 Nog een gebaar voor “${esc(w.woord)}”</h3><p class="klein">Is dit een ander gebaar voor hetzelfde woord? Zet het dan bij het hoofdgebaar. In de app veeg je dan tussen de gebaren.</p>` +
      '<div class="knoppen" style="justify-content:flex-start"><button class="knop wit klein" data-v="hoofd">Naar het hoofdgebaar</button></div>';
    return;
  }
  const vs = variantenVan(w), boek = nogInBoek(w);
  const kaart = (kop, uit, knoppen) => `<div class="vr"><video muted loop playsinline autoplay></video><b>${kop}</b>${uit ? `<small>${uit}</small>` : ''}<div class="twee">${knoppen}</div></div>`;
  vak.innerHTML = `<h3>🔀 Meer gebaren voor “${esc(w.woord)}”</h3><p class="klein">Zijn er meer gebaren voor dit woord? Neem ze hier op. In de app veeg je dan tussen de gebaren.</p><div class="vrs">` +
    vs.map((x) => {
      const c = clipVan(x), v = eigenVan(x)[0], st = c ? (c.staat === 'nakijken' ? '👀 Nog nakijken' : '⏳ Wordt verstuurd') : v ? (v.iedereen ? '✅ In de app' : '👑 Nog niet voor iedereen') : 'Nog niet opgenomen';
      return kaart(`Gebaar ${x.nr}`, st, `<button class="knop klein" data-v="neem" data-f="${x.f}">🎬 ${v || c ? 'Opnieuw' : 'Opnemen'}</button>${v && beheerder ? `<button class="knop wit klein" data-v="weg" data-f="${x.f}" title="Uit de app halen">🗑️</button>` : ''}`);
    }).join('') +
    boek.slice(0, 24).map((x) => kaart('In het woordenboek', (x.ook.length ? 'ook: ' + esc(x.ook.slice(0, 3).join(', ')) : '') + (isKlaar(x) ? ' ✅ al los opgenomen' : ''),
      `<button class="knop groen klein" data-v="boek" data-f="${x.f}">➕ Neem op als extra gebaar</button>`)).join('') +
    `</div><div class="knoppen" style="justify-content:flex-start"><button class="knop wit klein" data-v="leeg">➕ Extra gebaar zonder voorbeeld</button></div>`;
  const vids = [...vak.querySelectorAll('video')];
  vs.forEach((x, i) => {
    const c = clipVan(x), v = eigenVan(x)[0];
    if (c) vids[i].src = URL.createObjectURL(c.blob); else if (v) laadEigen(v.pad, vids[i]); else if (voorbeeldVan(x)) vids[i].src = voorbeeldVan(x);
  });
  boek.slice(0, 24).forEach((x, i) => { vids[vs.length + i].src = voorbeeldVan(x); });
}
const leegVarianten = () => { $('wkMeer').querySelectorAll('video').forEach((v) => { if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); }); $('wkMeer').innerHTML = ''; };
$('wkMeer').onclick = async (e) => {
  const b = e.target.closest('[data-v]'), w = kaartW; if (!b) return;
  const x = opFilm.get(+b.dataset.f), neem = (item) => { $('woordkaart').close(); startSerie([item]); };
  switch (b.dataset.v) {
    case 'hoofd': return toonWoordkaart(hoofdVan(w));
    case 'neem': return neem(x);
    case 'boek': return neem(nieuweVariant(w, x));
    case 'leeg': return neem(nieuweVariant(w));
    case 'weg':
      if (!confirm(`Gebaar ${x.nr} van “${w.woord}” uit de app halen?\n\nDe video wordt niet gewist: terugzetten kan in de app bij 🛠️ Beheer › 🙈 Onzichtbaar.`)) return;
      b.disabled = true;
      try {
        for (const v of eigenVan(x)) { await rpc('app_beheer_verberg', { video_id: v.id, naam: v.woord }); eigenVideos = eigenVideos.filter((y) => y !== v); }
        if (x.vb) await zetOudTerug(x.vb);
        rekenStand(); toonWoordkaart(w); tekenThuis();
      } catch (err) { alert('Dat lukte niet: ' + err.message); b.disabled = false; }
  }
};
/** Eigen video afspelen; geeft een uitleg terug als het niet lukt (eigenaar 2026-12-27: niet zomaar een zwart vak). */
async function laadEigen(pad, el) {
  el.removeAttribute('src');
  try {
    el.src = URL.createObjectURL(await haalVideo(pad, eigenVideos.some((v) => v.pad === pad && v.iedereen))); el.play().catch(() => {});
  } catch (e) { return e.uitgelogd ? 'Log opnieuw in om deze video te zien.' : /^40[34]/.test(e.message) ? 'Deze video is er niet meer.' : 'Video laden lukt nu niet. Heb je internet?'; }
}
$('woordkaart').onclose = () => { leegVarianten(); ['wkOud', 'wkEigen'].forEach((id) => { const v = $(id); if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); }); };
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
      if (themasKunnen && !(v.themas || []).length) await rpc('zet_themas', { v: v.id, nieuwe: [themaVoor(w)] });
      v.iedereen = true;
      await zetOudUit(w);
    } else if (actie === 'weg') {            // niet nodig, bv. een naam: oude uit en niet meer vragen
      await zetOudUit(w); zetOver(w, true);
    } else if (actie === 'terug') {
      await zetOudTerug(w); zetOver(w, false); rekenStand();
    }
    toonWoordkaart(w); tekenThuis();
  } catch (err) { alert('Dat lukte niet: ' + err.message); b.disabled = false; }
};
const themaVoor = (w) => w.boek ? BOEK : themaNaam(G[w.thema].naam);
const rpc = (naam, body) => api('POST', '/rest/v1/rpc/' + naam, JSON.stringify(body));
async function zetOudTerug(w) {
  const r = ((await rpc('app_beheer_onzichtbaar', {})) || []).find((x) => Number(x.film) === w.f);
  if (r) await rpc('app_beheer_zichtbaar', { rij: r.id });
  weg.delete(w.f);
}
/** Het oude filmpje uit. Een extra gebaar vervangt alleen zijn voorbeeld uit het woordenboek, nooit het hoofdgebaar. */
async function zetOudUit(w) {
  if (w.van) { if (w.vb) await zetOudUit(w.vb); else rekenStand(); return; }
  if (!weg.has(w.f)) { await rpc('app_beheer_verberg', { film_id: w.f, gloss_id: w.g, naam: w.woord }); weg.add(w.f); }
  rekenStand();
}
function zetOver(w, aan) { aan ? over.add(w.f) : over.delete(w.f); bewaar(LOKAAL.over, [...over]); }
function pasDuurAan(w, d) { eigenDuur[w.f] = Math.max(1.5, Math.min(10, duurVan(w) + d)); bewaar(LOKAAL.duur, eigenDuur); }

// ---------------------------------------------------------------- serie: voorbeeld → aftellen → opnemen → zelf beoordelen → volgende
// Eigenaar 2026-12-30: één startknop, de serie gaat door tot je stopt. Na elke opname zie je hem meteen terug, naast het voorbeeld:
// ✅ goed = meteen versturen (beheerder: meteen voor iedereen in de app), 🔁 opnieuw of ⏭ overslaan. Stoppen = hoeveel je er opnam.
const S = { items: [], pos: 0, staat: 'uit', recs: [], timer: 0, stop: 0, beurt: 0, keer: 0, wakker: null, clip: null, goed: 0, over: 0, naPauze: '' };
const HD = document.createElement('canvas'); HD.width = 1280; HD.height = 720;
let hdAan = false;
const nuW = () => S.items[S.pos];

async function startSerie(items) {
  if (!items.length || S.staat !== 'uit') return;
  if (!MIME) { alert('Deze browser kan geen mp4 opnemen. Gebruik de nieuwste Edge of Chrome.'); return; }
  Object.assign(S, { items: items.slice(), pos: 0, staat: 'laden', clip: null, goed: 0, over: 0, naPauze: '', extra: null, af: null });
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
  const src = voorbeeldVan(w); if (!src) return;
  if (v.dataset.f === String(w.f) && v.getAttribute('src')) return;
  v.dataset.f = w.f; v.dataset.mis = ''; v.src = src; v.load();
}
srVideos.forEach((v) => {
  v.onended = () => {
    if (v !== S.video) return;
    if (S.staat === 'kijken') { v.currentTime = 0; v.play().catch(() => {}); return; }   // naast je opname: in een lus
    if (S.staat !== 'voorbeeld') return;
    if (inst.vb && ++S.keer >= inst.vb) aftellen(); else { v.currentTime = 0; v.play().catch(() => {}); }
  };
  v.onloadedmetadata = () => { meetDuur(opFilm.get(+v.dataset.f), v.duration); if (S.staat === 'voorbeeld' && v === S.video) tekenSerie(); };
  v.onerror = () => { v.dataset.mis = '1'; if (S.staat === 'voorbeeld' && v === S.video) tekenSerie(); };
});
const stilTerug = () => $('srTerugVideo').pause();
function voorbeeld() {
  stopTimers(); stilTerug();
  const w = nuW();
  if (!w) return eindeSerie();
  if (!voorbeeldVan(w)) return zonderVoorbeeld();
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
/** 🔀 Extra gebaar dat niet in het woordenboek staat: even lezen welk woord het is, dan vanzelf aftellen. */
function zonderVoorbeeld() {
  S.video?.pause(); S.video = null; S.keer = 0; S.staat = 'voorbeeld';
  srVideos.forEach((x) => x.classList.add('verborgen'));
  const straks = S.items[S.pos + 1]; if (straks) laadVoorbeeld(srVideos[0], straks);
  if (inst.vb) S.timer = setTimeout(aftellen, 2500);
  sein(''); tekenSerie();
}
/**
 * 🔀 Nog een gebaar voor dit woord (toets V). Bij het terugkijken: deze is goed, en het andere gebaar komt meteen hierna.
 * Staat er precies één ander gebaar in het woordenboek, dan is dat het voorbeeld; klopt dat niet, dan nog een keer V = zonder voorbeeld.
 */
function extraGebaar() {
  const w = nuW(); if (!w) return;
  if (w.van && w.vb && S.staat === 'voorbeeld' && !eigenVan(w).length) {
    opFilm.delete(w.f); S.items.splice(S.pos, 1); S.items.splice(S.pos, 0, nieuweVariant(w.van)); return voorbeeld();
  }
  const hoofd = hoofdVan(w), boek = nogInBoek(hoofd).filter((x) => x !== w && !isKlaar(x));
  const x = nieuweVariant(hoofd, boek.length === 1 ? boek[0] : null);
  S.items.splice(S.pos + 1, 0, x); S.extra = x;
  if (S.staat === 'kijken') keurGoed(); else tekenSerie();
}
function stopTimers() {
  clearTimeout(S.timer); clearTimeout(S.stop); S.beurt++;
  S.recs.forEach((r) => { r.onstop = r.onstart = null; if (r.state !== 'inactive') r.stop(); }); S.recs = [];
}
function aftellen() {
  stopTimers(); stilTerug(); S.video?.pause();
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
  const w = nuW(), duur = Math.round((Date.now() - S.begin) / 100) / 10, beurt = S.beurt;
  S.staat = 'klaar'; sein('klaar'); if (inst.piep) piep(440, 160); tekenSerie();
  const af = S.klaarmaken(); S.recs.forEach((r) => r.stop()); S.recs = [];
  S.af = af.then(([blob, hd]) => {
    clips.filter((c) => c.film === w.f && c.staat === 'nakijken').forEach(wisClip);   // nieuwe poging vervangt de vorige
    const c = { id: nieuwId(w), film: w.f, ...(w.van ? { van: w.van.f, nr: w.nr, vb: w.vb ? w.vb.f : 0 } : {}), blob, hd, staat: 'nakijken', tijd: Date.now(), duur };
    clips.push(c); bewaarClip(c); zetOver(w, false);
    if (beurt === S.beurt && S.staat === 'klaar') kijken(c);
    else if (S.staat === 'pauze' && nuW() === w) S.clip = c;   // na de pauze eerst deze beoordelen
    else if (S.staat !== 'uit') wisClip(c);                     // je nam hem al opnieuw op, of sloeg het woord over
    // Gestopt voordat hij binnen was: dan blijft hij op deze laptop staan om na te kijken.
  });
}
/** 👀 De opname groot terugkijken, in een lus naast het voorbeeld. Daarna zelf kiezen: goed, opnieuw of overslaan. */
function kijken(c) {
  stopTimers(); S.clip = c; S.naPauze = ''; S.staat = 'kijken';
  const v = $('srTerugVideo'); URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(c.blob);
  v.playbackRate = v.defaultPlaybackRate = slomo ? 0.5 : 1; v.play().catch(() => {});
  if (S.video) { S.video.currentTime = 0; S.video.play().catch(() => {}); }
  tekenSerie();
}
/** De opname die je bekijkt weggooien (opnieuw of overslaan). */
function gooiClip() { if (S.clip) wisClip(S.clip); S.clip = null; stilTerug(); }
/** ✅ Goed: meteen versturen en door naar het volgende woord. Lukt versturen niet, dan blijft hij op deze laptop en gaat hij vanzelf opnieuw. */
function keurGoed() {
  const c = S.clip; if (!c) return;
  S.clip = null; S.goed++; stilTerug();
  c.staat = 'uploaden'; ['mis', 'prul', 'bron', 'hdBron', 'snede'].forEach((k) => delete c[k]); bewaarClip(c);
  verstuur();
  S.pos++; voorbeeld();
}
/** ⏭ Dit woord overslaan (de opname, als die er al is, gaat weg). Het woord komt bij "Overgeslagen" op het beginscherm. */
function overslaan() {
  const w = nuW(); if (!w) return;
  gooiClip(); if (!w.van) zetOver(w, true); S.over++;
  S.items.splice(S.pos, 1); voorbeeld();
}
async function eindeSerie() { await S.af; stopSerie(true); }
function pauze() {
  if (['uit', 'laden', 'pauze'].includes(S.staat)) return;
  S.naPauze = ['kijken', 'klaar'].includes(S.staat) ? 'kijken' : '';   // die opname is nog niet beoordeeld
  stopTimers(); S.video?.pause(); stilTerug(); S.staat = 'pauze'; sein(''); tekenSerie();
}
function naPauze() {
  if (S.naPauze === 'kijken' && S.clip) return kijken(S.clip);
  if (S.naPauze === 'kijken' && S.af) return void S.af.then(() => { if (S.staat === 'pauze') S.clip ? kijken(S.clip) : voorbeeld(); });
  voorbeeld();
}
function stopSerie(eind) {
  const goed = S.goed, over = S.over;
  stopTimers(); S.staat = 'uit'; S.clip = null; sein(''); stopCamera(); lichtStraksUit(); zicht = camDoek; hdAan = false;
  srVideos.forEach((v) => { v.pause(); v.removeAttribute('src'); v.dataset.f = ''; v.load(); }); S.video = null;
  const tv = $('srTerugVideo'); URL.revokeObjectURL(tv.src); tv.removeAttribute('src'); tv.load();
  S.wakker?.release().catch(() => {}); S.wakker = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  naarThuis();
  if (eind) toonEind(goed, over);
}
function doeSerie(act) {
  const s = S.staat;
  switch (act) {
    case 'door':      // spatie of Enter: de volgende stap
      if (s === 'voorbeeld') aftellen(); else if (s === 'opname') opnameKlaar(); else if (s === 'kijken') keurGoed(); else if (s === 'pauze') naPauze(); break;
    case 'terug':     // ← of PageUp (presentatieklikker): opnieuw opnemen; bij het voorbeeld nog een keer kijken
      doeSerie(['kijken', 'opname', 'klaar'].includes(s) ? 'opnieuw' : 'nogeens'); break;
    case 'opnieuw':
      if (s === 'kijken' || (s === 'pauze' && S.clip)) { gooiClip(); aftellen(); } else if (['aftellen', 'opname', 'klaar'].includes(s)) aftellen();
      break;
    case 'over': if (['voorbeeld', 'aftellen', 'pauze', 'kijken'].includes(s)) overslaan(); break;
    case 'snij': {    // de opname die je terugkijkt bijsnijden
      const c = s === 'kijken' && S.clip;
      if (c) openSnijden(c, nuW().woord, () => { bewaarClip(c); if (S.clip === c && S.staat === 'kijken') { const v = $('srTerugVideo'); URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(c.blob); v.play().catch(() => {}); } });
      break;
    }
    case 'extra': if (['voorbeeld', 'aftellen', 'kijken'].includes(s)) extraGebaar(); break;
    case 'nogeens':
      if (s === 'aftellen') voorbeeld(); else if (s === 'pauze') naPauze();
      else if (['voorbeeld', 'kijken'].includes(s) && S.video) { S.keer = 0; S.video.currentTime = 0; S.video.play().catch(() => {}); }
      break;
    case 'pauze': pauze(); break;
    case 'stop': S.af ? S.af.then(() => stopSerie(true)) : stopSerie(true); break;
    case 'korter': case 'langer': if (nuW()) { pasDuurAan(nuW(), act === 'langer' ? 0.5 : -0.5); tekenSerie(); } break;
    case 'traag': slomo = !slomo; $('slomo').classList.toggle('aan', slomo); [...srVideos, $('srTerugVideo')].forEach((v) => { v.playbackRate = v.defaultPlaybackRate = slomo ? 0.5 : 1; }); tekenSerie(); break;
  }
}
function tekenSerie() {
  const w = nuW(), s = S.staat;
  $('serie').dataset.staat = s;
  $('srWoord').textContent = s === 'klaar' ? 'Klaar!' : w ? w.woord : '';
  const extra = S.extra && S.items.indexOf(S.extra) > S.pos ? '🔀 Hierna: nog een gebaar voor dit woord' : '';
  $('srOok').textContent = s === 'klaar' || !w ? '' : w.van ? `🔀 Ander gebaar (${w.nr})${s === 'voorbeeld' ? (w.vb ? ' · V = zonder dit voorbeeld' : ' · geen voorbeeld') : ''}`
    : extra || (w.versie && s !== 'kijken' ? w.ook.slice(0, 3).join(', ') : '');
  $('serie').classList.toggle('leeg', ['voorbeeld', 'kijken'].includes(s) && !!w && !voorbeeldVan(w));
  $('srGetal').textContent = s === 'aftellen' ? S.tel : s === 'klaar' ? '✓' : '';
  $('srZeg').textContent = { laden: 'Camera aan…', voorbeeld: w && !voorbeeldVan(w) ? 'Bedenk het andere gebaar' : 'Kijk even', aftellen: 'Zet je klaar', opname: 'Gebaar nu!', klaar: '', kijken: '👀 Is hij goed?', pauze: '⏸ Pauze' }[s] || '';
  if ($('srAantal').textContent !== String(S.goed)) {   // er is er een bij: even opspringen
    $('srAantal').textContent = S.goed; $('srAantalT').textContent = S.goed === 1 ? 'video opgenomen' : "video's opgenomen";
    if (S.goed) { $('srTeller').classList.remove('erbij'); void $('srTeller').offsetWidth; $('srTeller').classList.add('erbij'); }
  }
  $('srDuur').textContent = w ? seconden(duurVan(w)) : '';
  const mis = s === 'voorbeeld' && S.video?.dataset.mis;
  $('srMis').classList.toggle('verborgen', !mis);
  $('srSlomo').classList.toggle('aan', slomo);
  $('srExtra').classList.toggle('verborgen', s !== 'kijken');
  // Hooguit drie knoppen. W, T, B, V en ↑↓ werken altijd met het toetsenbord.
  $('srKnoppen').innerHTML = ({
    voorbeeld: [['groen', 'door', '⏺ Nu opnemen', 'Spatie'], ['wit', 'over', '⏭ Overslaan', 'S'], ['wit', 'pauze', '⏸ Pauze', 'Esc']],
    aftellen: [['wit', 'nogeens', '👀 Voorbeeld', 'W'], ['wit', 'pauze', '⏸ Pauze', 'Esc']],
    opname: [['groen', 'door', '⏹ Klaar', 'Spatie'], ['wit', 'opnieuw', '🔁 Opnieuw', 'R']],
    kijken: [['groen', 'door', '✅ Goed', 'Enter'], ['wit', 'opnieuw', '🔁 Opnieuw', 'R'], ['wit', 'over', '⏭ Overslaan', 'S']],
    pauze: [['groen', 'door', '▶ Verder', 'Spatie'], ['inkt', 'stop', '🏁 Stoppen', 'Esc']],
  }[s] || []).map(([kl, act, t, k]) => `<button class="knop ${kl}" data-act="${act}">${t}<kbd>${k}</kbd></button>`).join('');
}
$('serie').onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) { b.blur(); doeSerie(b.dataset.act); } };
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) pauze(); });   // Esc sluit eerst volledig scherm
document.addEventListener('visibilitychange', () => { if (document.hidden) pauze(); else if (Date.now() - laatstVers > 120000) versThuis(); });

// ---------------------------------------------------------------- gestopt: hoeveel je opnam
let eind = null;
function toonEind(goed, over) { eind = { goed, over }; tekenEind(); $('eindVenster').showModal(); $('eiDicht').focus(); }
function tekenEind() {
  if (!eind) return;
  const { goed, over } = eind, weg_ = clipsIn('uploaden'), fout = weg_.filter((c) => c.fout).length, kijk = clipsIn('nakijken').length;
  $('eiKop').textContent = goed ? '🎉' : '👋';
  $('eiAantal').textContent = nl(goed);
  $('eiTekst').textContent = goed === 1 ? 'video opgenomen' : "video's opgenomen";
  $('eiMeer').innerHTML = [
    goed && (fout ? `❌ ${fout} nog niet verstuurd. Ze staan veilig op deze laptop en gaan vanzelf opnieuw.`
      : weg_.length ? `⏳ Nog ${weg_.length} aan het versturen…` : beheerder ? '✅ Ze staan in de app.' : '✅ Verstuurd; de beheerder kijkt ze na.'),
    over && `⏭ ${over} overgeslagen`,
    kijk && `👀 ${kijk} ${kijk === 1 ? 'opname wacht' : 'opnames wachten'} nog op je oordeel.`,
  ].filter(Boolean).join('<br>');
  $('eiNakijken').classList.toggle('verborgen', !kijk);
}
$('eiDicht').onclick = () => $('eindVenster').close();
$('eiNakijken').onclick = () => { $('eindVenster').close(); naarNakijken(); };
$('eindVenster').onclose = () => { eind = null; };

// ---------------------------------------------------------------- nakijken: opnames die nog zonder oordeel op deze laptop staan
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
      `<div class="onder"><b>${esc(w.woord)}${w.van ? ` <small>${variantNaam(w)}</small>` : ''}</b><button data-groot="${i}" title="Naast het voorbeeld bekijken">👀</button><button data-snij="${i}" title="Bijsnijden: inzoomen en verschuiven">🔲</button><button data-weg="${i}" title="Deze opname verwijderen (Delete)">🗑️</button></div>` +
      `<div class="opnieuwduur"><span>⏱ <i></i></span><button data-nd="-0.5" title="Korter">−</button><button data-nd="0.5" title="Langer">+</button></div></div>`;
  }).join('');
  $('nkUitleg').textContent = beheerder ? 'Tik op een filmpje dat opnieuw moet, of op 🗑️ om hem weg te gooien. De rest gaat voor iedereen in de app en het oude filmpje gaat uit.'
    : 'Tik op een filmpje dat opnieuw moet, of op 🗑️ om hem weg te gooien. De rest gaat naar de beheerder.';
  scrollTo(0, 0); tekenNakijken();
}
function tekenNakijken() {
  document.querySelectorAll('.nk').forEach((el) => {
    const c = kijkLijst[+el.dataset.i];
    el.classList.toggle('mis', !!c.mis); el.classList.toggle('prul', !!c.prul); el.querySelector('.oordeel').textContent = c.prul ? '🗑️' : c.mis ? '🔁' : '✓';
    el.querySelector('[data-weg]').textContent = c.prul ? '↩️' : '🗑️'; el.querySelector('[data-weg]').title = c.prul ? 'Toch houden' : 'Deze opname verwijderen (Delete)';
    el.querySelector('.opnieuwduur i').textContent = seconden(duurVan(opFilm.get(c.film)));
  });
  const prul = kijkLijst.filter((c) => c.prul).length, mis = kijkLijst.filter((c) => c.mis).length, goed = kijkLijst.length - mis - prul;
  $('nkKlaar').innerHTML = [goed && `✅ ${goed} goed`, mis && `🔁 ${mis} opnieuw opnemen`, prul && `🗑️ ${prul} weg`].filter(Boolean).join(' · ') + '<kbd>Enter</kbd>';
}
/** Tik = opnieuw opnemen, 🗑️ = weggooien (het woord komt terug in de lijst). Kan tot Enter nog terug. */
const keur = (c, wat) => { const aan = !c[wat]; c.mis = c.prul = false; c[wat] = aan; tekenNakijken(); };
$('nkRaster').onclick = (e) => {
  const el = e.target.closest('.nk'); if (!el) return;
  const c = kijkLijst[+el.dataset.i], d = e.target.closest('[data-nd]');
  if (e.target.closest('[data-groot]')) return toonVergelijk(c);
  if (e.target.closest('[data-weg]')) return keur(c, 'prul');
  if (e.target.closest('[data-snij]')) return openSnijden(c, opFilm.get(c.film).woord, (klaar) => klaar.forEach((x) => {
    const i = kijkLijst.indexOf(x); bewaarClip(x); if (i < 0) return;
    URL.revokeObjectURL(kijkUrls[i]); kijkUrls[i] = URL.createObjectURL(x.blob); document.querySelector(`.nk[data-i="${i}"] video`).src = kijkUrls[i];
  }), kijkLijst.filter((x) => x !== c && !x.prul && !x.mis));
  if (!d) return keur(c, 'mis');
  pasDuurAan(opFilm.get(c.film), +d.dataset.nd); tekenNakijken();
};
function toonVergelijk(c) {
  const w = opFilm.get(c.film);
  $('vgTitel').textContent = w.woord + (w.van ? ` · ${variantNaam(w)}` : ''); $('vgOud').parentElement.classList.toggle('verborgen', !voorbeeldVan(w));
  if (voorbeeldVan(w)) $('vgOud').src = voorbeeldVan(w); $('vgNieuw').src = kijkUrls[kijkLijst.indexOf(c)];
  $('vergelijk').showModal();
}
$('vergelijk').onclose = () => ['vgOud', 'vgNieuw'].forEach((id) => { $(id).removeAttribute('src'); $(id).load(); });
$('vgDicht').onclick = () => $('vergelijk').close();
$('nkLater').onclick = () => { kijkLijst.filter((c) => c.prul).forEach(wisClip); naarThuis(); };
$('nkKlaar').onclick = async () => {
  const opnieuw = [];
  if (hdMap) await hdToestemming();
  for (const c of kijkLijst) {
    if (c.prul) wisClip(c); else if (c.mis) { opnieuw.push(opFilm.get(c.film)); wisClip(c); } else { c.staat = 'uploaden'; ['mis', 'prul', 'bron', 'hdBron', 'snede'].forEach((k) => delete c[k]); bewaarClip(c); }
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
        if (e.uitgelogd) { if (!$('thuis').classList.contains('verborgen')) tekenMeldingen(); break; }   // wacht op opnieuw inloggen
        c.fout = /Failed to fetch|NetworkError/i.test(e.message) ? 'Geen internet?' : e.message;
        bewaarClip(c); console.error(e);
      }
      rekenStand();
      if (!$('thuis').classList.contains('verborgen')) tekenThuis();
    }
  })().finally(() => { versturen = null; });
}
async function verstuurClip(c) {
  const w = opFilm.get(c.film), pad = `${sessie.user.id}/${c.id}.mp4`, themas = themasKunnen ? [themaVoor(w)] : [];
  const vorige = eigenVan(w).filter((v) => v.iedereen && v.id !== c.id);
  await eenKeer(api('POST', `/storage/v1/object/videos/${pad}`, c.blob, 'video/mp4'));
  await eenKeer(api('POST', '/rest/v1/videos', JSON.stringify(Object.assign({ id: c.id, woord: w.woord, pad, synoniemen: w.ook, omschrijving: w.oms || null, niveau: w.niveau },
    themasKunnen ? { themas } : {})), 'application/json', { Prefer: 'return=minimal' }));
  await rpc('vraag_iedereen', { v: c.id });
  if (beheerder) {
    await rpc('beoordeel', { v: c.id, goed: true });
    fetch(`${VIDEOS}/v/${pad}`, { method: 'HEAD', headers: { apikey: SLEUTEL } }).catch(() => {});   // meteen naar Cloudflare; anders bij de eerste kijker
    await zetOudUit(w);
    // Opnieuw opgenomen: de vorige eigen video ook uit (niet gewist), anders staan ze er allebei.
    for (const v of vorige) { await rpc('app_beheer_verberg', { video_id: v.id, naam: v.woord }); eigenVideos = eigenVideos.filter((x) => x !== v); }
  } else if (!w.van) mijnStatus.set(norm(w.woord), 'wacht');
  if (!eigenVideos.some((v) => v.id === c.id)) eigenVideos.push({ id: c.id, woord: w.woord, pad, synoniemen: w.ook, themas, eigen: true, iedereen: beheerder });
  opgenomen.add(norm(w.woord));
  if (c.hd && !await schrijfHd(c)) { c.staat = 'hd'; delete c.blob; await bewaarClip(c); } else await wisClip(c);
}
function herkans() { if (!sessie || !verbonden || inlogKwijt) return; clipsIn('uploaden').forEach((c) => { c.fout = ''; }); verstuur(); }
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
    const map = await hdMap.getDirectoryHandle(w.boek ? BOEK : veilig(themaVoor(w)), { create: true });
    const f = await (await map.getFileHandle(`${veilig(w.woord)} (${w.van ? `${w.van.f} gebaar ${w.nr}` : w.f}).mp4`, { create: true })).createWritable();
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
const homeyTekst = (t, goed) => { $('iHomeyFout').textContent = t; $('iHomeyFout').classList.toggle('goed', !!goed); };
function openInst() {
  inst.homey = lees(LOKAAL.homey, '');
  tekenInst2(); vulCameras(); $('iHomey').value = inst.homey; homeyTekst(inst.homey ? '✓ Onthouden op deze laptop.' : '', true); $('instVenster').showModal();
}
$('thLicht').onchange = (e) => { zetInst('licht', e.target.checked); e.target.blur(); tekenLicht(); if (inst.licht && !inst.homey) { openInst(); $('iHomey').focus(); } };
/** Meteen bij typen of plakken bewaren, niet pas als je het veld verlaat. */
$('iHomey').oninput = $('iHomey').onchange = (e) => {
  const s = $('iHomey').value.trim(), id = homeyId(s);
  homeyTekst(!s ? '' : id ? '✓ Onthouden op deze laptop.' : 'Dit lijkt geen Homey-ID.', !!id);
  if (id || !s) { zetInst('homey', id); bewaar(LOKAAL.homey, id); if (!e || e.type !== 'input') $('iHomey').value = id; }
};
for (const [knop, event] of [['iLichtAan', 'signbattle-aan'], ['iLichtUit', 'signbattle-uit']]) $(knop).onclick = async () => {
  $('iHomey').onchange();
  if (!inst.homey || !homeyId($('iHomey').value)) return homeyTekst($('iHomey').value.trim() ? 'Dit lijkt geen Homey-ID.' : 'Vul eerst je Homey-ID in.');
  try { await lichtSein(event); homeyTekst('✓ Verstuurd. Reageren de lampen niet? Kijk dan de Flow in Homey na.', true); } catch (e) { homeyTekst('Geen verbinding met Homey.'); }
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

// ---------------------------------------------------------------- toetsen (een presentatieklikker werkt ook: PageDown = spatie, PageUp = ←)
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input[type=text],input[type=email],input[type=password],textarea,select') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase(), aan = (id) => !$(id).classList.contains('verborgen');
  if (aan('serie')) {
    const act = { ' ': 'door', enter: 'door', pagedown: 'door', arrowright: 'door', r: 'opnieuw', pageup: 'terug', arrowleft: 'terug', w: 'nogeens', s: 'over', arrowup: 'langer', arrowdown: 'korter', t: 'traag', b: 'snij', v: 'extra',
      p: 'pauze', escape: S.staat === 'pauze' ? 'stop' : 'pauze' }[k];
    if (act) { e.preventDefault(); if (!e.repeat) doeSerie(act); }
  } else if (aan('nakijken')) {
    const el = document.activeElement.closest?.('.nk'), alle = [...document.querySelectorAll('.nk')], i = alle.indexOf(el);
    if ((k === 'enter' || k === 'pagedown') && !e.repeat) { e.preventDefault(); $('nkKlaar').click(); }
    else if (/^\d$/.test(k) && kijkLijst[(+k + 9) % 10]) { keur(kijkLijst[(+k + 9) % 10], 'mis'); }
    else if (k === 'escape') $('nkLater').click();
    else if (k === ' ' && el) { e.preventDefault(); keur(kijkLijst[i], 'mis'); }
    else if (k === 'delete' && el) keur(kijkLijst[i], 'prul');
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
/** Voor het inloggen: alvast weten hoeveel opnames er nog op deze laptop staan. */
async function laadClips() {
  if (clipsGeladen) return;
  try { clips = await kluisDoe('clips', 'readonly', (s) => s.getAll()); } catch (e) { /* zie startVervangen */ }
}
/** Aangeroepen door verder() zodra je ingelogd bent en de woordenlijst er is. */
async function startVervangen() {
  if (!W.length) maakWoorden();
  if (!clipsGeladen) {
    clipsGeladen = true;
    try {
      clips = await kluisDoe('clips', 'readonly', (s) => s.getAll());
      for (const c of clips) if (c.van && opFilm.has(c.van)) variantItem(opFilm.get(c.van), c.nr, opFilm.get(c.vb));
      clips = clips.filter((c) => opFilm.has(c.film));
      hdMap = (await kluisDoe('dingen', 'readonly', (s) => s.get('hdMap'))) || null;
    } catch (e) { meldFout('Opnames bewaren lukt niet in deze browser (' + e.message + '). Kijk ze meteen na.'); }
    navigator.storage?.persist?.().catch(() => {});
  }
  laatstVers = Date.now(); rekenStand();
  naarThuis(); weerIngelogd(); meetOpslag();
}

