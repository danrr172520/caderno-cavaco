{
const KEY = 'caderno-cavaco-v1';
const app = document.getElementById('app'), sheet = document.getElementById('sheet'), toastEl = document.getElementById('toast');
const framed = window.self !== window.top; // página de teste dentro do Claude: sem download nem leitura da área de transferência
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = (v, d, lo, hi) => Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : d;
const byTitle = (a, b) => a.title.localeCompare(b.title, 'pt-BR');
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const SAMPLE = { id: 'exemplo', title: 'Samba no quintal (exemplo)', artist: 'Música inventada para teste', key: 'C', steps: 0, speed: 3, text:
`Intro: C  A7  Dm  G7  C  G7

[Primeira parte]
C             A7            Dm
Chegou a família, abriu o portão
       G7                     C
Tem pandeiro na mesa e arroz no fogão
C7                 F
A tia puxou a cadeira
      F#°              C/G
E o primo afinou o cavaco
   A7           Dm
Deixa a panela no fogo
     G7              C    C7
Que o samba já vem no compasso

[Refrão]
F           G7       Em7
Roda, roda, roda no quintal
A7             Dm7
Quem não sabe a letra
G7              C7M   C7
Bate palma no final
F           G7       Em7
Roda, roda, até clarear
A7          Dm7      G7       C
Domingo é da gente, deixa o povo cantar

Final: Dm7 | G7 | C6/9` };

let store, saved = true;
const fresh = () => ({ songs: [SAMPLE], sets: [{ id: 'churrasco', name: 'Churrasco da família', items: ['exemplo'] }], prefs: {} });
function normalize(d) {
  if (!d || !Array.isArray(d.songs)) return null;
  const id = v => typeof v === 'string' && /^[a-z0-9]+$/i.test(v) ? v : uid();
  const songs = d.songs.filter(s => s && typeof s.text === 'string').map(s => ({ id: id(s.id), title: String(s.title || 'Sem título'), artist: String(s.artist || ''),
    key: Music.parseKey(String(s.key || '')) ? String(s.key) : '', steps: num(s.steps, 0, -11, 11), speed: num(s.speed, 3, 1, 10), text: s.text }));
  const sets = (Array.isArray(d.sets) ? d.sets : []).filter(Boolean).map(s => ({ id: id(s.id), name: String(s.name || 'Repertório'),
    items: (Array.isArray(s.items) ? s.items : []).filter(i => songs.some(x => x.id === i)) }));
  return { songs, sets, prefs: d.prefs && typeof d.prefs === 'object' ? d.prefs : {} };
}
let corrupt = false;
try {
  const raw = localStorage.getItem(KEY);
  if (raw) { try { store = normalize(JSON.parse(raw)); } catch {} if (!store) { corrupt = true; localStorage.setItem(KEY + '-recuperar', raw); } }
} catch { saved = false; }
store ||= fresh();
store.prefs.shape = store.prefs.shape && typeof store.prefs.shape === 'object' ? store.prefs.shape : {};
store.prefs.fs = num(store.prefs.fs, 20, 14, 40);
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); saved = true; return true; }
  catch { saved = false; toast('Não consegui salvar neste aparelho. Faça um backup.'); return false; }
}
const song = id => store.songs.find(s => s.id === id), setOf = id => store.sets.find(s => s.id === id);

