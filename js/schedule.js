// Monta a grade do dia: rodízio ponderado pela pontuação dos canais.
// Canais mais assistidos entram primeiro e aparecem com mais frequência.
// A ordem dos vídeos é sorteada com semente da data, então a grade de um dia é sempre a mesma.

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Tempos em segundos a partir da meia-noite local. A grade vai até 3 h depois da meia-noite
// para o último programa do dia não ficar cortado.
export function buildSchedule(channels, weightOf, key, blocked = new Set(), horizon = 27 * 3600) {
  const rnd = mulberry32(hashStr(key));
  const pool = channels
    .map((c) => ({
      c,
      w: weightOf(c.id),
      q: shuffle(c.videos.filter((v) => !blocked.has(v.id)), rnd),
      i: 0,
      cur: 0,
    }))
    .filter((x) => x.q.length > 0);
  if (pool.length === 0) return [];

  const total = pool.reduce((sum, x) => sum + x.w, 0);
  const out = [];
  let t = 0;
  while (t < horizon) {
    for (const x of pool) x.cur += x.w;
    let best = pool[0];
    for (const x of pool) if (x.cur > best.cur) best = x;
    best.cur -= total;
    const v = best.q[best.i++ % best.q.length];
    out.push({ start: t, end: t + v.sec, ch: best.c.id, chTitle: best.c.title, videoId: v.id, title: v.title, sec: v.sec });
    t += v.sec;
  }
  return out;
}

export function findAt(programs, sec) {
  for (let i = 0; i < programs.length; i++) {
    if (sec >= programs[i].start && sec < programs[i].end) return i;
  }
  return Math.max(0, programs.length - 1);
}
