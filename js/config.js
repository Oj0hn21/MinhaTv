// Configuração do Minha TV.
// Cole aqui o ID de cliente OAuth criado no Google Cloud Console (veja o README, passo 2).
export const CONFIG = {
  CLIENT_ID: "621584536442-ch6frgfup0a455po7uk36mft84jlhrid.apps.googleusercontent.com",

  // Quantos canais entram na grade (os de maior pontuação). Cada canal custa ~1 unidade de cota.
  MAX_CHANNELS: 40,
  // Quantos uploads recentes de cada canal entram no catálogo.
  VIDEOS_PER_CHANNEL: 15,
  // Só entram vídeos com duração dentro desta faixa (exclui Shorts e vídeos gigantes).
  MIN_MINUTES: 3,
  MAX_MINUTES: 90,
  // Quanto tempo o catálogo guardado vale antes de o app sugerir uma atualização.
  CATALOG_TTL_HOURS: 24,

  // Pontuação do ranking: visualizações do histórico (Takeout) + tempo assistido no app,
  // onde cada SECONDS_PER_VIEW segundos no app valem uma visualização.
  SECONDS_PER_VIEW: 600,
  // Pontuação mínima, para canais sem histórico ainda aparecerem na grade.
  MIN_SCORE: 0.3,
  // Quanto o ranking pesa no tempo de tela. 1 = proporcional; menor que 1 dá mais chance aos canais menores.
  WEIGHT_EXPONENT: 0.8,
};
