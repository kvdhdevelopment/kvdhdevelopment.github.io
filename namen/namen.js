// Puzzle with your friends' names (docs/website/namen/README.md). Runs entirely in the browser: the names are never sent
// or stored. A shared link carries them after the #, which browsers do not send to the server. Names are only ever
// written with textContent / text nodes, never as HTML.
(() => {
  'use strict';
  const D = JSON.parse(document.getElementById('data').textContent);
  const T = D.t;
  const IDS = ['A', 'B', 'C', 'D', 'E'];
  const MAX = 15;
  const N = 6;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  /** letters of any script, a space, hyphen or apostrophe; at most 15 */
  const schoon = (s) => String(s).normalize('NFC').replace(/[^\p{L}\p{M}' ’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX).trim();
  const klein = (s) => s.toLocaleLowerCase();
  const geldig = (ns) => ns.length === 5 && ns.every((n) => /\p{L}/u.test(n)) && new Set(ns.map(klein)).size === 5;

  let zaak = 0;        // index in D.zaken
  let namen = null;    // names of A..E in this case
  let slachtoffer = '';
  let merk = {};       // id -> short mark on the board
  let gekozen = 'A';
  let plek = {};       // id -> cell
  let kruis = new Set();

  /** the shortest beginning that tells the names apart (at most 3 letters), else letter + number */
  function merken(ns) {
    const uit = {};
    ns.forEach((n, i) => {
      const tekens = [...n];
      let m = '';
      for (let k = 1; k <= 3 && !m; k++) {
        const p = klein(tekens.slice(0, k).join(''));
        if (ns.every((x, j) => j === i || klein([...x].slice(0, k).join('')) !== p)) m = tekens.slice(0, k).join('').trim();
      }
      uit[IDS[i]] = m || `${tekens[0].toLocaleUpperCase()}${i + 1}`;
    });
    uit.V = '†';
    return uit;
  }

  const naam = (id) => (id === 'V' ? slachtoffer : namen[IDS.indexOf(id)]);
  const vul = (s) => s.replace(/\{([A-EV])\}/g, (_, id) => naam(id));
  const badge = (id) => { const b = el('span', `merkje m${id}`, merk[id]); b.setAttribute('aria-hidden', 'true'); return b; };

  function bord(houder, z, knoppen) {
    houder.replaceChildren();
    const img = el('img');
    img.src = z.bord; img.width = 1352; img.height = 1352;
    img.alt = T.bordAlt.replace('{titel}', z.titel);
    houder.append(img);
    const rooster = el('div', 'rooster');
    for (let i = 0; i < N * N; i++) {
      const dicht = z.dicht.includes(i);
      const c = el(knoppen && !dicht ? 'button' : 'div', 'vak');
      if (knoppen && !dicht) { c.type = 'button'; c.addEventListener('click', () => tik(i)); }
      rooster.append(c);
    }
    houder.append(rooster);
    return rooster;
  }

  let rooster;
  function teken() {
    const z = D.zaken[zaak];
    [...rooster.children].forEach((c, i) => {
      if (c.tagName !== 'BUTTON') return;
      const id = Object.keys(plek).find((k) => plek[k] === i);
      c.replaceChildren();
      if (id) c.append(badge(id)); else if (kruis.has(i)) c.append(el('span', 'kruis', '✕'));
      c.setAttribute('aria-label', `${T.vak.replace('{r}', Math.floor(i / N) + 1).replace('{k}', (i % N) + 1)}: ${id ? naam(id) : kruis.has(i) ? T.kruis : T.leeg}`);
    });
    for (const k of $('kiezer').children) k.setAttribute('aria-pressed', String(k.dataset.id === gekozen));
    // the clue of the chosen person next to the board: on a phone the cards are further down
    $('nu').textContent = gekozen === 'X' ? '' : `${naam(gekozen)}: ${gekozen === 'V' ? T.slachtoffer : vul(z.kaart[gekozen])}`;
  }

  function tik(i) {
    $('uitslag').textContent = '';
    const bezet = Object.keys(plek).find((k) => plek[k] === i);
    if (gekozen === 'X') {
      if (bezet) delete plek[bezet]; else if (kruis.has(i)) kruis.delete(i); else kruis.add(i);
    } else if (bezet === gekozen) delete plek[gekozen];
    else { if (bezet) delete plek[bezet]; kruis.delete(i); plek[gekozen] = i; }
    teken();
  }

  function toon(gedeeld) {
    const z = D.zaken[zaak];
    slachtoffer = z.v.find((v) => !namen.some((n) => klein(n) === klein(v)));
    merk = merken(namen); plek = {}; kruis = new Set(); gekozen = 'A';
    $('titel').textContent = z.titel;
    $('niveau').textContent = z.niveau;
    $('intro').textContent = vul(z.intro);
    $('gedeeld').hidden = !gedeeld;
    rooster = bord($('bord'), z, true);
    const kiezer = $('kiezer');
    kiezer.replaceChildren(...[...IDS, 'V', 'X'].map((id) => {
      const b = el('button', 'kies'); b.type = 'button'; b.dataset.id = id;
      if (id === 'X') b.append(el('span', 'kruis', '✕'), el('span', '', T.kruis)); else b.append(badge(id), el('span', '', naam(id)));
      b.addEventListener('click', () => { gekozen = id; teken(); });
      return b;
    }));
    $('kaarten').replaceChildren(...[...IDS, 'V'].map((id) => {
      const li = el('li'); const p = el('p');
      p.append(el('strong', '', `${naam(id)}: `), document.createTextNode(id === 'V' ? T.slachtoffer : vul(z.kaart[id])));
      li.append(badge(id), p); return li;
    }));
    // the solution: on screen only when asked for, on paper always on a page of its own
    const o = bord($('oplbord'), z, false);
    for (const [id, i] of Object.entries(z.plek)) o.children[i].append(badge(id));
    $('dader').textContent = vul(T.dader.replace('{x}', `{${z.dader}}`).replace('{waar}', z.waar));
    $('stappen').replaceChildren(...z.stappen.map((s) => {
      const li = el('li'); li.append(el('strong', '', vul(s.titel)));
      for (const r of s.redenen) li.append(el('span', '', vul(r)));
      return li;
    }));
    $('oplossing').classList.remove('open');
    $('uitslag').textContent = ''; $('deelmelding').textContent = '';
    $('puzzel').hidden = false;
    teken();
    $('puzzel').scrollIntoView();
  }

  const link = () => `${location.origin}${location.pathname}#${[zaak + 1, ...namen.map(encodeURIComponent)].join('~')}`;

  function uitLink() {
    if (location.hash.length < 2) return false;
    try {
      const [z, ...ns] = location.hash.slice(1).split('~');
      const n = ns.map((x) => schoon(decodeURIComponent(x)));
      if (!/^[1-9]$/.test(z) || !D.zaken[z - 1] || !geldig(n)) return false;
      zaak = z - 1; namen = n; kies(); toon(true);
      return true;
    } catch { return false; }
  }

  const velden = [...document.querySelectorAll('.naam')];
  const kies = () => { const r = document.querySelector(`input[name=zaak][value="${zaak}"]`); if (r) r.checked = true; };

  /** the order you typed the names in says nothing about who did it */
  function hussel(xs) {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  $('formulier').addEventListener('submit', (e) => {
    e.preventDefault();
    velden.forEach((v) => { v.value = schoon(v.value); });
    const ns = velden.map((v) => v.value);
    const leeg = velden.find((v) => !/\p{L}/u.test(v.value));
    if (leeg) { $('fout').textContent = T.vijf; leeg.focus(); return; }
    if (!geldig(ns)) { $('fout').textContent = T.verschillend; return; }
    $('fout').textContent = '';
    zaak = Number(document.querySelector('input[name=zaak]:checked').value);
    namen = hussel(ns);
    toon(false);
  });
  $('ander').addEventListener('click', () => { zaak = (zaak + 1) % D.zaken.length; namen = hussel(namen); kies(); toon(false); });
  $('namen').addEventListener('click', () => { $('formulier').scrollIntoView(); velden[0].focus({ preventScroll: true }); });
  $('print').addEventListener('click', () => window.print());
  $('controleer').addEventListener('click', () => {
    const z = D.zaken[zaak];
    const alle = [...IDS, 'V'];
    $('uitslag').textContent = alle.some((id) => plek[id] === undefined) ? T.nogniet
      : alle.every((id) => plek[id] === z.plek[id]) ? vul(T.goed.replace('{x}', `{${z.dader}}`)) : T.fout;
  });
  $('toonopl').addEventListener('click', () => { $('oplossing').classList.add('open'); $('oplossing').scrollIntoView(); });
  $('deel').addEventListener('click', async () => {
    const url = link();
    if (navigator.share) {
      try { await navigator.share({ text: T.deeltekst, url }); } catch { /* cancelled */ }
      return;
    }
    try { await navigator.clipboard.writeText(url); $('deelmelding').textContent = T.gekopieerd; } catch { $('deelmelding').textContent = url; }
  });
  window.addEventListener('hashchange', uitLink);
  uitLink();
})();
