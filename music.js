// Acordes, tom, desenhos para cavaquinho (D G B D) e leitura da cifra. Sem DOM: dá para testar no Node.
const Music = (() => {
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, LET = 'CDEFGAB';
  const SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const FLAT = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  const TUNING = [2, 7, 11, 2];
  const mod = n => ((n % 12) + 12) % 12;
  const pcOf = n => mod(PC[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0));

  const cache = new Map();
  function parse(name) {
    if (!cache.has(name)) cache.set(name, parse0(name));
    return cache.get(name);
  }
  function parse0(name) {
    let m = /^([A-G])([#b]?)(.*)$/.exec(name.replace(/♯/g, '#').replace(/♭/g, 'b'));
    if (!m) return null;
    const root = m[1] + m[2]; let rest = m[3], bass = '';
    if ((m = /\/([A-G][#b]?)$/.exec(rest))) { bass = m[1]; rest = rest.slice(0, m.index); }
    const suffix = rest;
    let third = 4, fifth = 7, seventh = null, sus = false, dim = false, ext = [], alt5 = false;
    if ((m = /^(min|m(?!aj)|-(?!\d))/.exec(rest))) { third = 3; rest = rest.slice(m[0].length); }
    rest = rest.replace(/[()\/,\s]+/g, ' ').trim();
    const re = /\s*(?:(maj7|M7|7M|7\+(?!\d)|maj|M)|(sus4|sus2|sus)|(dim7?|°7?|º7?)|(ø7?)|(aug|\+(?!\d))|(?:add)?([#b+\-]?)(13|11|10|9|7|6|5|4|2)([+\-]?)(?!\d))/y;
    let i = 0;
    while (i < rest.length) {
      re.lastIndex = i; m = re.exec(rest);
      if (!m) return null;
      i = re.lastIndex;
      if (m[1]) { if (/7/.test(m[1]) || third === 3) seventh = 11; }
      else if (m[2]) { sus = true; ext.push(m[2] === 'sus2' ? 2 : 5); }
      else if (m[3]) { dim = true; third = 3; fifth = 6; seventh = 9; alt5 = true; }
      else if (m[4]) { third = 3; fifth = 6; seventh = 10; alt5 = true; }
      else if (m[5]) { fifth = 8; alt5 = true; }
      else {
        const s = m[6] || m[8], a = /[#+]/.test(s) ? 1 : /[b\-]/.test(s) ? -1 : 0, d = +m[7];
        if (d === 5) { fifth = 7 + a; alt5 = a !== 0; }
        else if (d === 7) seventh = a === 1 ? 11 : 10;
        else if (d === 4) { sus = true; ext.push(5 + a); }
        else ext.push(mod({ 2: 2, 6: 9, 9: 2, 10: 3, 11: 5, 13: 9 }[d] + a));
      }
    }
    const must = [], opt = [];
    if (!sus) must.push(third);
    if (seventh !== null) must.push(seventh);
    if (alt5) must.push(fifth);
    must.push(...ext);
    const power = suffix === '5';
    if (power) { must.length = 0; must.push(7, 0); } else opt.push(0, ...(alt5 ? [] : [fifth]));
    return { root, bass, suffix, dim: dim || /ø/.test(suffix), minor: third === 3,
      must: [...new Set(must)], opt, rootPc: pcOf(root) };
  }

  // Nome do baixo pela letra certa (A/C#, nunca A/Db)
  function bassName(root, pc, table) {
    const step = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 5, 9: 5, 10: 6, 11: 6 }[mod(pc - pcOf(root))];
    if (step) {
      const l = LET[(LET.indexOf(root[0]) + step) % 7], d = mod(pc - PC[l]);
      if (d === 0) return l; if (d === 1) return l + '#'; if (d === 11) return l + 'b';
    }
    return table[pc];
  }
  const usesFlats = key => { // key = {pc, minor}
    const maj = key.minor ? mod(key.pc + 3) : key.pc;
    return [5, 10, 3, 8, 1].includes(maj);
  };
  function transpose(name, steps, flats) {
    const c = parse(name);
    if (!c || !mod(steps)) return name;
    const t = flats && !c.dim ? FLAT : SHARP, root = t[mod(c.rootPc + steps)];
    return root + c.suffix + (c.bass ? '/' + bassName(root, mod(pcOf(c.bass) + steps), t) : '');
  }
  const keyName = k => { const f = usesFlats(k); return (f ? FLAT : SHARP)[k.pc] + (k.minor ? 'm' : ''); };
  const parseKey = s => { const c = s && parse(s.trim()); return c ? { pc: c.rootPc, minor: c.minor } : null; };

  function detectKey(names) {
    const cs = names.map(parse).filter(Boolean);
    if (!cs.length) return null;
    let best = null, top = -1e9;
    for (const minor of [false, true]) for (let pc = 0; pc < 12; pc++) {
      const maj = minor ? [[0,1],[2,0],[3,0],[5,1],[7,0],[7,1],[8,0],[10,0]] : [[0,0],[2,1],[4,1],[5,0],[7,0],[9,1]];
      let s = 0;
      cs.forEach((c, i) => {
        const d = mod(c.rootPc - pc);
        if (maj.some(([a, b]) => a === d && !!b === c.minor)) s += 1;
        if (d === 0 && c.minor === minor) s += .6 + (i === 0 ? 1 : 0) + (i === cs.length - 1 ? 2 : 0);
        if (d === 7 && !c.minor && c.must.includes(10)) s += .7;
      });
      if (s > top) { top = s; best = { pc, minor }; }
    }
    return best;
  }

  // Todas as posições tocáveis nas 4 cordas, da mais confortável para a menos
  const shapeCache = new Map();
  function shapes(name) {
    const c = parse(name); if (!c) return [];
    const id = c.rootPc + '|' + c.must + '|' + c.opt;
    if (shapeCache.has(id)) return shapeCache.get(id);
    const all = [...new Set([...c.must, ...c.opt])], set = new Set(all.map(i => mod(c.rootPc + i)));
    let must = c.must.map(i => mod(c.rootPc + i));
    if (all.length <= 3) must = [...set];
    must = must.slice(0, 4);
    const per = TUNING.map(o => { const r = []; for (let f = 0; f <= 14; f++) if (set.has(mod(o + f))) r.push(f); return r; });
    const out = [];
    for (const a of per[0]) for (const b of per[1]) for (const d of per[2]) for (const e of per[3]) {
      const fr = [a, b, d, e], on = fr.filter(f => f), lo = on.length ? Math.min(...on) : 0, hi = Math.max(...fr);
      if (hi - lo > 3 || (lo > 4 && on.length < 4)) continue;
      const pcs = fr.map((f, i) => mod(f + TUNING[i])), has = new Set(pcs);
      if (!must.every(p => has.has(p))) continue;
      const atLo = fr.map((f, i) => f === lo && f ? i : -1).filter(i => i >= 0);
      const barre = atLo.length > 1 && fr.slice(atLo[0], atLo[atLo.length - 1] + 1).every(f => f >= lo);
      const fingers = on.length - (barre ? atLo.length - 1 : 0);
      let s = lo * .9 + (hi - lo) * 1.1 + fingers * .7;
      if (!has.has(c.rootPc)) s += 3;
      if (all.length > 3 && !c.opt.every(i => has.has(mod(c.rootPc + i)))) s += .4;
      out.push({ frets: fr, s });
    }
    out.sort((x, y) => x.s - y.s);
    const r = out.slice(0, 8).map(o => o.frets);
    shapeCache.set(id, r);
    return r;
  }

  // ---------- leitura do texto ----------
  const FILL = /^(\||\|\||-+|%|x\d+|\d+x|\.+|\*+|,|:?\|:?)$/i;
  const LABEL = /^(\s*(?:\[[^\]]+\]|\(?(?:intro(?:dução)?|refrão|refrao|solo|ponte|final|primeira parte|segunda parte|parte \w+|base|passagem)\)?\s*:?)\s*)(.*)$/i;
  function chordTokens(line) {
    const out = []; let real = 0;
    for (const m of line.matchAll(/\S+/g)) {
      let t = m[0], at = m.index;
      if (FILL.test(t)) { out.push({ at, t, chord: false }); continue; }
      let pre = '', post = '', x;
      if ((x = /^[(\[|]+/.exec(t)) ) { pre = x[0]; t = t.slice(pre.length); }
      while (/\)$/.test(t) && (t.match(/\)/g).length > (t.match(/\(/g) || []).length)) { post = ')' + post; t = t.slice(0, -1); }
      while (t && !parse(t) && /[)\]|,.:;*]$/.test(t)) { post = t.slice(-1) + post; t = t.slice(0, -1); }
      if (!t) { out.push({ at, t: pre + post, chord: false }); continue; }
      if (!parse(t) && t.includes('-') && t.split('-').every(p => parse(p))) {
        let o = at + pre.length;
        for (const p of t.split('-')) { out.push({ at: o, t: p, chord: true }); o += p.length + 1; real++; }
        continue;
      }
      if (!parse(t)) return null;
      // parênteses abertos dentro do próprio acorde, ex.: Bm7(b5)
      if (pre) out.push({ at, t: pre, chord: false });
      out.push({ at: at + pre.length, t, chord: true }); real++;
      if (post) out.push({ at: at + pre.length + t.length, t: post, chord: false });
    }
    return real ? out : null;
  }
  const clean = s => s.replace(/\r\n?/g, '\n').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/[\u200b\ufeff]/g, '')
    .replace(/\t/g, '    ').replace(/[ ]+$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  // [G]letra -> linha de acorde + linha de letra
  function fromInline(text) {
    return text.split('\n').flatMap(l => {
      const hits = [...l.matchAll(/\[([^\]\s]+)\]/g)].filter(m => parse(m[1]));
      if (!hits.length || !l.replace(/\[[^\]]*\]/g, '').trim()) return [l];
      let ch = '', ly = '', last = 0;
      for (const m of hits) {
        ly += l.slice(last, m.index); last = m.index + m[0].length;
        if (ch.length >= ly.length && ch) ly = ly.padEnd(ch.length + 1);
        ch = ch.padEnd(ly.length) + m[1];
      }
      return [ch, ly + l.slice(last)];
    }).join('\n');
  }
  function parseSong(raw) {
    const lines = fromInline(clean(raw)).split('\n'), out = [];
    const isTab = l => /^\s*[A-Ga-g]?[#b]?\s*\|?[-\d]*-{3,}/.test(l) && /-{3,}/.test(l);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) { out.push({ k: 'gap' }); continue; }
      if (isTab(l)) { out.push({ k: 'tab', text: l }); continue; }
      const direct = chordTokens(l);
      if (!direct) {
        const m = LABEL.exec(l), label = m && m[1].trim().replace(/^[\[(]|[\]):]+$/g, '').replace(/[\]):]+$/, '');
        if (m && !m[2].trim()) { out.push({ k: 'label', text: label }); continue; }
        const t = m && chordTokens(m[2]);
        if (t) { out.push({ k: 'label', text: label }, { k: 'chords', toks: t }); continue; }
        out.push({ k: 'lyric', text: l }); continue;
      }
      const n = lines[i + 1];
      if (n && n.trim() && !chordTokens(n) && !isTab(n) && !LABEL.exec(n)) { out.push({ k: 'pair', toks: direct, text: n }); i++; }
      else out.push({ k: 'chords', toks: direct });
    }
    return out;
  }
  const chordsOf = parsed => parsed.flatMap(l => (l.toks || []).filter(t => t.chord).map(t => t.t));
  const findKeyLine = raw => { const m = /^\s*tom\s*:\s*([A-G][#b]?m?)(?=\s|$)/im.exec(raw); return m ? m[1] : ''; };
  const dropKeyLine = raw => raw.replace(/^\s*tom\s*:\s*[A-G][#b]?m?[ \t]*$\n?/im, '');

  return { parse, transpose, usesFlats, keyName, parseKey, detectKey, shapes, parseSong, chordsOf, clean, findKeyLine, dropKeyLine, mod };
})();
if (typeof module !== 'undefined') module.exports = Music;