// ---------- ajudantes de tela ----------
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
const btn = (label, onclick, cls = '', aria) => h('button', { type: 'button', className: cls, onclick, 'aria-label': aria }, label);
let toastT; function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 3200); }
let lastFocus;
function openSheet(title, ...kids) {
  lastFocus = document.activeElement;
  sheet.replaceChildren(h('div', { className: 'panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabIndex: -1 }, h('h2', {}, title), ...kids));
  sheet.hidden = false; sheet.firstChild.focus({ preventScroll: true });
}
function closeSheet() { sheet.hidden = true; sheet.replaceChildren(); lastFocus?.isConnected && lastFocus.focus({ preventScroll: true }); }
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
const confirmSheet = (title, text, action, fn) => openSheet(title, h('p', {}, text), h('div', { className: 'two' }, btn('Cancelar', closeSheet, 'sec'), btn(action, () => { closeSheet(); fn(); }, 'cta')));
function askName(title, value, fn) {
  const i = h('input', { className: 'f', id: 'nome-repertorio', value, placeholder: 'Ex.: Aniversário da vó', 'aria-label': 'Nome do repertório' });
  openSheet(title, h('form', { onsubmit: e => { e.preventDefault(); const v = i.value.trim(); if (v) { closeSheet(); fn(v); } } }, i, h('button', { type: 'submit', className: 'cta full' }, 'Salvar')));
  i.focus();
}
const go = hash => { if (location.hash === '#' + hash) render(); else location.hash = hash; };
const baseKey = s => Music.parseKey(s.key) || Music.detectKey(Music.chordsOf(Music.parseSong(s.text)));
function currentKey(s) { const k = baseKey(s); return k && { pc: Music.mod(k.pc + s.steps), minor: k.minor }; }
const keyLabel = s => { const k = currentKey(s); return k ? (s.steps ? Music.keyName(k) : (s.key || Music.keyName(k))) : '–'; };

// ---------- lista ----------
let query = '';
function songRow(s, href, extra = []) {
  return h('div', { className: 'row' }, h('button', { className: 'open', type: 'button', onclick: () => go(href) }, h('b', {}, s.title), s.artist && h('small', {}, s.artist)),
    h('span', { className: 'tom' }, keyLabel(s)), ...extra);
}
function header(tab) {
  return [h('div', { className: 'bar' }, h('h1', { className: 'grow' }, 'Caderno de cavaco'), btn('Ajustes', settings)),
    h('nav', { className: 'tabs' }, h('button', { type: 'button', 'aria-current': String(tab === 'm'), onclick: () => go('musicas') }, 'Músicas'),
      h('button', { type: 'button', 'aria-current': String(tab === 'r'), onclick: () => go('repertorios') }, 'Repertórios'))];
}
const warning = () => corrupt ? h('p', { className: 'warn' }, 'Os dados salvos estavam ilegíveis; guardei uma cópia e abri um caderno novo.')
  : !saved && h('p', { className: 'warn' }, 'Este navegador não está guardando os dados. O que você adicionar some ao fechar.');
function viewSongs() {
  const list = h('div');
  const fill = () => {
    const q = fold(query.trim()), r = store.songs.filter(s => !q || fold(s.title + ' ' + s.artist).includes(q)).sort(byTitle);
    list.replaceChildren(...(r.length ? r.map(s => songRow(s, 'm-' + s.id)) : [h('p', { className: 'empty' }, q ? 'Nenhuma música com esse nome.' : 'Copie uma cifra no site e toque em “Adicionar cifra”.')]));
  };
  const search = h('input', { id: 'busca', type: 'search', placeholder: 'Buscar música ou artista', 'aria-label': 'Buscar', value: query, oninput: e => { query = e.target.value; fill(); } });
  fill();
  app.replaceChildren(h('header', { className: 'top' }, ...header('m'), h('div', { style: 'margin:10px 0 4px' }, search)),
    h('main', {}, warning(), list), h('div', { className: 'fab' }, btn('Adicionar cifra', () => go('nova'), 'cta')));
}
function viewSets() {
  const rows = store.sets.map(r => h('div', { className: 'row' }, h('button', { type: 'button', className: 'open', onclick: () => go('r-' + r.id) }, h('b', {}, r.name), h('small', {}, r.items.length === 1 ? '1 música' : r.items.length + ' músicas'))));
  app.replaceChildren(h('header', { className: 'top' }, ...header('r')), h('main', {}, warning(), rows.length ? rows : h('p', { className: 'empty' }, 'Crie uma lista para cada festa e toque na ordem.')),
    h('div', { className: 'fab' }, btn('Novo repertório', () => askName('Novo repertório', '', name => { const r = { id: uid(), name, items: [] }; store.sets.push(r); save(); go('r-' + r.id); }), 'cta')));
}
function viewSet(r) {
  const move = (i, d) => { const [x] = r.items.splice(i, 1); r.items.splice(i + d, 0, x); save(); viewSet(r); };
  const rows = r.items.map((id, i) => songRow(song(id), 'm-' + id + '-r-' + r.id, [
    h('button', { type: 'button', className: 'sq', disabled: i === 0, 'aria-label': 'Subir', onclick: () => move(i, -1) }, '↑'),
    h('button', { type: 'button', className: 'sq', disabled: i === r.items.length - 1, 'aria-label': 'Descer', onclick: () => move(i, 1) }, '↓')]));
  const pick = () => openSheet('Músicas do repertório', ...[...store.songs].sort(byTitle).map(s => h('label', { className: 'pick' }, h('input', { type: 'checkbox', checked: r.items.includes(s.id),
    onchange: e => { r.items = r.items.filter(x => x !== s.id); if (e.target.checked) r.items.push(s.id); save(); } }), s.title)), btn('Pronto', () => { closeSheet(); viewSet(r); }, 'cta full'));
  const more = () => openSheet(r.name, btn('Mudar o nome', () => { closeSheet(); askName('Mudar o nome', r.name, v => { r.name = v; save(); viewSet(r); }); }, 'sec full'),
    btn('Excluir repertório', () => { closeSheet(); confirmSheet('Excluir este repertório?', 'As músicas continuam no caderno.', 'Excluir', () => { store.sets = store.sets.filter(x => x !== r); save(); go('repertorios'); }); }, 'sec full'));
  app.replaceChildren(h('header', { className: 'top' }, h('div', { className: 'bar' }, btn('‹ Voltar', () => go('repertorios')), h('span', { className: 'grow' }), btn('Opções', more)), h('h1', {}, r.name)),
    h('main', {}, rows.length ? rows : h('p', { className: 'empty' }, 'Escolha as músicas desta festa.')), h('div', { className: 'fab' }, btn('Escolher músicas', pick, 'cta')));
}

// ---------- adicionar / editar ----------
let draft = null;
function viewEdit(s) {
  const v = draft && draft.id === (s?.id || '') ? draft : { id: s?.id || '', title: s?.title || '', artist: s?.artist || '', key: s?.key || '', text: s?.text || '' };
  draft = v;
  const f = (name, label, ph) => [h('label', { htmlFor: 'c-' + name }, label), h('input', { className: 'f', id: 'c-' + name, value: v[name], placeholder: ph, autocomplete: 'off', oninput: e => { v[name] = e.target.value; } })];
  const info = h('p', { className: 'note', role: 'status' });
  const check = () => { const c = [...new Set(Music.chordsOf(Music.parseSong(area.value)))]; info.textContent = !area.value.trim() ? '' : c.length ? 'Acordes encontrados: ' + c.join(', ') : 'Ainda não encontrei acordes nesse texto.'; };
  const area = h('textarea', { className: 'f', id: 'c-text', value: v.text, spellcheck: false, autocapitalize: 'off', autocomplete: 'off', placeholder: 'Cole aqui a cifra com os acordes em cima da letra', oninput: () => { v.text = area.value; check(); } });
  area.setAttribute('autocorrect', 'off');
  const paste = !framed && navigator.clipboard?.readText && btn('Colar a cifra copiada', async () => {
    try { const t = await navigator.clipboard.readText(); if (!t.trim()) return toast('Não há texto copiado.'); area.value = area.value.trim() ? area.value + '\n' + t : t; v.text = area.value; check(); }
    catch { toast('Toque e segure no campo e escolha Colar.'); }
  }, 'sec full');
  const submit = () => {
    const raw = Music.clean(area.value);
    if (!raw.trim()) { toast('Cole a cifra antes de salvar.'); return area.focus(); }
    if (!v.title.trim()) { toast('Dê um nome para a música.'); return document.getElementById('c-title').focus(); }
    let key = v.key.trim(); if (key) key = key[0].toUpperCase() + key.slice(1);
    if (key && !Music.parseKey(key)) { toast('Tom não reconhecido. Use C, Gm, Bb…'); return document.getElementById('c-key').focus(); }
    const o = s || { id: uid(), steps: 0, speed: 3 };
    if (s && key !== s.key) o.steps = 0;
    Object.assign(o, { title: v.title.trim(), artist: v.artist.trim(), key: key || Music.findKeyLine(raw), text: Music.dropKeyLine(raw) });
    if (!s) store.songs.push(o);
    if (save()) draft = null;
    location.replace('#m-' + o.id);
  };
  app.replaceChildren(h('header', { className: 'top' }, h('div', { className: 'bar' }, btn('Cancelar', () => { draft = null; go(s ? 'm-' + s.id : 'musicas'); }), h('span', { className: 'grow' }), btn('Salvar', submit)), h('h1', {}, s ? 'Editar cifra' : 'Nova cifra')),
    h('main', {}, f('title', 'Nome da música', 'Como você vai procurar depois'), f('artist', 'Artista (opcional)', ''), f('key', 'Tom original (opcional)', 'Se deixar vazio, eu descubro pelos acordes'),
      h('label', { htmlFor: 'c-text' }, 'Cifra'), area, info, paste, btn('Salvar', submit, 'cta full'), s && btn('Excluir música', () => confirmSheet('Excluir esta música?', 'Ela sai do caderno e dos repertórios.', 'Excluir', () => {
        store.songs = store.songs.filter(x => x !== s); store.sets.forEach(r => { r.items = r.items.filter(i => i !== s.id); }); draft = null; save(); go('musicas'); }), 'sec full')));
  app.querySelectorAll('main .full').forEach(b => { b.style.cssText = 'width:100%;margin-top:12px'; });
  check();
}

// ---------- desenhos ----------
function diagram(frets) {
  const NS = 'http://www.w3.org/2000/svg', el = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; return e; };
  const hi = Math.max(...frets), lo = Math.min(...frets.filter(Boolean), 99), base = hi <= 4 ? 1 : lo, X = 34, Y = 24, W = 27, H = 27;
  const svg = el('svg', { viewBox: '0 0 140 160', role: 'img', 'aria-label': 'Casas, da corda Ré grave à Ré aguda: ' + frets.join(', ') });
  for (let i = 0; i <= 4; i++) svg.append(el('line', { x1: X, x2: X + 3 * W, y1: Y + i * H, y2: Y + i * H, stroke: 'currentColor', 'stroke-width': i === 0 && base === 1 ? 5 : 1.4 }));
  frets.forEach((f, i) => {
    const x = X + i * W; svg.append(el('line', { x1: x, x2: x, y1: Y, y2: Y + 4 * H, stroke: 'currentColor', 'stroke-width': 1.4 }));
    if (f) svg.append(el('circle', { cx: x, cy: Y + (f - base + .5) * H, r: 9.5, style: 'fill:var(--chord)' }));
    else svg.append(el('circle', { cx: x, cy: 11, r: 5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }));
    svg.append(el('text', { x, y: 152, 'text-anchor': 'middle', 'font-size': 14, fill: 'currentColor' }, ['Ré', 'Sol', 'Si', 'Ré'][i]));
  });
  if (base > 1) svg.append(el('text', { x: 20, y: Y + H * .5 + 5, 'text-anchor': 'end', 'font-size': 14, fill: 'currentColor' }, base + 'ª'));
  return svg;
}
function chordCard(name) {
  const list = Music.shapes(name), box = h('div', { className: 'dg' });
  let i = list.findIndex(f => f.join() === store.prefs.shape[name]); if (i < 0) i = 0;
  const draw = () => {
    if (!list.length) return box.replaceChildren(h('h3', {}, name), h('p', { className: 'note' }, 'Sem desenho para este acorde.'));
    const turn = d => { i = (i + d + list.length) % list.length; store.prefs.shape[name] = list[i].join(); save(); draw(); };
    box.replaceChildren(h('h3', {}, name), diagram(list[i]), h('div', { className: 'step' }, btn('‹', () => turn(-1), '', 'Posição anterior de ' + name), h('span', {}, (i + 1) + ' de ' + list.length), btn('›', () => turn(1), '', 'Próxima posição de ' + name)));
  };
  draw(); return box;
}

// ---------- tocar ----------
let stopSong = () => {}, lock = null, wantLock = false;
async function keepAwake(on) {
  wantLock = on;
  try {
    if (on && !lock && document.visibilityState === 'visible') { const l = await navigator.wakeLock.request('screen'); if (!wantLock) return l.release(); lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); }
    if (!on && lock) { const l = lock; lock = null; await l.release(); }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantLock) keepAwake(true); });

