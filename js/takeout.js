// Lê o histórico de visualização exportado pelo Google Takeout (formato JSON)
// e conta quantos vídeos você viu de cada canal.
export async function parseTakeout(file, windowDays) {
  const text = await file.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Não consegui ler o arquivo. No Takeout, escolha o formato JSON para o histórico (watch-history.json).");
  }
  if (!Array.isArray(data)) throw new Error("O arquivo não parece ser um histórico de visualização do YouTube.");

  const since = windowDays ? Date.now() - windowDays * 86_400_000 : 0;
  const counts = {};
  let total = 0;
  for (const item of data) {
    if (item?.details?.some((d) => /google ads/i.test(d?.name || ""))) continue; // anúncios
    if (!item?.titleUrl || !item.titleUrl.includes("watch?v=")) continue;
    const match = /channel\/(UC[\w-]{22})/.exec(item.subtitles?.[0]?.url || "");
    if (!match) continue; // vídeo removido ou sem canal
    if (since && item.time && Date.parse(item.time) < since) continue;
    counts[match[1]] = (counts[match[1]] || 0) + 1;
    total++;
  }
  if (total === 0) throw new Error("Não encontrei visualizações nesse arquivo. Confira se é o histórico de visualização, em JSON.");
  return { ts: Date.now(), windowDays: windowDays || 0, total, counts };
}
