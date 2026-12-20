import { CONFIG } from "./config.js";
import { load, save, clearAll } from "./store.js";
import { hasClientId, requestToken, preloadAuth } from "./auth.js";
import { fetchSubscriptions, buildCatalog, friendlyError } from "./youtube.js";
import { parseTakeout } from "./takeout.js";
import { buildSchedule, dateKey, findAt } from "./schedule.js";
import { TvPlayer, preloadPlayerApi } from "./player.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const hm = (sec) => {
  const s = Math.floor(sec) % 86400;
  return pad(Math.floor(s / 3600)) + ":" + pad(Math.floor((s % 3600) / 60));
};
const clk = (sec) => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return (h ? h + ":" + pad(m) : String(m)) + ":" + pad(sec % 60);
};
const dur = (sec) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)} min` : `${m} min`;
};
const hue = (id) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};
const color = (id) => `hsl(${hue(id)} 62% 48%)`;
const key = (p) => p.start + ":" + p.videoId;
const secOfDay = () => {
  const d = new Date();
  return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000;
};

// ---------- Estado ----------
let catalog = load("catalog"); // { ts, channels: [{ id, title, videos: [{ id, title, sec }] }] }
let history = load("history"); // { ts, windowDays, total, counts }
let appSecs = load("appsecs", {}); // segundos assistidos aqui, por canal
let blocked = new Set(load("blocked", [])); // vídeos que não podem ser incorporados
let schedule = null; // { key, builtFrom, programs }
let player = null;
let playing = null; // programa carregado no player
let shownKey = "";
let guideKey = "";
let dirty = 0;

// ---------- Pontuação ----------
const score = (id) => (history?.counts?.[id] || 0) + (appSecs[id] || 0) / CONFIG.SECONDS_PER_VIEW;
const weight = (id) => Math.pow(Math.max(score(id), CONFIG.MIN_SCORE), CONFIG.WEIGHT_EXPONENT);

function ensureSchedule(force = false) {
  if (!catalog?.channels?.length) {
    schedule = null;
    return;
  }
  const k = dateKey();
  if (!force && schedule && schedule.key === k && schedule.builtFrom === catalog.ts) return;
  const saved = force ? null : load("schedule");
  if (saved && saved.key === k && saved.builtFrom === catalog.ts) {
    schedule = saved;
    return;
  }
  const programs = buildSchedule(catalog.channels, weight, k, blocked);
  schedule = { key: k, builtFrom: catalog.ts, programs };
  save("schedule", schedule);
}

// ---------- Mensagens ----------
function setStatus(msg, kind = "") {
  const el = $("status");
  el.textContent = msg;
  el.dataset.kind = kind;
}

function renderBanner() {
  const el = $("banner");
  const msgs = [];
  if (location.protocol === "file:") {
    msgs.push("Abra o app por um servidor local (veja o README). O login do Google e o player não funcionam em arquivo aberto direto.");
  }
  if (!hasClientId()) {
    msgs.push("Falta colar o ID de cliente do Google em js/config.js. O passo a passo está no README.");
  }
  if (catalog && Date.now() - catalog.ts > CONFIG.CATALOG_TTL_HOURS * 3600_000) {
    msgs.push("Seus canais foram carregados há mais de um dia. Atualize em “Canais e histórico” para pegar vídeos novos.");
  }
  el.hidden = msgs.length === 0;
  el.innerHTML = msgs.map((m) => `<p>${esc(m)}</p>`).join("");
}

function renderBadge() {
  const parts = [];
  if (catalog) parts.push(`${catalog.channels.length} canais`);
  if (history) parts.push(`${history.total} vídeos no histórico`);
  $("source-badge").textContent = parts.length ? parts.join(" · ") : "Sem canais carregados";
}

// ---------- Renderização ----------
function renderGuide(i) {
  const ps = schedule.programs;
  let html = "";
  for (let k = i; k < ps.length && ps[k].start < 86400; k++) {
    const p = ps[k];
    const live = k === i;
    html +=
      `<li><button class="row${live ? " now" : ""}" type="button" data-i="${k}"${live ? ' aria-current="true"' : ""}>` +
      `<span class="t">${hm(p.start)}</span>` +
      `<span class="p"><b>${esc(p.title)}</b><span><i class="dot" style="background:${color(p.ch)}"></i>${esc(p.chTitle)}${live ? ' <span class="pill">NO AR</span>' : ""}</span></span>` +
      `<span class="d">${dur(p.sec)}</span>${live ? '<span class="bar" id="row-bar"></span>' : ""}</button></li>`;
  }
  $("guide").innerHTML = html || '<li class="empty">A grade de hoje terminou. A de amanhã começa à meia-noite.</li>';
}

function renderNext(i) {
  const ps = schedule.programs;
  const nx = ps[i + 1];
  if (!nx) return;
  $("nx-when").textContent = hm(nx.start);
  $("nx-title").textContent = nx.title;
  $("nx-meta").textContent = `${nx.chTitle} · ${dur(nx.sec)}`;
  $("nx-more").innerHTML = ps
    .slice(i + 2, i + 5)
    .map((q) => `<li><time>${hm(q.start)}</time><span>${esc(q.title)} <span class="muted">· ${esc(q.chTitle)}</span></span></li>`)
    .join("");
}

function renderRank() {
  const list = $("rank");
  if (!catalog?.channels?.length) {
    list.innerHTML = '<li class="empty">O ranking aparece depois que você carregar seus canais.</li>';
    return;
  }
  const airtime = {};
  if (schedule) {
    for (const p of schedule.programs) {
      const end = Math.min(p.end, 86400);
      if (end > p.start) airtime[p.ch] = (airtime[p.ch] || 0) + (end - p.start);
    }
  }
  const rows = catalog.channels.slice().sort((a, b) => score(b.id) - score(a.id)).slice(0, 12);
  const top = Math.max(score(rows[0].id), CONFIG.MIN_SCORE);
  list.innerHTML = rows
    .map((c, i) => {
      const views = history?.counts?.[c.id] || 0;
      const mins = Math.round((appSecs[c.id] || 0) / 60);
      const pct = Math.round(((airtime[c.id] || 0) / 86400) * 100);
      const w = Math.max(2, Math.round((Math.max(score(c.id), 0) / top) * 100));
      const detail = [`${views} no histórico`, mins ? `${mins} min aqui` : "", `${pct}% da grade`].filter(Boolean).join(" · ");
      return (
        `<li><span class="n">${i + 1}</span><span class="nm">${esc(c.title)}</span>` +
        `<div class="track"><i style="width:${w}%;background:${color(c.id)}"></i></div>` +
        `<span class="st">${esc(detail)}</span></li>`
      );
    })
    .join("");
}

function renderOverlay(live) {
  const ov = $("overlay");
  if (!live) {
    ov.style.background = "";
    $("ov-eyebrow").textContent = "Sem programação ainda";
    $("ov-title").textContent = "Carregue seus canais para montar a grade";
    $("ov-ch").textContent = "";
    $("power").disabled = true;
    return;
  }
  ov.style.background = `linear-gradient(135deg, hsl(${hue(live.ch)} 55% 30%), hsl(${(hue(live.ch) + 30) % 360} 60% 13%))`;
  $("ov-eyebrow").textContent = "No ar agora";
  $("ov-title").textContent = live.title;
  $("ov-ch").textContent = live.chTitle;
  $("power").disabled = false;
}

function renderNow(shown, isLive) {
  const tag = $("n-tag");
  tag.textContent = isLive ? "NO AR" : "ASSISTINDO";
  tag.classList.toggle("off", !isLive);
  $("n-ch").textContent = shown.chTitle;
  $("n-title").textContent = shown.title;
  $("n-end").textContent = `${dur(shown.sec)}${isLive ? " · termina às " + hm(shown.end) : ""}`;
}

// ---------- Player ----------
function tuneTo(p, offset) {
  playing = p;
  player.tune(p.videoId, offset);
}

function tuneLive() {
  const sec = secOfDay();
  const p = schedule.programs[findAt(schedule.programs, sec)];
  tuneTo(p, sec - p.start);
}

// Depois que um vídeo acaba (ou falha), vai para o que está no ar agora.
function advance(from) {
  if (!schedule) return;
  const sec = secOfDay();
  const ps = schedule.programs;
  const i = findAt(ps, sec);
  let p = ps[i];
  let offset = sec - p.start;
  if (from && key(p) === key(from) && ps[i + 1]) {
    p = ps[i + 1]; // o vídeo terminou uns segundos antes do horário previsto
    offset = 0;
  }
  tuneTo(p, offset);
}

async function powerOn() {
  if (!schedule) return;
  const btn = $("power");
  btn.disabled = true;
  btn.textContent = "Ligando…";
  try {
    player = player || new TvPlayer("player", { onState, onError });
    await player.ready();
    $("overlay").hidden = true;
    tuneLive();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Ligar a TV";
    setStatus(e.message, "err");
  }
}

function onState(state) {
  if (state === 0 && playing) advance(playing); // 0 = vídeo terminou
}

function onError(code) {
  // 100 removido, 101/150 incorporação bloqueada, 2 parâmetro inválido, 5 erro do player
  if (playing && [2, 100, 101, 150].includes(code)) {
    blocked.add(playing.videoId);
    save("blocked", [...blocked]);
  }
  advance(playing);
}

// ---------- Relógio ----------
function tick() {
  const now = new Date();
  $("clock").textContent = pad(now.getHours()) + ":" + pad(now.getMinutes());
  ensureSchedule();
  if (!schedule) {
    if (guideKey !== "none") {
      guideKey = "none";
      renderOverlay(null);
      $("guide").innerHTML = '<li class="empty">A grade aparece depois que você carregar seus canais.</li>';
      $("nx-when").textContent = "--:--";
      $("nx-title").textContent = "Nada na programação";
      $("nx-meta").textContent = "";
      $("nx-more").innerHTML = "";
      $("nowbar").hidden = true;
      renderRank();
    }
    return;
  }
  $("nowbar").hidden = false;

  const sec = secOfDay();
  const i = findAt(schedule.programs, sec);
  const live = schedule.programs[i];

  if (guideKey !== schedule.key + "|" + key(live)) {
    guideKey = schedule.key + "|" + key(live);
    renderGuide(i);
    renderNext(i);
    renderRank();
    if (!player) renderOverlay(live);
  }

  const powered = !!(player && playing);
  const shown = powered ? playing : live;
  const isLive = key(shown) === key(live);
  if (shownKey !== key(shown) + (isLive ? "L" : "V")) {
    shownKey = key(shown) + (isLive ? "L" : "V");
    renderNow(shown, isLive);
  }

  const pos = powered ? player.time() : sec - live.start;
  const frac = Math.min(1, Math.max(0, pos / shown.sec));
  $("n-bar").style.width = (frac * 100).toFixed(2) + "%";
  $("n-pos").textContent = `${clk(pos)} / ${clk(shown.sec)}`;
  const rb = $("row-bar");
  if (rb) rb.style.width = (Math.min(1, Math.max(0, (sec - live.start) / live.sec)) * 100).toFixed(2) + "%";

  // Mostra "Voltar ao vivo" quando o player está fora do que está no ar.
  let behind = false;
  if (powered && (player.state === 1 || player.state === 2)) {
    behind = !isLive || Math.abs(player.time() - (sec - live.start)) > 30;
  }
  $("golive").hidden = !behind;

  // Mede o tempo assistido, que ajusta o ranking com o uso.
  if (powered && player.state === 1) {
    appSecs[playing.ch] = (appSecs[playing.ch] || 0) + 1;
    if (++dirty >= 20) flush();
  }
  if (now.getSeconds() === 0) renderRank();
}

function flush() {
  dirty = 0;
  save("appsecs", appSecs);
}

// ---------- Carregar canais ----------
async function loadChannels() {
  if (!hasClientId()) {
    renderBanner();
    setStatus("Configure o ID de cliente em js/config.js primeiro.", "err");
    return;
  }
  const btn = $("btn-load");
  btn.disabled = true;
  try {
    setStatus("Pedindo permissão ao Google…");
    const token = await requestToken();
    setStatus("Lendo suas inscrições…");
    const subs = await fetchSubscriptions(token);
    if (!subs.length) throw new Error("Não encontrei inscrições nessa conta.");
    const ranked = subs.slice().sort((a, b) => score(b.id) - score(a.id)).slice(0, CONFIG.MAX_CHANNELS);
    setStatus(`${subs.length} inscrições. Buscando os vídeos de ${ranked.length} canais…`);
    const channels = await buildCatalog(token, ranked, CONFIG, (done, total) =>
      setStatus(`Buscando vídeos… ${done} de ${total} canais`)
    );
    if (!channels.length) throw new Error("Nenhum vídeo atendeu aos filtros (público, incorporável e dentro da duração).");
    catalog = { ts: Date.now(), channels, subscriptions: subs.length };
    save("catalog", catalog);
    ensureSchedule(true);
    guideKey = "";
    shownKey = "";
    setStatus(`Pronto: ${channels.length} canais na grade, de ${subs.length} inscrições.`, "ok");
    renderBadge();
    renderBanner();
    $("setup").open = false;
    tick();
  } catch (e) {
    setStatus(friendlyError(e), "err");
  } finally {
    btn.disabled = false;
  }
}

async function importHistory(file) {
  setStatus("Lendo o histórico…");
  try {
    history = await parseTakeout(file, Number($("win").value) || 0);
    save("history", history);
    const channelsCount = Object.keys(history.counts).length;
    if (catalog) {
      ensureSchedule(true);
      guideKey = "";
      setStatus(`Histórico importado: ${history.total} vídeos de ${channelsCount} canais. A grade de hoje foi refeita. Para trazer canais que subiram no ranking, carregue os canais de novo.`, "ok");
    } else {
      setStatus(`Histórico importado: ${history.total} vídeos de ${channelsCount} canais. Agora carregue seus canais.`, "ok");
    }
    renderBadge();
    tick();
  } catch (e) {
    setStatus(e.message, "err");
  }
}

// ---------- Eventos ----------
$("power").addEventListener("click", powerOn);
$("golive").addEventListener("click", () => {
  if (player && schedule) tuneLive();
});
$("btn-load").addEventListener("click", loadChannels);
$("file").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (f) importHistory(f);
  e.target.value = "";
});
$("btn-rebuild").addEventListener("click", () => {
  if (!catalog) return setStatus("Carregue seus canais primeiro.", "err");
  ensureSchedule(true);
  guideKey = "";
  setStatus("Grade de hoje refeita com o ranking atual.", "ok");
  tick();
});
$("btn-clear").addEventListener("click", () => {
  if (!confirm("Apagar canais, histórico importado e tempo assistido guardados neste navegador?")) return;
  clearAll();
  location.reload();
});
$("guide").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-i]");
  if (!b || !schedule) return;
  const p = schedule.programs[Number(b.dataset.i)];
  const live = schedule.programs[findAt(schedule.programs, secOfDay())];
  const go = async () => {
    if (!player) await powerOn();
    if (!player || !playing) return;
    if (key(p) === key(live)) tuneLive();
    else tuneTo(p, 0); // assiste desde o início, fora do horário
  };
  go();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
window.addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush();
});

// ---------- Início ----------
ensureSchedule();
renderBadge();
renderBanner();
renderRank();
$("setup").open = !catalog;
preloadPlayerApi();
preloadAuth();
tick();
setInterval(tick, 1000);

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
