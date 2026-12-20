// Chamadas à YouTube Data API v3 (somente leitura).
// Custo de cota aproximado: 1 unidade por página de inscrições, 1 por canal e 1 por 50 vídeos.
const API = "https://www.googleapis.com/youtube/v3";

async function call(path, params, token) {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    let body = {};
    try {
      body = await res.json();
    } catch {
      /* resposta sem JSON */
    }
    const err = new Error(body?.error?.message || `Erro ${res.status}`);
    err.status = res.status;
    err.reason = body?.error?.errors?.[0]?.reason || "";
    throw err;
  }
  return res.json();
}

export function friendlyError(e) {
  if (e.reason === "quotaExceeded" || e.reason === "rateLimitExceeded") {
    return "A cota diária da API do YouTube acabou. Tente de novo amanhã ou reduza MAX_CHANNELS em js/config.js.";
  }
  if (e.reason === "accessNotConfigured" || e.reason === "SERVICE_DISABLED") {
    return "A YouTube Data API v3 não está ativada no seu projeto do Google Cloud (veja o README, passo 2).";
  }
  if (e.status === 401) return "O login expirou. Clique de novo no botão para entrar.";
  if (e.status === 403) return "O Google negou o acesso. Confira se você é usuário de teste e se aceitou a permissão de leitura do YouTube.";
  return e.message || "Erro desconhecido.";
}

export function parseDuration(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || "");
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

export async function fetchSubscriptions(token) {
  const subs = [];
  let pageToken = "";
  for (let page = 0; page < 40; page++) {
    const params = { part: "snippet", mine: "true", maxResults: "50", order: "relevance" };
    if (pageToken) params.pageToken = pageToken;
    const data = await call("/subscriptions", params, token);
    for (const it of data.items || []) {
      const id = it.snippet?.resourceId?.channelId;
      if (!id) continue;
      subs.push({ id, title: it.snippet.title, thumb: it.snippet.thumbnails?.default?.url || "" });
    }
    pageToken = data.nextPageToken || "";
    if (!pageToken) break;
  }
  return subs;
}

// A playlist de uploads de um canal tem o ID do canal com "UC" trocado por "UU".
export async function fetchRecentUploads(token, channelId, max) {
  try {
    const data = await call(
      "/playlistItems",
      { part: "contentDetails", playlistId: "UU" + channelId.slice(2), maxResults: String(Math.min(50, max)) },
      token
    );
    return (data.items || []).map((i) => i.contentDetails?.videoId).filter(Boolean);
  } catch (e) {
    if (e.status === 404) return []; // canal sem uploads públicos
    throw e;
  }
}

// Mantém só vídeos públicos, incorporáveis, que não sejam transmissões e tenham duração na faixa.
export async function fetchVideoDetails(token, ids, cfg) {
  const min = cfg.MIN_MINUTES * 60;
  const max = cfg.MAX_MINUTES * 60;
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const data = await call("/videos", { part: "snippet,contentDetails,status", id: chunk.join(","), maxResults: "50" }, token);
    for (const it of data.items || []) {
      const sec = parseDuration(it.contentDetails?.duration);
      if (it.status?.embeddable !== true || it.status?.privacyStatus !== "public") continue;
      const live = it.snippet?.liveBroadcastContent;
      if (live && live !== "none") continue;
      if (sec < min || sec > max) continue;
      out.set(it.id, { id: it.id, title: it.snippet.title, sec });
    }
  }
  return out;
}

async function pool(items, size, worker) {
  let next = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  });
  await Promise.all(runners);
}

export async function buildCatalog(token, subs, cfg, onProgress = () => {}) {
  const found = [];
  let done = 0;
  await pool(subs, 4, async (sub) => {
    const ids = await fetchRecentUploads(token, sub.id, cfg.VIDEOS_PER_CHANNEL);
    found.push({ sub, ids });
    onProgress(++done, subs.length);
  });
  const allIds = [...new Set(found.flatMap((f) => f.ids))];
  const details = await fetchVideoDetails(token, allIds, cfg);
  const order = new Map(subs.map((s, i) => [s.id, i]));
  return found
    .map(({ sub, ids }) => ({
      id: sub.id,
      title: sub.title,
      thumb: sub.thumb,
      videos: ids.map((id) => details.get(id)).filter(Boolean),
    }))
    .filter((c) => c.videos.length > 0)
    .sort((a, b) => order.get(a.id) - order.get(b.id));
}