function pairLine(l, chord) {
  const cs = l.toks, end = Math.max(...cs.map(c => c.at + 1)), text = l.text.padEnd(end), cuts = new Set(cs.map(c => c.at)), out = [];
  for (const m of text.matchAll(/\S+|\s+/g)) {
    const s = m.index, e = s + m[0].length, pts = [s]; for (let p = s + 1; p < e; p++) if (cuts.has(p)) pts.push(p); pts.push(e);
    const segs = pts.slice(0, -1).map((p, i) => { const c = cs.find(x => x.at === p); return h('span', { className: 'seg' }, h('span', { className: 'c' }, c && (c.chord ? chord(c.t) : c.t)), h('span', {}, text.slice(p, pts[i + 1]))); });
    out.push(h('span', { className: 'w' }, segs));
  }
  return h('div', { className: 'pair' }, out);
}
function viewSong(s, r) {
  const main = h('main'), body = h('div', { className: 'sheet-music' }), parsed = Music.parseSong(s.text);
  main.append(body);
  let names = [];
  const keyB = h('b'), title = h('small'), spB = h('b');
  const draw = () => {
    const k = currentKey(s), flats = !!k && Music.usesFlats(k), tr = n => Music.transpose(n, s.steps, flats);
    names = [...new Set(Music.chordsOf(parsed).map(tr))];
    const chord = n => { const t = tr(n); return h('span', { className: 'ch', role: 'button', tabIndex: 0, onclick: () => showChords([t]), onkeydown: e => { if (e.key === 'Enter') showChords([t]); } }, t); };
    body.replaceChildren(...parsed.map(l => l.k === 'gap' ? h('div', { className: 'gap' }) : l.k === 'label' ? h('div', { className: 'lab' }, l.text) : l.k === 'tab' ? h('pre', { className: 'tab' }, l.text)
      : l.k === 'lyric' ? h('div', { className: 'ly' }, l.text) : l.k === 'chords' ? h('div', { className: 'chords' }, l.toks.map(t => t.chord ? chord(t.t) : h('i', {}, t.t))) : pairLine(l, chord)));
    if (s.steps && parsed.some(l => l.k === 'tab')) body.prepend(h('p', { className: 'warn' }, 'As tablaturas desta cifra continuam no tom original.'));
    keyB.textContent = keyLabel(s);
    title.textContent = [s.artist, s.steps && 'mudado ' + (s.steps > 0 ? '+' : '−') + Math.abs(s.steps)].filter(Boolean).join(', ');
    spB.textContent = s.speed; body.style.setProperty('--fs', store.prefs.fs + 'px');
  };
  const showChords = list => openSheet(list.length === 1 ? 'Acorde' : 'Acordes da música', list.length ? h('div', { className: 'grid' }, list.map(chordCard)) : h('p', {}, 'Não encontrei acordes nesta cifra.'), btn('Fechar', closeSheet, 'sec full'));
  const tone = d => { s.steps = d === 0 ? 0 : (s.steps + d) % 12; save(); draw(); };
  const zoom = d => { store.prefs.fs = Math.min(40, Math.max(14, store.prefs.fs + d)); save(); draw(); };
  const speed = d => { s.speed = Math.min(10, Math.max(1, s.speed + d)); save(); spB.textContent = s.speed; };

  let on = false, raf = 0, pos = 0, last = 0, touching = false, holdUntil = 0;
  const ICON = { false: 'M8 5v14l11-7z', true: 'M7 5h4v14H7zM13 5h4v14h-4z' };
  const play = btn('', () => setPlay(!on), 'play', 'Rolagem automática');
  const paint = () => { play.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${ICON[on]}"/></svg>`; play.setAttribute('aria-pressed', String(on)); };
  const tick = t => {
    if (!on) return;
    const dt = Math.min(100, t - last); last = t;
    if (touching || t < holdUntil || !sheet.hidden) pos = main.scrollTop;
    else {
      if (Math.abs(main.scrollTop - pos) > 3) pos = main.scrollTop;
      pos += dt / 1000 * (4 + s.speed * 5) * store.prefs.fs / 20; main.scrollTop = pos;
      if (pos >= main.scrollHeight - main.clientHeight - 1) return setPlay(false);
    }
    raf = requestAnimationFrame(tick);
  };
  function setPlay(v) {
    on = v; cancelAnimationFrame(raf); paint();
    if (on) { if (main.scrollTop >= main.scrollHeight - main.clientHeight - 2) main.scrollTop = 0; pos = main.scrollTop; last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  main.addEventListener('touchstart', () => { touching = true; }, { passive: true });
  for (const n of ['touchend', 'touchcancel']) main.addEventListener(n, () => { touching = false; holdUntil = performance.now() + 700; }, { passive: true });

  const i = r ? r.items.indexOf(s.id) : -1, prev = r && song(r.items[i - 1]), next = r && song(r.items[i + 1]);
  const jump = x => location.replace('#m-' + x.id + '-r-' + r.id);
  const more = () => openSheet(s.title, btn('Editar cifra', () => { closeSheet(); go('e-' + s.id); }, 'sec full'), s.steps ? btn('Voltar ao tom original', () => { closeSheet(); tone(0); }, 'sec full') : null,
    h('p', { className: 'note' }, 'Tamanho da letra'), h('div', { className: 'two' }, btn('Menor', () => zoom(-2), 'sec'), btn('Maior', () => zoom(2), 'sec')), btn('Fechar', closeSheet, 'cta full'));
  const step = (a, b, c, d) => h('div', { className: 'step' }, a, h('span', {}, b, c), d);
  app.replaceChildren(h('header', { className: 'top' }, h('div', { className: 'bar' }, btn('‹ Voltar', () => go(r ? 'r-' + r.id : 'musicas')), h('div', { className: 'ttl' }, h('b', {}, s.title), title), btn('Opções', more)),
      r && h('div', { className: 'setnav' }, h('button', { type: 'button', disabled: !prev, onclick: () => jump(prev) }, prev ? '‹ ' + prev.title : 'Início'), h('button', { type: 'button', disabled: !next, onclick: () => jump(next) }, next ? next.title + ' ›' : 'Última música'))),
    main, h('footer', { className: 'dock' }, step(btn('−', () => tone(-1), '', 'Baixar meio tom'), keyB, 'Tom', btn('+', () => tone(1), '', 'Subir meio tom')), play,
      step(btn('−', () => speed(-1), '', 'Rolar mais devagar'), spB, 'Rolar', btn('+', () => speed(1), '', 'Rolar mais rápido')), btn('Acordes', () => showChords(names), 'sec')));
  app.querySelector('.dock .sec').style.cssText = 'padding:0 11px;font-size:15px;background:var(--bg)';
  paint(); draw(); keepAwake(true);
  stopSong = () => { on = false; cancelAnimationFrame(raf); keepAwake(false); stopSong = () => {}; };
}

// ---------- ajustes e backup ----------
function settings() {
  const data = () => JSON.stringify({ app: 'caderno-cavaco', ...store }, null, 1);
  const file = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return new File([data()], `cifras-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`, { type: 'application/json' }); };
  const exportIt = async () => {
    const f = file();
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = h('a', { href: URL.createObjectURL(f), download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
  };
  const input = h('input', { type: 'file', id: 'importar', multiple: true, accept: '.json,.txt,application/json,text/plain', hidden: true, onchange: async () => {
    let n = 0, bad = 0;
    for (const f of input.files) {
      try {
        const t = await f.text();
        if (/\.json$/i.test(f.name) || /^\s*\{/.test(t)) {
          const d = normalize(JSON.parse(t)); if (!d) throw 0;
          for (const s of d.songs) { const old = store.songs.findIndex(x => x.id === s.id); if (old >= 0) store.songs[old] = s; else store.songs.push(s); n++; }
          for (const r of d.sets) { const old = store.sets.findIndex(x => x.id === r.id); if (old >= 0) store.sets[old] = r; else store.sets.push(r); }
        } else if (t.trim()) { const c = Music.clean(t); store.songs.push({ id: uid(), title: f.name.replace(/\.[^.]+$/, ''), artist: '', key: Music.findKeyLine(c), steps: 0, speed: 3, text: Music.dropKeyLine(c) }); n++; }
      } catch { bad++; }
    }
    const ok = !n || save(); closeSheet(); render(); if (ok) toast((n === 1 ? '1 música importada.' : n + ' músicas importadas.') + (bad ? ' Arquivos não lidos: ' + bad + '.' : ''));
  } });
  openSheet('Ajustes', h('p', { className: 'note' }, 'As cifras ficam só neste aparelho. Faça um backup de vez em quando e guarde em Arquivos ou no WhatsApp.'),
    !framed && btn('Fazer backup', exportIt, 'cta full'),
    btn('Copiar backup como texto', async () => { try { await navigator.clipboard.writeText(data()); toast('Backup copiado.'); } catch { toast('Não consegui copiar.'); } }, 'sec full'),
    btn('Importar backup ou arquivos .txt', () => input.click(), 'sec full'), input,
    h('p', { className: 'note' }, 'Aparência'), h('div', { className: 'two' }, ...[['', 'Automática'], ['light', 'Clara'], ['dark', 'Escura']].map(([v, l]) => btn((store.prefs.theme || '') === v ? '✓ ' + l : l, () => { store.prefs.theme = v; save(); theme(); closeSheet(); settings(); }, 'sec'))),
    btn('Fechar', closeSheet, 'sec full'));
  sheet.querySelectorAll('.two .sec').forEach(b => { b.style.cssText = 'padding:0 6px;font-size:15px'; });
}
const hostTheme = document.documentElement.dataset.theme || '';
function theme() { const t = store.prefs.theme || hostTheme; if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

function render() {
  stopSong(); if (!sheet.hidden) closeSheet();
  const p = location.hash.slice(1), m = /^([mer])-([a-z0-9]+)(?:-r-([a-z0-9]+))?$/i.exec(p);
  if (m?.[1] === 'm' && song(m[2])) { const r = m[3] && setOf(m[3]); return viewSong(song(m[2]), r && r.items.includes(m[2]) ? r : null); }
  if (m?.[1] === 'e' && song(m[2])) return viewEdit(song(m[2]));
  if (m?.[1] === 'r' && setOf(m[2])) return viewSet(setOf(m[2]));
  if (p === 'nova') return viewEdit(null);
  if (p === 'repertorios') return viewSets();
  viewSongs();
}
addEventListener('hashchange', render);
const start = d => { if (d?.draft) draft = d.draft; theme(); render(); };
window.claude?.hot?.snapshot?.(() => ({ draft }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
if (!framed) {
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
}
