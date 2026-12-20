// Player do YouTube (IFrame Player API).
let apiPromise = null;

function loadApi() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve();
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previous === "function") previous();
      resolve();
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => {
      apiPromise = null;
      reject(new Error("Não foi possível carregar o player do YouTube."));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export function preloadPlayerApi() {
  loadApi().catch(() => {});
}

export class TvPlayer {
  constructor(elementId, { onState, onError }) {
    this.state = -1;
    this.yt = null;
    this._ready = loadApi().then(
      () =>
        new Promise((resolve) => {
          const vars = { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1 };
          if (location.protocol.startsWith("http")) vars.origin = location.origin;
          this.yt = new window.YT.Player(elementId, {
            width: "100%",
            height: "100%",
            playerVars: vars,
            events: {
              onReady: () => resolve(),
              onStateChange: (e) => {
                this.state = e.data;
                onState(e.data);
              },
              onError: (e) => onError(e.data),
            },
          });
        })
    );
  }

  ready() {
    return this._ready;
  }

  // Carrega o vídeo já na posição pedida, como entrar num canal de TV no meio do programa.
  tune(videoId, startSeconds) {
    this.yt.loadVideoById({ videoId, startSeconds: Math.max(0, Math.floor(startSeconds)) });
  }

  time() {
    try {
      return this.yt.getCurrentTime() || 0;
    } catch {
      return 0;
    }
  }
}
