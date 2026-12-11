document.addEventListener('DOMContentLoaded', () => {
  // DISABILITA TASTO DESTRO PREDEFINITO E F12
  document.addEventListener('contextmenu', (e) => {
    if (!e.target.closest('.playlist-card')) {
      e.preventDefault();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (
      e.key === 'F12' ||
      (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) ||
      (e.ctrlKey && e.key === 'U')
    ) {
      e.preventDefault();
    }
  });

// Gestione finestra personalizzata (Tauri)
  if (window.__TAURI__ && window.__TAURI__.window) {
    const { getCurrentWindow } = window.__TAURI__.window;
    const appWindow = getCurrentWindow();

    const btnMin = document.getElementById('btn-minimize');
    if (btnMin) btnMin.addEventListener('click', () => appWindow.minimize());

    const btnMax = document.getElementById('btn-maximize');
    if (btnMax) btnMax.addEventListener('click', () => appWindow.toggleMaximize());

    const btnClose = document.getElementById('btn-close');
    if (btnClose) btnClose.addEventListener('click', () => appWindow.close());

    const MIN_LARGHEZZA = 5200;
    const MIN_ALTEZZA = 1200;

    // Ricerca sicura di LogicalSize
    const tauriDpi = window.__TAURI__.dpi || window.__TAURI__.window || {};
    const LogicalSize = tauriDpi.LogicalSize || window.__TAURI__.window?.LogicalSize;

    // Piano B: se il sistema non accetta il limite nativo, forza la misura minima via resize
    let pianoBAttivo = false;
    function attivaPianoB() {
      if (pianoBAttivo || !LogicalSize) return;
      pianoBAttivo = true;
      const forza = () => {
        const w = Math.max(window.innerWidth, MIN_LARGHEZZA);
        const h = Math.max(window.innerHeight, MIN_ALTEZZA);
        if (w !== window.innerWidth || h !== window.innerHeight) {
          appWindow.setSize(new LogicalSize(w, h)).catch((err) => console.warn('setSize non permesso:', err));
        }
      };
      window.addEventListener('resize', forza);
      forza();
    }

    if (LogicalSize) {
      try {
        appWindow.setMinSize(new LogicalSize(MIN_LARGHEZZA, MIN_ALTEZZA)).catch((err) => {
          console.warn('setMinSize non permesso (manca il permesso in capabilities?):', err);
          attivaPianoB();
        });
      } catch (err) {
        console.warn('setMinSize non disponibile:', err);
        attivaPianoB();
      }
    } else {
      attivaPianoB();
    }
  }

  // INIZIALIZZA SUPABASE
  const SUPABASE_URL = 'https://kblfdoopnquvoartvseh.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_hxMRWdO3STT2sdkRZCnhwA_Wjg2rw6o';

  // ---- CONFIGURAZIONE GITHUB PRIVATO ----
  const GITHUB_USER = 'malleoloo';
  const REPO_NAME = 'hoshi-music';
  const TAG = 'v1.0';

  if (window.supabase) {
    const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

    // ---- IMPOSTAZIONI DELLA PILA ----
    const WHEEL_INVERT = false;
    const MAX_VISIBLE = 3;
    const PEEK_RATIO = 0.16;
    const SHRINK = 0.05;
    const WHEEL_COOLDOWN = 120;
    const ADD_SPACE = 66;
    const ADD_SPACE_H = 48; // spazio del tasto "+" accanto alle playlist (PC)
    const STORAGE_BUCKET = 'music-files';

    // Layout telefono: playlist scorrevoli in orizzontale, highlight che sale/scende
    const mobileMQ = window.matchMedia('(max-width: 768px)');
    const isMobile = () => mobileMQ.matches;
    mobileMQ.addEventListener('change', () => updateStack());

    let isRegisterMode = false;
    let currentUser = null;
    let playlistsData = [];
    let selectedIndex = 0;
    let editingPlaylistId = null;
    let cardElements = [];

    // ---- GESTIONE RIPRODUZIONE AUDIO ----
    let audioElement = new Audio();
    let isPlaying = false;
    let playlistSongs = [];
    let currentSongIndex = 0;
    let urlInRiproduzione = null; // audio_url del brano attualmente caricato nel player
    let listaVisualizzata = [];   // canzoni della playlist selezionata (quelle mostrate nella lista)
    let idPlaylistCoda = null;    // playlist da cui arriva la coda di riproduzione (playlistSongs)
    let richiestaCanzoni = 0;     // evita che una risposta vecchia sovrascriva quella nuova

    const authScreen = document.getElementById('auth-screen');
    const usernameInput = document.getElementById('auth-username');
    const emailInput = document.getElementById('auth-email');
    const passwordInput = document.getElementById('auth-password');
    const submitBtn = document.getElementById('auth-submit-btn');
    const switchModeBtn = document.getElementById('switch-mode-btn');
    const switchText = document.getElementById('switch-text');
    const errorMsg = document.getElementById('auth-error');

    // Elementi Playlist & Modal
    const playlistsColumn = document.getElementById('playlists-column');
    const addPlaylistBtn = document.getElementById('add-playlist-btn');
    const playlistModal = document.getElementById('playlist-modal');
    const modalTitle = document.getElementById('modal-title');
    const newPlaylistInput = document.getElementById('new-playlist-name');
    const newPlaylistImage = document.getElementById('new-playlist-image');
    const fileChosenName = document.getElementById('file-chosen-name');
    const coverPreview = document.getElementById('cover-preview');
    const cancelPlaylistBtn = document.getElementById('cancel-playlist-btn');
    const savePlaylistBtn = document.getElementById('save-playlist-btn');
    const contextMenu = document.getElementById('custom-context-menu');
    const ctxEdit = document.getElementById('ctx-edit');
    const ctxDelete = document.getElementById('ctx-delete');

    // Elementi Player a vinile
    // Il player esiste in due versioni (PC e telefono): questi aiutanti agiscono su entrambe
    function multi(els) {
      const m = {
        addEventListener: (...a) => els.forEach((e) => e.addEventListener(...a)),
        setAttribute: (k, v) => els.forEach((e) => e.setAttribute(k, v)),
        classList: { toggle: (c, f) => els.forEach((e) => e.classList.toggle(c, f)) },
        dataset: new Proxy({}, { set: (_, k, v) => { els.forEach((e) => { e.dataset[k] = v; }); return true; } }),
        style: new Proxy({}, { set: (_, k, v) => { els.forEach((e) => { e.style[k] = v; }); return true; } })
      };
      Object.defineProperty(m, 'textContent', { set: (v) => els.forEach((e) => { e.textContent = v; }) });
      return m;
    }
    const dup = (id) => ['vp-', 'mp-'].map((p) => document.getElementById(p + id)).filter(Boolean);

    const vinylPlayer = multi([...document.querySelectorAll('#vinyl-player, #mobile-player')]);
    const vinylEl = multi(dup('vinyl'));
    const playPauseBtn = multi(dup('play'));
    const trackNameEl = multi(dup('title'));
    const artistNameEl = multi(dup('artist'));
    const timeCurrentEl = multi(dup('time-current'));
    const nextBtn = multi(dup('next'));
    const prevBtn = multi(dup('prev'));
    const shuffleBtn = multi(dup('shuffle'));
    const repeatBtn = multi(dup('repeat'));

    // Telefono: messaggio breve quando cambi modalità con un gesto
    const toastEl = document.getElementById('mp-toast');
    let toastTimer = null;
    function mostraToast(testo) {
      if (!toastEl) return;
      toastEl.textContent = testo;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1100);
    }

    // PC: barra lineare + durata totale + volume
    const timeRemainingEl = document.getElementById('vp-time-remaining');
    const arcFill = document.getElementById('vp-fill');
    const arcThumb = document.getElementById('vp-thumb');
    const arcHit = document.getElementById('vp-hit');
    const volFill = document.getElementById('vp-vol-fill');
    const volThumb = document.getElementById('vp-vol-thumb');
    const volHit = document.getElementById('vp-vol-hit');

    // Telefono: arco attorno al disco (coordinate dell'SVG: il raggio del disco è 114)
    const timeRemainingElM = document.getElementById('mp-time-remaining');
    const arcSvgM = document.getElementById('mp-arc');
    const arcFillM = document.getElementById('mp-fill');
    const arcThumbM = document.getElementById('mp-thumb');
    const arcHitM = document.getElementById('mp-hit');
    // angoli (gradi) dei due estremi dell'arco: più sono vicini a 90, più l'arco è corto
    const ARC = { cx: 138, cy: 136, r: 124, sinistra: 135, destra: 45 };

    // Curva del volume: la posizione dello slider viene elevata a questa potenza.
    // 2 = quadratica (fine barra = 100%, la parte bassa sale piano). Più è alta, più è graduale.
    const CURVA_VOLUME = 2;

    const searchInput = document.getElementById('search-input');
    const searchResultsEl = document.getElementById('search-results');

    // Finestra di conferma / messaggio
    const confirmModal = document.getElementById('confirm-modal');
    const confirmTitle = document.getElementById('confirm-title');
    const confirmText = document.getElementById('confirm-text');
    const confirmOk = document.getElementById('confirm-ok');
    const confirmCancel = document.getElementById('confirm-cancel');

    // Lista canzoni della playlist
    const songsPanel = document.getElementById('songs-panel');
    const songsTitle = document.getElementById('songs-title');
    const songsCount = document.getElementById('songs-count');
    const songsList = document.getElementById('songs-list');
    const songsOpenBtn = document.getElementById('songs-open-btn');
    const songsCloseBtn = document.getElementById('songs-close');

    // Barra laterale
    const mainBody = document.getElementById('main-body');
    const sidebar = document.getElementById('sidebar');
    const navHighlight = document.getElementById('nav-highlight');
    const navButtons = Array.from(document.querySelectorAll('.nav-btn'));

    let activeContextMenuPlaylistId = null;

    // =====================================================
    // FINESTRA DI CONFERMA
    // =====================================================
    function chiediConferma({
      titolo,
      testo = '',
      conferma = 'Conferma',
      annulla = 'Annulla',
      pericolo = false,
      soloOk = false
    }) {
      return new Promise((resolve) => {
        confirmTitle.textContent = titolo;
        confirmText.textContent = testo;
        confirmText.style.display = testo ? 'block' : 'none';
        confirmOk.textContent = conferma;
        confirmCancel.textContent = annulla;
        confirmCancel.style.display = soloOk ? 'none' : '';
        confirmOk.classList.toggle('danger', pericolo);
        confirmModal.classList.add('open');
        setTimeout(() => confirmOk.focus(), 60);

        const chiudi = (esito) => {
          confirmModal.classList.remove('open');
          confirmOk.removeEventListener('click', onOk);
          confirmCancel.removeEventListener('click', onCancel);
          confirmModal.removeEventListener('click', onBackdrop);
          document.removeEventListener('keydown', onKey, true);
          resolve(esito);
        };
        const onOk = () => chiudi(true);
        const onCancel = () => chiudi(false);
        const onBackdrop = (e) => { if (e.target === confirmModal) chiudi(false); };
        const onKey = (e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            chiudi(false);
          }
        };

        confirmOk.addEventListener('click', onOk);
        confirmCancel.addEventListener('click', onCancel);
        confirmModal.addEventListener('click', onBackdrop);
        document.addEventListener('keydown', onKey, true);
      });
    }

    function mostraMessaggio(titolo, testo) {
      return chiediConferma({ titolo, testo, conferma: 'Ok', soloOk: true });
    }

    // =====================================================
    // GITHUB SYNC & RIPRODUZIONE PROTETTA
    // =====================================================
    async function sincronizzaCanzoniDaGitHub() {
  if (!currentUser) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${SUPABASE_URL}/functions/v1/smart-function`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${session.access_token}`,
        'apikey': SUPABASE_KEY
      }
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const risposta = await res.json();
const added = risposta.added;
    if (added > 0) caricaPlaylistUtente();
  } catch (err) {
    await mostraMessaggio('Errore sincronizzazione', err.message);
  }
}

    // ---- Scaricamento brani protetti, con cache e pre-caricamento ----
    const MAX_CACHE_BRANI = 5;
    const cacheBrani = new Map(); // idBrano -> { url, promise }
    let tokenCaricamento = 0;     // ogni nuovo caricamento annulla quelli precedenti
    let caricamentoInCorso = false;

    function eProtetto(song) {
      return !!song.audio_url && song.audio_url.includes('github.com');
    }

    function idBrano(song) {
      return song.audio_url.split('/').pop();
    }

    function potaCacheBrani() {
      for (const [chiave, voce] of cacheBrani) {
        if (cacheBrani.size <= MAX_CACHE_BRANI) break;
        if (!voce.url || voce.url === audioElement.src) continue; // in download o in uso
        URL.revokeObjectURL(voce.url);
        cacheBrani.delete(chiave);
      }
    }

    function scaricaBrano(song) {
      const chiave = idBrano(song);
      const esistente = cacheBrani.get(chiave);
      if (esistente) {
        cacheBrani.delete(chiave);
        cacheBrani.set(chiave, esistente); // lo segna come usato di recente
        return esistente.promise;
      }

      const voce = { url: null, promise: null };
      voce.promise = (async () => {
        const { data: { session } } = await supabase.auth.getSession();
        const response = await fetch(`${SUPABASE_URL}/functions/v1/quick-handler?id=${chiave}`, {
          headers: {
            'Authorization': `Bearer ${session.access_token}`,
            'apikey': SUPABASE_KEY
          }
        });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const blob = await response.blob();
        voce.url = URL.createObjectURL(blob);
        return voce.url;
      })();

      voce.promise.catch(() => {
        if (cacheBrani.get(chiave) === voce) cacheBrani.delete(chiave);
      });
      cacheBrani.set(chiave, voce);
      voce.promise.then(potaCacheBrani).catch(() => {});
      return voce.promise;
    }

    // Scarica in anticipo il brano che verrà dopo, così parte subito
    function prefetchProssima() {
      if (!isPlaying || repeatMode === 'one' || ordine.length < 2) return;
      let p = posizione + 1;
      if (p >= ordine.length) {
        if (repeatMode === 'off' || shuffleOn) return;
        p = 0;
      }
      const prossima = playlistSongs[ordine[p]];
      if (prossima && eProtetto(prossima)) scaricaBrano(prossima).catch(() => {});
    }

    // =====================================================
    // BLOCCO SCHERMO / NOTIFICA (Media Session)
    // Mostra titolo + artista del brano al posto del nome del sito
    // e abilita i tasti play/pausa/precedente/successiva.
    // =====================================================
    const haMediaSession = 'mediaSession' in navigator;

    function urlAssoluto(u) {
      try { return new URL(u, location.href).href; } catch (e) { return ''; }
    }

    let ultimoMS = null; // ultimo brano mostrato, per riapplicarlo quando serve

    function aggiornaMediaSession(song, artista) {
      if (!haMediaSession || !song) return;
      ultimoMS = { song, artista };
      // copertina: quella della playlist da cui sta suonando, altrimenti l'icona dell'app
      const pl = playlistsData.find((p) => p.id === idPlaylistCoda);
      const cover = pl && pl.image_url ? urlAssoluto(pl.image_url) : urlAssoluto('icons/app-icon.png');
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: song.title || 'Candy Player',
          artist: artista || '',
          album: pl && pl.name ? pl.name : 'Candy Player',
          artwork: cover ? [{ src: cover, sizes: '512x512' }] : []
        });
      } catch (e) { /* alcuni browser non supportano MediaMetadata */ }
    }

    function aggiornaPosizioneMediaSession() {
      if (!haMediaSession || !navigator.mediaSession.setPositionState) return;
      const d = audioElement.duration;
      if (!isFinite(d) || d <= 0) return;
      try {
        navigator.mediaSession.setPositionState({
          duration: d,
          playbackRate: audioElement.playbackRate || 1,
          position: Math.min(Math.max(audioElement.currentTime || 0, 0), d)
        });
      } catch (e) { /* ignora */ }
    }

    // iOS: dichiara che questa pagina è una riproduzione "media" (comandi sul blocco schermo)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* non supportato */ }

    function registraAzioniMediaSession() {
      if (!haMediaSession) return;
      const ms = navigator.mediaSession;
      const imposta = (azione, fn) => { try { ms.setActionHandler(azione, fn); } catch (e) { /* azione non supportata */ } };

      imposta('play', () => {
        isPlaying = true;
        if (caricamentoInCorso) return; // parte da sola appena il brano è scaricato
        if (!audioElement.src && playlistSongs.length > 0) { caricaTraccia(currentSongIndex); return; }
        const pr = audioElement.play();
        if (pr && pr.catch) pr.catch(() => {});
      });
      imposta('pause', () => {
        isPlaying = false;
        audioElement.pause();
      });
      imposta('previoustrack', () => vaiIndietro(false));
      imposta('nexttrack', () => vaiAvanti(false));
      // niente tasti "-10s / +10s": così il telefono mostra precedente / successiva
      imposta('seekbackward', null);
      imposta('seekforward', null);
      imposta('seekto', (d) => {
        if (!d || typeof d.seekTime !== 'number') return;
        audioElement.currentTime = d.seekTime;
        aggiornaPosizioneMediaSession();
      });
    }

    // Riapplica tutto (comandi + titolo + posizione). Serve perché dopo il primo avvio
    // il telefono può "perdere" i comandi (es. quando si attiva il motore audio dello scratch).
    function riapplicaMediaSession() {
      if (!haMediaSession) return;
      registraAzioniMediaSession();
      if (ultimoMS) aggiornaMediaSession(ultimoMS.song, ultimoMS.artista);
      navigator.mediaSession.playbackState = audioElement.paused ? 'paused' : 'playing';
      aggiornaPosizioneMediaSession();
    }

    if (haMediaSession) {
      const ms = navigator.mediaSession;
      registraAzioniMediaSession();

      audioElement.addEventListener('play', () => { ms.playbackState = 'playing'; });
      audioElement.addEventListener('playing', () => {
        ms.playbackState = 'playing';
        riapplicaMediaSession();
        // di nuovo dopo che lo scratch ha creato il suo AudioContext (parte ~1,2 s dopo)
        setTimeout(() => { if (!audioElement.paused) riapplicaMediaSession(); }, 1800);
        setTimeout(() => { if (!audioElement.paused) riapplicaMediaSession(); }, 4000);
      });
      audioElement.addEventListener('pause', () => { ms.playbackState = 'paused'; });
      audioElement.addEventListener('emptied', () => { ms.playbackState = 'none'; });
      audioElement.addEventListener('loadedmetadata', aggiornaPosizioneMediaSession);
      audioElement.addEventListener('seeked', aggiornaPosizioneMediaSession);
      audioElement.addEventListener('ratechange', aggiornaPosizioneMediaSession);
      audioElement.addEventListener('timeupdate', () => {
        const t = Date.now();
        if (t - (aggiornaPosizioneMediaSession._ultimo || 0) > 5000) {
          aggiornaPosizioneMediaSession._ultimo = t;
          aggiornaPosizioneMediaSession();
        }
      });
    }

    // Carica e (se isPlaying) fa partire un brano. Il vecchio audio viene fermato SUBITO,
    // così non si risente per un attimo il brano precedente mentre scarica quello nuovo.
    function avviaCaricamento(song, artistaDefault = '') {
      const mio = ++tokenCaricamento;
      caricamentoInCorso = false;

      audioElement.pause();
      audioElement.removeAttribute('src');
      audioElement.load();

      if (trackNameEl) trackNameEl.textContent = song.title;
      const artistaMostrato = song.artist || (eProtetto(song) ? 'GitHub Storage' : artistaDefault);
      if (artistNameEl) artistNameEl.textContent = artistaMostrato;
      aggiornaMediaSession(song, artistaMostrato);

      const parti = (url) => {
        audioElement.src = url;
        if (isPlaying) {
          const p = audioElement.play();
          if (p && p.catch) p.catch(() => {});
        }
      };

      if (!eProtetto(song)) {
        parti(song.audio_url);
        return;
      }

      caricamentoInCorso = true;
      scaricaBrano(song)
        .then((url) => {
          if (mio !== tokenCaricamento) return; // nel frattempo è stato scelto un altro brano
          caricamentoInCorso = false;
          parti(url);
        })
        .catch(async (error) => {
          if (mio !== tokenCaricamento) return;
          caricamentoInCorso = false;
          isPlaying = false;
          console.error('Errore riproduzione protetta:', error);
          await mostraMessaggio('Errore', 'Impossibile riprodurre il brano: ' + error.message);
        });
    }

    // =====================================================
    // BARRA LATERALE: HOME / PLAYLIST
    // =====================================================
    let currentView = 'home';
    let navHighlightBtn = navButtons.find(b => b.classList.contains('active')) || navButtons[0];
    let navTimer = null;
    let navFineTimer = null;
    let animandoNav = false;

    function posizionaEvidenza(btn) {
      if (!navHighlight || !btn) return;
      navHighlight.style.left = `${btn.offsetLeft}px`;
      navHighlight.style.top = `${btn.offsetTop}px`;
      navHighlight.style.width = `${btn.offsetWidth}px`;
      navHighlight.style.height = `${btn.offsetHeight}px`;
      navHighlightBtn = btn;
    }

    function fuoriSchermo(btn) {
      if (isMobile()) {
        return `translate(0px, ${-(btn.offsetTop + btn.offsetHeight + 16)}px)`;
      }
      const sb = sidebar.getBoundingClientRect();
      return `translate(${-(sb.left + btn.offsetLeft + btn.offsetWidth + 16)}px, 0px)`;
    }

    function impostaVista(nome) {
      currentView = nome;
      mainBody.classList.toggle('view-home', nome === 'home');
      mainBody.classList.toggle('view-playlists', nome === 'playlists');
      mainBody.classList.toggle('view-friends', nome === 'friends');
      if (nome === 'playlists') updateStack();
      else chiudiListaCanzoni();
      if (nome === 'friends') apriVistaAmici();
    }

    function selezionaNav(btn) {
      if (!btn) return;
      const nome = btn.dataset.view;
      if (nome === currentView) return;

      impostaVista(nome);
      clearTimeout(navTimer);
      clearTimeout(navFineTimer);
      animandoNav = true;

      navButtons.forEach(b => b.classList.remove('active'));
      navHighlight.style.transition = 'transform 0.22s cubic-bezier(0.4, 0, 1, 1)';
      navHighlight.style.transform = fuoriSchermo(navHighlightBtn);

      navTimer = setTimeout(() => {
        navHighlight.style.transition = 'none';
        posizionaEvidenza(btn);
        navHighlight.style.transform = fuoriSchermo(btn);
        void navHighlight.offsetWidth;

        btn.classList.add('active');
        navHighlight.style.transition = 'transform 0.38s cubic-bezier(0.22, 0.8, 0.3, 1)';
        navHighlight.style.transform = 'translate(0px, 0px)';
        navFineTimer = setTimeout(() => { animandoNav = false; }, 420);
      }, 230);
    }

    navButtons.forEach(btn => btn.addEventListener('click', () => selezionaNav(btn)));

    // Telefono: scorri sulla parte centrale dello schermo (non sul disco né sulle playlist)
    // scorri a sinistra -> sezione successiva (Home → Playlist → Amici) · a destra -> precedente
    (() => {
      const SOGLIA = 70;
      let x0 = 0;
      let y0 = 0;
      let valido = false;
      const vaiA = (nome) => selezionaNav(navButtons.find((b) => b.dataset.view === nome));

      mainBody.addEventListener('touchstart', (e) => {
        valido = isMobile() && e.touches.length === 1 && !e.target.closest('.mp-scene, .playlist-panel, .sidebar');
        if (valido) {
          x0 = e.touches[0].clientX;
          y0 = e.touches[0].clientY;
        }
      }, { passive: true });

      mainBody.addEventListener('touchend', (e) => {
        if (!valido) return;
        valido = false;
        const dx = e.changedTouches[0].clientX - x0;
        const dy = e.changedTouches[0].clientY - y0;
        if (Math.abs(dx) < SOGLIA || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        const ordineViste = ['home', 'playlists', 'friends'];
        const i = ordineViste.indexOf(currentView);
        const j = i + (dx < 0 ? 1 : -1);
        if (i >= 0 && j >= 0 && j < ordineViste.length) vaiA(ordineViste[j]);
      }, { passive: true });

      mainBody.addEventListener('touchcancel', () => { valido = false; }, { passive: true });
    })();

    function sincronizzaEvidenza(forza = false) {
      if (animandoNav && !forza) return;
      clearTimeout(navTimer);
      clearTimeout(navFineTimer);
      animandoNav = false;

      const btn = navButtons.find(b => b.dataset.view === currentView) || navButtons[0];
      navButtons.forEach(b => b.classList.toggle('active', b === btn));
      navHighlight.style.transition = 'none';
      navHighlight.style.transform = 'translate(0px, 0px)';
      posizionaEvidenza(btn);
    }

    sincronizzaEvidenza(true);
    requestAnimationFrame(() => requestAnimationFrame(() => sincronizzaEvidenza(true)));
    window.addEventListener('load', () => sincronizzaEvidenza(true));
    window.addEventListener('pageshow', () => sincronizzaEvidenza(true));
    window.addEventListener('orientationchange', () => setTimeout(() => sincronizzaEvidenza(true), 150));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) sincronizzaEvidenza(true);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => sincronizzaEvidenza());
    }
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => sincronizzaEvidenza()).observe(sidebar);
    }
    window.addEventListener('resize', () => {
      sincronizzaEvidenza();
      updateStack();
    });

    // =====================================================
    // LOGIN / REGISTRAZIONE
    // =====================================================
    function impostaAnteprima(url) {
      if (coverPreview) coverPreview.style.backgroundImage = url ? `url("${url}")` : '';
    }

    if (newPlaylistImage) {
      newPlaylistImage.addEventListener('change', () => {
        if (newPlaylistImage.files && newPlaylistImage.files[0]) {
          const file = newPlaylistImage.files[0];
          fileChosenName.textContent = file.name;
          impostaAnteprima(URL.createObjectURL(file));
        } else {
          fileChosenName.textContent = 'Nessun file selezionato';
          impostaAnteprima(null);
        }
      });
    }

    if (switchModeBtn) {
      switchModeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        isRegisterMode = !isRegisterMode;
        if (errorMsg) errorMsg.textContent = '';

        if (isRegisterMode) {
          if (usernameInput) usernameInput.style.display = 'block';
          if (submitBtn) submitBtn.textContent = 'Crea Account';
          if (switchText) switchText.textContent = 'Hai già un account?';
          switchModeBtn.textContent = 'Accedi';
        } else {
          if (usernameInput) usernameInput.style.display = 'none';
          if (submitBtn) submitBtn.textContent = 'Accedi';
          if (switchText) switchText.textContent = 'Non hai un account?';
          switchModeBtn.textContent = 'Registrati';
        }
      });
    }

    if (submitBtn) {
      submitBtn.addEventListener('click', async () => {
        const email = emailInput ? emailInput.value.trim() : '';
        const password = passwordInput ? passwordInput.value.trim() : '';
        const username = usernameInput ? usernameInput.value.trim() : '';
        if (errorMsg) errorMsg.textContent = '';

        if (!email || !password) {
          if (errorMsg) errorMsg.textContent = 'Inserisci email e password!';
          return;
        }

        if (isRegisterMode) {
          if (!username) {
            if (errorMsg) errorMsg.textContent = 'Scegli un nome utente!';
            return;
          }
          const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: { data: { username } }
          });
          if (error) {
            if (errorMsg) errorMsg.textContent = error.message;
          } else {
            aggiornaStatoUtente(data.user);
          }
        } else {
          const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password
          });
          if (error) {
            if (errorMsg) errorMsg.textContent = 'Email o password errati.';
          } else {
            aggiornaStatoUtente(data.user);
          }
        }
      });
    }

    async function controllaSessione() {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        aggiornaStatoUtente(session.user);
      }
    }

    function aggiornaStatoUtente(user) {
      currentUser = user;
      aggiornaAvatar(user);
      if (user) iniziaAmici(); else fermaAmici();
      if (authScreen) {
        if (user) {
          authScreen.style.display = 'none';
          caricaPlaylistUtente().then(() => {
  sincronizzaCanzoniDaGitHub();
});
        } else {
          authScreen.style.display = 'flex';
          playlistsData = [];
          selectedIndex = 0;
          renderPlaylistStack();
        }
      }
    }

    // =====================================================
    // GESTIONE RICERCA GLOBALE (CON CORRISPONDENZA PARZIALE)
    // =====================================================
    function chiudiRisultatiRicerca() {
      if (searchResultsEl) searchResultsEl.classList.remove('open');
    }

    function riproduciSingolaTraccia(song) {
      urlInRiproduzione = song.audio_url;
      evidenziaBranoCorrente();
      isPlaying = true;
      avviaCaricamento(song, 'Cloud Storage');
    }

    function mostraRisultatiRicerca(brani) {
      if (!searchResultsEl) return;
      searchResultsEl.innerHTML = '';

      if (brani.length === 0) {
        searchResultsEl.innerHTML = `<div class="search-empty">Nessuna canzone trovata</div>`;
        searchResultsEl.classList.add('open');
        return;
      }

      brani.forEach((brano) => {
        const row = document.createElement('div');
        row.className = 'search-result-item';

        const info = document.createElement('div');
        info.className = 'search-result-info';
        info.title = 'Clicca per ascoltare subito';
        info.innerHTML = `
          <span class="search-result-title">${brano.title}</span>
          <span class="search-result-artist">${brano.artist || 'Cloud Storage'}</span>
        `;
        info.addEventListener('click', () => {
          riproduciSingolaTraccia(brano);
          chiudiRisultatiRicerca();
        });

        const addBtn = document.createElement('button');
        addBtn.className = 'search-add-btn';
        addBtn.textContent = '+ Playlist';
        
        addBtn.addEventListener('click', (e) => {
          e.stopPropagation();

          document.querySelectorAll('.playlist-picker-dropdown').forEach(el => el.remove());

          if (playlistsData.length === 0) {
            mostraMessaggio('Nessuna playlist', 'Crea prima almeno una playlist!');
            return;
          }

          const btnRect = addBtn.getBoundingClientRect();

          const picker = document.createElement('div');
          picker.className = 'playlist-picker-dropdown';

          picker.style.top = `${btnRect.bottom + 6}px`;
          picker.style.left = `${Math.min(btnRect.right - 200, window.innerWidth - 210)}px`;

          playlistsData.forEach((pl) => {
            const plItem = document.createElement('div');
            plItem.className = 'playlist-picker-item';
            plItem.textContent = pl.name;

            plItem.addEventListener('click', async (evt) => {
              evt.stopPropagation();
              picker.remove();
              
              await aggiungiCanzoneAllaPlaylist(
                pl.id,
                brano.title,
                brano.artist || 'Cloud Storage',
                brano.audio_url
              );
              chiudiRisultatiRicerca();
            });

            picker.appendChild(plItem);
          });

          document.body.appendChild(picker);

          const chiudiPickerEsterno = (evt) => {
            if (!picker.contains(evt.target) && evt.target !== addBtn) {
              picker.remove();
              document.removeEventListener('click', chiudiPickerEsterno);
            }
          };
          setTimeout(() => {
            document.addEventListener('click', chiudiPickerEsterno);
          }, 10);
        });

        row.appendChild(info);
        row.appendChild(addBtn);
        searchResultsEl.appendChild(row);
      });

      searchResultsEl.classList.add('open');
    }

    if (searchInput) {
      let searchTimer = null;

      searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        const query = searchInput.value.trim().toLowerCase();

        if (query.length < 2) {
          chiudiRisultatiRicerca();
          return;
        }

        searchTimer = setTimeout(async () => {
          const trovati = [];
          const urlsVisti = new Set();

          const { data: dbSongs } = await supabase
            .from('songs')
            .select('*')
            .or(`title.ilike.%${query}%,artist.ilike.%${query}%`);

          if (dbSongs) {
            dbSongs.forEach((s) => {
              if (!urlsVisti.has(s.audio_url)) {
                urlsVisti.add(s.audio_url);
                trovati.push(s);
              }
            });
          }

          mostraRisultatiRicerca(trovati);
        }, 220);
      });

      searchInput.addEventListener('focus', () => {
        if (searchInput.value.trim().length >= 2 && searchResultsEl.children.length > 0) {
          searchResultsEl.classList.add('open');
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-container')) {
        chiudiRisultatiRicerca();
      }
    });

    // =====================================================
    // GESTIONE RIPRODUZIONE AUDIO E CANZONI
    // =====================================================
    // Tenere premuto (telefono) = come il tasto destro sul PC
    let bloccaClickFino = 0;
    document.addEventListener('click', (e) => {
      // dopo una pressione lunga il click di rilascio non deve chiudere il menu o selezionare
      if (Date.now() < bloccaClickFino) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);

    function aggiungiLongPress(el, alPressioneLunga) {
      const DURATA = 500;
      const TOLLERANZA = 10;
      let timer = null;
      let scattato = false;
      let x0 = 0;
      let y0 = 0;

      const annulla = () => { clearTimeout(timer); timer = null; };

      el.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) { annulla(); return; }
        scattato = false;
        x0 = e.touches[0].clientX;
        y0 = e.touches[0].clientY;
        timer = setTimeout(() => {
          timer = null;
          scattato = true;
          if (navigator.vibrate) navigator.vibrate(15);
          alPressioneLunga(x0, y0);
        }, DURATA);
      }, { passive: true });

      el.addEventListener('touchmove', (e) => {
        const t = e.touches[0];
        if (Math.hypot(t.clientX - x0, t.clientY - y0) > TOLLERANZA) annulla();
      }, { passive: true });

      el.addEventListener('touchend', () => {
        annulla();
        if (scattato) {
          bloccaClickFino = Date.now() + 450;
          scattato = false;
        }
      });
      el.addEventListener('touchcancel', annulla);
    }

    function ordinaBrani(lista) {
      return (lista || []).slice().sort((a, b) =>
        String(a.created_at || '').localeCompare(String(b.created_at || ''))
      );
    }

    // C'è un brano "attivo" nel player? (in riproduzione, o in pausa a metà)
    function branoInCorso() {
      return !!urlInRiproduzione && (!audioElement.paused || isPlaying || audioElement.currentTime > 0.5);
    }

    // Allinea la coda di riproduzione alla lista visualizzata senza toccare il brano in corso
    function sincronizzaCoda() {
      const corrente = playlistSongs[currentSongIndex];
      playlistSongs = listaVisualizzata.slice();
      let idx = playlistSongs.findIndex((s) => s.audio_url === urlInRiproduzione);
      if (idx < 0 && corrente && branoInCorso()) {
        // brano tolto dalla playlist mentre suona: resta in coda finché non finisce
        idx = Math.min(currentSongIndex, playlistSongs.length);
        playlistSongs.splice(idx, 0, corrente);
      }
      currentSongIndex = Math.max(0, idx);
      ricostruisciOrdine();
    }

    async function caricaCanzoniPlaylist(playlistId) {
      const mia = ++richiestaCanzoni;

      const { data: songs, error } = await supabase
        .from('songs')
        .select('*')
        .eq('playlist_id', playlistId);

      if (mia !== richiestaCanzoni) return; // nel frattempo è stata scelta un'altra playlist

      if (error) {
        console.error('Errore nel caricamento delle canzoni:', error);
        listaVisualizzata = [];
      } else {
        listaVisualizzata = ordinaBrani(songs);
      }
      renderListaCanzoni();

      // Se c'è un brano in riproduzione resta quello, anche cambiando playlist
      if (branoInCorso()) {
        if (idPlaylistCoda === playlistId) sincronizzaCoda();
        evidenziaBranoCorrente();
        return;
      }

      // Nessun brano attivo: prepara il primo della playlist scelta
      playlistSongs = listaVisualizzata.slice();
      idPlaylistCoda = playlistId;
      currentSongIndex = 0;
      ricostruisciOrdine();

      if (playlistSongs.length > 0) {
        caricaTraccia(0);
      } else {
        audioElement.pause();
        audioElement.src = '';
        isPlaying = false;
        urlInRiproduzione = null;
        evidenziaBranoCorrente();
        if (trackNameEl) trackNameEl.textContent = 'Nessuna canzone';
        if (artistNameEl) artistNameEl.textContent = '-';
      }
    }

    // Ricarica la lista (dopo aver aggiunto o tolto un brano) SENZA interrompere la riproduzione
    async function aggiornaListaCanzoni(playlistId) {
      const mia = ++richiestaCanzoni;

      const { data: songs, error } = await supabase
        .from('songs')
        .select('*')
        .eq('playlist_id', playlistId);

      if (mia !== richiestaCanzoni || error) {
        if (error) console.error('Errore aggiornamento lista:', error);
        return;
      }

      listaVisualizzata = ordinaBrani(songs);
      renderListaCanzoni();

      if (idPlaylistCoda === playlistId) {
        const eraVuota = playlistSongs.length === 0;
        sincronizzaCoda();
        // se la playlist era vuota, prepara subito il primo brano nel player
        if (eraVuota && playlistSongs.length > 0 && !branoInCorso()) caricaTraccia(0);
        else evidenziaBranoCorrente();
      }
    }

    // =====================================================
    // LISTA CANZONI (pannello "Brani")
    // =====================================================
    function renderListaCanzoni() {
      if (!songsList) return;

      const pl = playlistsData[selectedIndex];
      const n = listaVisualizzata.length;

      if (songsTitle) songsTitle.textContent = pl ? pl.name : 'Brani';
      if (songsCount) songsCount.textContent = pl ? `${n} ${n === 1 ? 'brano' : 'brani'}` : '';
      songsList.innerHTML = '';

      if (!pl || n === 0) {
        const vuoto = document.createElement('div');
        vuoto.className = 'songs-empty';
        vuoto.textContent = pl
          ? 'Nessuna canzone in questa playlist. Cerca un brano e aggiungilo con "+ Playlist".'
          : 'Crea una playlist per iniziare.';
        songsList.appendChild(vuoto);
        return;
      }

      listaVisualizzata.forEach((song, i) => {
        const row = document.createElement('div');
        row.className = 'song-row';
        row.dataset.index = String(i);

        const num = document.createElement('span');
        num.className = 'song-num';
        const numText = document.createElement('span');
        numText.className = 'song-num-text';
        numText.textContent = String(i + 1);
        const bars = document.createElement('span');
        bars.className = 'song-bars';
        bars.innerHTML = '<i></i><i></i><i></i>';
        num.appendChild(numText);
        num.appendChild(bars);

        const info = document.createElement('div');
        info.className = 'song-info';
        const title = document.createElement('span');
        title.className = 'song-title';
        title.textContent = song.title || 'Senza titolo';
        const artist = document.createElement('span');
        artist.className = 'song-artist';
        artist.textContent = song.artist || 'Artista sconosciuto';
        info.appendChild(title);
        info.appendChild(artist);

        row.appendChild(num);
        row.appendChild(info);
        row.addEventListener('click', () => riproduciDaLista(i));
        row.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          branoMenu = song;
          apriMenuBrano(e.clientX, e.clientY);
        });
        aggiungiLongPress(row, (x, y) => {
          branoMenu = song;
          apriMenuBrano(x, y);
        });
        songsList.appendChild(row);
      });

      evidenziaBranoCorrente();
    }

    function evidenziaBranoCorrente() {
      if (!songsList) return;
      let rigaCorrente = null;

      songsList.querySelectorAll('.song-row').forEach((row) => {
        const song = listaVisualizzata[Number(row.dataset.index)];
        const attiva = !!song && !!urlInRiproduzione && song.audio_url === urlInRiproduzione;
        row.classList.toggle('current', attiva);
        if (attiva) rigaCorrente = row;
      });

      // tiene visibile il brano in corso (scorre solo dentro la lista)
      if (rigaCorrente) {
        const top = rigaCorrente.offsetTop;
        const bottom = top + rigaCorrente.offsetHeight;
        if (top < songsList.scrollTop) {
          songsList.scrollTop = top - 8;
        } else if (bottom > songsList.scrollTop + songsList.clientHeight) {
          songsList.scrollTop = bottom - songsList.clientHeight + 8;
        }
      }
    }

    function riproduciDaLista(index) {
      const song = listaVisualizzata[index];
      if (!song) return;
      const pl = playlistsData[selectedIndex];

      // la coda diventa la playlist da cui ho scelto il brano
      playlistSongs = listaVisualizzata.slice();
      idPlaylistCoda = pl ? pl.id : null;
      currentSongIndex = index;
      ricostruisciOrdine();

      isPlaying = true;
      caricaTraccia(index);
    }

    function apriListaCanzoni() {
      if (songsPanel) songsPanel.classList.add('open');
      evidenziaBranoCorrente();
    }

    function chiudiListaCanzoni() {
      if (songsPanel) songsPanel.classList.remove('open');
    }

    async function aggiungiCanzoneAllaPlaylist(playlistId, title, artist, audioUrl) {
      // evita doppioni nella stessa playlist
      const { data: esistenti } = await supabase
        .from('songs')
        .select('id')
        .eq('playlist_id', playlistId)
        .eq('audio_url', audioUrl)
        .limit(1);

      if (esistenti && esistenti.length > 0) {
        await mostraMessaggio('Già presente', 'Questa canzone è già in questa playlist.');
        return;
      }

      const { error } = await supabase
        .from('songs')
        .insert([{ playlist_id: playlistId, title, artist, audio_url: audioUrl }]);

      if (error) {
        await mostraMessaggio('Errore', error.message);
        return;
      }

      // se la playlist è quella aperta, aggiorna subito la lista
      const aperta = playlistsData[selectedIndex];
      if (aperta && aperta.id === playlistId) {
        await aggiornaListaCanzoni(playlistId);
      }
    }

    function caricaTraccia(index) {
      if (!playlistSongs[index]) return;
      currentSongIndex = index;
      const song = playlistSongs[currentSongIndex];
      urlInRiproduzione = song.audio_url;
      evidenziaBranoCorrente();
      avviaCaricamento(song);
    }

    function togglePlay() {
      if (playlistSongs.length === 0 && !urlInRiproduzione) {
        mostraMessaggio('Nessuna traccia', 'Questa playlist non ha ancora canzoni!');
        return;
      }

      if (isPlaying) {
        audioElement.pause();
        isPlaying = false;
        return;
      }

      isPlaying = true;
      if (caricamentoInCorso) return; // parte da sola appena il brano è scaricato
      if (!audioElement.src && playlistSongs.length > 0) {
        caricaTraccia(currentSongIndex);
        return;
      }
      const p = audioElement.play();
      if (p && p.catch) p.catch(() => {});
    }

    if (playPauseBtn) playPauseBtn.addEventListener('click', togglePlay);

    // =====================================================
    // CASUALE / RIPETI / AVANTI / INDIETRO
    // =====================================================
    let shuffleOn = false;
    let repeatMode = 'off';
    let ordine = [];
    let posizione = 0;

    function mescola(lista) {
      for (let i = lista.length - 1; i > 0; i--) {
        const k = Math.floor(Math.random() * (i + 1));
        [lista[i], lista[k]] = [lista[k], lista[i]];
      }
      return lista;
    }

    function ricostruisciOrdine() {
      ordine = playlistSongs.map((_, i) => i);
      if (shuffleOn && ordine.length > 1) {
        mescola(ordine);
        const k = ordine.indexOf(currentSongIndex);
        if (k > 0) [ordine[0], ordine[k]] = [ordine[k], ordine[0]];
      }
      posizione = Math.max(0, ordine.indexOf(currentSongIndex));
    }

    function vaiAvanti(fineNaturale = false) {
      if (playlistSongs.length === 0 || ordine.length === 0) return;
      let nuova = posizione + 1;

      if (nuova >= ordine.length) {
        if (fineNaturale && repeatMode === 'off') {
          audioElement.pause();
          isPlaying = false;
          posizione = 0;
          caricaTraccia(ordine[0]);
          return;
        }
        if (shuffleOn) {
          ricostruisciOrdine();
          nuova = ordine.length > 1 ? 1 : 0;
        } else {
          nuova = 0;
        }
      }

      posizione = nuova;
      caricaTraccia(ordine[posizione]);
    }

    function vaiIndietro(forza = false) {
      if (playlistSongs.length === 0 || ordine.length === 0) return;
      if (!forza && audioElement.currentTime > 3) {
        audioElement.currentTime = 0;
        return;
      }
      posizione = (posizione - 1 + ordine.length) % ordine.length;
      caricaTraccia(ordine[posizione]);
    }

    if (nextBtn) nextBtn.addEventListener('click', () => vaiAvanti(false));
    if (prevBtn) prevBtn.addEventListener('click', () => vaiIndietro(false));

    function toggleShuffle() {
      shuffleOn = !shuffleOn;
      shuffleBtn.classList.toggle('on', shuffleOn);
      shuffleBtn.setAttribute('aria-pressed', String(shuffleOn));
      ricostruisciOrdine();
      mostraToast(shuffleOn ? 'Casuale attivo' : 'Casuale disattivato');
      prefetchProssima();
    }

    // spento -> ripeti playlist -> ripeti brano -> spento
    function ciclaRipeti() {
      repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
      repeatBtn.dataset.mode = repeatMode;
      repeatBtn.classList.toggle('on', repeatMode !== 'off');
      repeatBtn.setAttribute('aria-pressed', String(repeatMode !== 'off'));
      mostraToast(repeatMode === 'all' ? 'Ripeti playlist' : repeatMode === 'one' ? 'Ripeti brano' : 'Ripeti disattivato');
      prefetchProssima();
    }

    shuffleBtn.addEventListener('click', toggleShuffle);
    repeatBtn.addEventListener('click', ciclaRipeti);

    audioElement.addEventListener('ended', () => {
      if (repeatMode === 'one') {
        audioElement.currentTime = 0;
        audioElement.play();
        return;
      }
      vaiAvanti(true);
    });

    // =====================================================
    // ARCO DELLA DURATA, VINILE, SCRATCH AUDIO, VOLUME
    // =====================================================
    const clamp01 = (x) => Math.min(Math.max(x, 0), 1);

    function aggiornaProgresso(p, corrente = 0, durata = 0) {
      p = clamp01(p || 0);
      // PC
      if (arcFill) arcFill.style.width = `${p * 100}%`;
      if (arcThumb) arcThumb.style.left = `${p * 100}%`;
      if (timeRemainingEl) timeRemainingEl.textContent = formatoTempo(Math.max(0, durata));
      // telefono
      if (arcFillM) {
        arcFillM.style.strokeDasharray = `${p * 100} 200`;
        arcFillM.style.visibility = p <= 0.001 ? 'hidden' : 'visible';
      }
      if (arcThumbM) {
        const th = (ARC.sinistra - p * (ARC.sinistra - ARC.destra)) * Math.PI / 180;
        arcThumbM.setAttribute('cx', (ARC.cx + ARC.r * Math.cos(th)).toFixed(2));
        arcThumbM.setAttribute('cy', (ARC.cy - ARC.r * Math.sin(th)).toFixed(2));
      }
      if (timeRemainingElM) timeRemainingElM.textContent = '-' + formatoTempo(Math.max(0, durata - corrente));
      timeCurrentEl.textContent = formatoTempo(corrente);
    }

    const scrub = { attivo: false, eraInRiproduzione: false, targetSec: 0, visPos: 0 };
    let progressoTrascinato = 0;

    audioElement.addEventListener('timeupdate', () => {
      if (scrub.attivo) return;
      const d = audioElement.duration;
      if (d && isFinite(d)) {
        aggiornaProgresso(audioElement.currentTime / d, audioElement.currentTime, d);
      }
    });

    audioElement.addEventListener('loadedmetadata', () => {
      const d = audioElement.duration;
      if (d && isFinite(d)) aggiornaProgresso(0, 0, d);
    });

    const GRADI_AL_SEC = 360 / 3.2;
    let angolo = 0;
    let spinRAF = null;
    let spinUltimoT = 0;

    function cicloSpin(t) {
      const dt = Math.min((t - spinUltimoT) / 1000, 0.1);
      spinUltimoT = t;

      if (scrub.attivo) {
        const prima = scrub.visPos;
        scrub.visPos += (scrub.targetSec - scrub.visPos) * (1 - Math.exp(-dt / 0.06));
        const max = 1500 * dt;
        angolo += Math.min(Math.max((scrub.visPos - prima) * GRADI_AL_SEC, -max), max);
      } else if (!audioElement.paused) {
        angolo += GRADI_AL_SEC * dt;
      } else {
        spinRAF = null;
        return;
      }

      if (vinylEl) vinylEl.style.transform = `rotate(${angolo % 360}deg)`;
      spinRAF = requestAnimationFrame(cicloSpin);
    }

    function avviaSpin() {
      if (spinRAF) return;
      spinUltimoT = performance.now();
      spinRAF = requestAnimationFrame(cicloSpin);
    }

    function aggiornaUIRiproduzione() {
      const suona = !audioElement.paused || (scrub.attivo && scrub.eraInRiproduzione);
      if (vinylPlayer) vinylPlayer.classList.toggle('playing', suona);
      if (songsList) songsList.classList.toggle('is-playing', suona);
      if (!audioElement.paused) avviaSpin();
    }
    ['play', 'playing', 'pause', 'ended'].forEach((ev) =>
      audioElement.addEventListener(ev, aggiornaUIRiproduzione)
    );

    const scratch = {
      ctx: null, gain: null, proc: null,
      data: null, sr: 44100, url: null,
      pos: NaN, target: 0, timerStacco: null
    };

    function creaContestoScratch() {
      if (scratch.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      scratch.ctx = new AC();
      scratch.gain = scratch.ctx.createGain();
      scratch.gain.connect(scratch.ctx.destination);
      scratch.proc = scratch.ctx.createScriptProcessor(1024, 1, 2);
      scratch.proc.onaudioprocess = elaboraScratch;
    }

    async function preparaScratch(url) {
      if (!url || scratch.url === url) return;
      scratch.url = url;
      scratch.data = null;
      try {
        creaContestoScratch();
        if (!scratch.ctx) return;
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const grezzo = await resp.arrayBuffer();
        if (grezzo.byteLength > 60 * 1024 * 1024) return;
        const buf = await scratch.ctx.decodeAudioData(grezzo);
        if (scratch.url !== url) return;

        const mono = new Float32Array(buf.length);
        const canali = buf.numberOfChannels;
        for (let c = 0; c < canali; c++) {
          const d = buf.getChannelData(c);
          for (let i = 0; i < d.length; i++) mono[i] += d[i] / canali;
        }
        scratch.data = mono;
        scratch.sr = buf.sampleRate;
      } catch (err) {
        console.warn('Scratch audio non disponibile:', err);
      }
    }

    function elaboraScratch(e) {
      const L = e.outputBuffer.getChannelData(0);
      const R = e.outputBuffer.getChannelData(1);
      const data = scratch.data;

      if (!scrub.attivo || !data) {
        L.fill(0);
        R.fill(0);
        return;
      }

      const sr = scratch.sr;
      const n = data.length;
      const k = 1 / (0.045 * sr);
      const MAX_RATE = 8;
      let pos = scratch.pos;
      const target = scratch.target;
      if (!(pos >= 0)) pos = target;

      const lagMax = 1.5 * sr;
      if (target - pos > lagMax) pos = target - lagMax;
      else if (pos - target > lagMax) pos = target + lagMax;

      for (let i = 0; i < L.length; i++) {
        let rate = (target - pos) * k;
        if (rate > MAX_RATE) rate = MAX_RATE;
        else if (rate < -MAX_RATE) rate = -MAX_RATE;
        pos += rate;
        if (pos < 0) pos = 0;
        else if (pos > n - 2) pos = n - 2;

        const i0 = pos | 0;
        const f = pos - i0;
        const campione = data[i0] * (1 - f) + data[i0 + 1] * f;
        const g = Math.min(1, Math.abs(rate) * 2.5);
        L[i] = R[i] = campione * g;
      }
      scratch.pos = pos;
    }

    audioElement.addEventListener('playing', prefetchProssima);

    audioElement.addEventListener('playing', () => {
      const url = audioElement.currentSrc || audioElement.src;
      setTimeout(() => {
        if (url === (audioElement.currentSrc || audioElement.src)) preparaScratch(url);
      }, 1200);
    });

    audioElement.addEventListener('emptied', () => {
      scratch.data = null;
      scratch.url = null;
      aggiornaProgresso(0, 0, 0);
      aggiornaUIRiproduzione();
    });

    // posizione (0..1) del puntatore: lungo la barra (PC) o lungo l'arco (telefono)
    function progressoDaEvento(e) {
      const el = e.currentTarget || arcHit;
      if (arcHitM && el === arcHitM && arcSvgM) {
        const r = arcSvgM.getBoundingClientRect();
        const k = r.width / 276;
        const x = (e.clientX - r.left) / k - ARC.cx;
        const y = (e.clientY - r.top) / k - ARC.cy;
        let th = Math.atan2(-y, x) * 180 / Math.PI;
        if (th < -90) th += 360;
        return clamp01((ARC.sinistra - th) / (ARC.sinistra - ARC.destra));
      }
      const r = el.getBoundingClientRect();
      return clamp01((e.clientX - r.left) / r.width);
    }

    function iniziaScrub() {
      const d = audioElement.duration;
      if (!d || !isFinite(d)) return false;

      scrub.attivo = true;
      scrub.eraInRiproduzione = !audioElement.paused;
      scrub.targetSec = scrub.visPos = audioElement.currentTime;
      progressoTrascinato = audioElement.currentTime / d;
      audioElement.pause();

      creaContestoScratch();
      preparaScratch(audioElement.currentSrc || audioElement.src);
      if (scratch.ctx) {
        clearTimeout(scratch.timerStacco);
        scratch.ctx.resume();
        const g = scratch.gain.gain;
        g.cancelScheduledValues(0);
        g.value = audioElement.volume;
        scratch.pos = scratch.data ? progressoTrascinato * (scratch.data.length - 1) : NaN;
        scratch.target = scratch.pos;
        try { scratch.proc.connect(scratch.gain); } catch (_) {}
      }
      aggiornaUIRiproduzione();
      avviaSpin();
      return true;
    }

    function muoviScrub(e) {
      const d = audioElement.duration;
      progressoTrascinato = clamp01(progressoDaEvento(e));
      aggiornaProgresso(progressoTrascinato, progressoTrascinato * d, d);
      scrub.targetSec = progressoTrascinato * d;
      if (scratch.data) scratch.target = progressoTrascinato * (scratch.data.length - 1);
    }

    function finisciScrub() {
      if (!scrub.attivo) return;
      scrub.attivo = false;

      const d = audioElement.duration;
      if (d && isFinite(d)) audioElement.currentTime = progressoTrascinato * d;

      if (scratch.ctx && scratch.gain) {
        const g = scratch.gain.gain;
        const t = scratch.ctx.currentTime;
        g.cancelScheduledValues(t);
        g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(0, t + 0.04);
        scratch.timerStacco = setTimeout(() => {
          try { scratch.proc.disconnect(); } catch (_) {}
        }, 90);
      }

      if (scrub.eraInRiproduzione) {
        const p = audioElement.play();
        if (p && p.catch) p.catch(() => {});
      }
      aggiornaUIRiproduzione();
    }

    // Gesti sul disco (telefono): tocco = play/pausa · due dita = casuale
    // swipe destra/sinistra = precedente/successiva · swipe in basso = ripeti (playlist -> brano -> spento)
    (() => {
      const scena = document.getElementById('mp-scene');
      if (!scena) return;

      const SOGLIA_MOVIMENTO = 12; // px: oltre questo non è più un tocco
      const SOGLIA_SWIPE = 50;     // px

      const punti = new Map();
      let g = null;

      function chiudiGesto() {
        punti.clear();
        g = null;
      }

      scena.addEventListener('pointerdown', (e) => {
        if (scrub.attivo) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        try { scena.setPointerCapture(e.pointerId); } catch (_) {}
        punti.set(e.pointerId, { x0: e.clientX, y0: e.clientY });

        if (punti.size === 1) {
          g = { x0: e.clientX, y0: e.clientY, t0: performance.now(), mosso: false, multi: false };
        } else if (g) {
          g.multi = true;
        }
        e.preventDefault();
      });

      scena.addEventListener('pointermove', (e) => {
        const p = punti.get(e.pointerId);
        if (!p || !g) return;
        const soglia = g.multi ? 25 : SOGLIA_MOVIMENTO;
        if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > soglia) g.mosso = true;
      });

      function fineGesto(e) {
        const p = punti.get(e.pointerId);
        if (!p || !g) { punti.delete(e.pointerId); return; }
        punti.delete(e.pointerId);
        try { scena.releasePointerCapture(e.pointerId); } catch (_) {}
        const annullato = e.type === 'pointercancel';

        if (g.multi) {
          if (punti.size === 0) {
            const durata = performance.now() - g.t0;
            if (!annullato && !g.mosso && durata < 600) toggleShuffle();
            chiudiGesto();
          }
          return;
        }

        const dx = e.clientX - g.x0;
        const dy = e.clientY - g.y0;

        if (!annullato) {
          if (!g.mosso) {
            togglePlay();
          } else if (Math.abs(dx) >= SOGLIA_SWIPE && Math.abs(dx) > Math.abs(dy) * 1.2) {
            if (dx > 0) vaiIndietro(true); else vaiAvanti(false);
          } else if (dy >= SOGLIA_SWIPE && Math.abs(dy) > Math.abs(dx) * 1.2) {
            ciclaRipeti();
          }
        }
        chiudiGesto();
      }

      scena.addEventListener('pointerup', fineGesto);
      scena.addEventListener('pointercancel', fineGesto);
    })();

    [arcHit, arcHitM].forEach((hit) => {
      if (!hit) return;
      hit.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); // sull'arco non valgono i gesti del disco
        if (!iniziaScrub()) return;
        hit.setPointerCapture(e.pointerId);
        muoviScrub(e);
        e.preventDefault();
      });
      hit.addEventListener('pointermove', (e) => { if (scrub.attivo) muoviScrub(e); });
      hit.addEventListener('pointerup', finisciScrub);
      hit.addEventListener('pointercancel', finisciScrub);
    });

    function aggiornaVolumeUI(v) {
      if (volFill) volFill.style.width = `${v * 100}%`;
      if (volThumb) volThumb.style.left = `${v * 100}%`;
    }

    // pos = posizione dello slider (0..1); il volume reale segue una curva, così 100% è la fine della barra
    function impostaVolume(pos) {
      pos = clamp01(pos);
      const v = Math.pow(pos, CURVA_VOLUME);
      audioElement.volume = v;
      aggiornaVolumeUI(pos);
      if (scratch.gain && scrub.attivo) scratch.gain.gain.value = v;
      try { localStorage.setItem('candy-volume-pos', String(pos)); } catch (_) {}
    }

    let trascinandoVol = false;
    if (volHit) {
      volHit.addEventListener('pointerdown', (e) => {
        trascinandoVol = true;
        volHit.setPointerCapture(e.pointerId);
        impostaVolume(progressoDaEvento(e));
        e.preventDefault();
      });
      volHit.addEventListener('pointermove', (e) => { if (trascinandoVol) impostaVolume(progressoDaEvento(e)); });
      const fineVol = () => { trascinandoVol = false; };
      volHit.addEventListener('pointerup', fineVol);
      volHit.addEventListener('pointercancel', fineVol);
    }

    let volumeIniziale = 1;
    try {
      const salvatoPos = parseFloat(localStorage.getItem('candy-volume-pos'));
      const vecchio = parseFloat(localStorage.getItem('candy-volume')); // vecchio volume lineare
      if (!isNaN(salvatoPos)) volumeIniziale = salvatoPos;
      else if (!isNaN(vecchio)) volumeIniziale = Math.pow(clamp01(vecchio), 1 / CURVA_VOLUME);
    } catch (_) {}
    impostaVolume(volumeIniziale);

    function formatoTempo(secondi) {
      const min = Math.floor(secondi / 60);
      const sec = Math.floor(secondi % 60);
      return `${min}:${sec < 10 ? '0' : ''}${sec}`;
    }

    // =====================================================
    // PLAYLIST
    // =====================================================
    async function caricaPlaylistUtente() {
      if (!currentUser || !playlistsColumn) return;

      const { data: playlists, error } = await supabase
        .from('playlists')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Errore nel caricamento playlist:', error);
        return;
      }

      playlistsData = playlists || [];
      if (selectedIndex > playlistsData.length - 1) {
        selectedIndex = Math.max(0, playlistsData.length - 1);
      }
      renderPlaylistStack();

      if (playlistsData[selectedIndex]) {
        caricaCanzoniPlaylist(playlistsData[selectedIndex].id);
      }
    }

    function renderPlaylistStack() {
      if (!playlistsColumn) return;
      playlistsColumn.innerHTML = '';
      cardElements = [];

      if (playlistsData.length === 0) {
        playlistsColumn.style.height = '72px';
        playlistsColumn.innerHTML = `<div class="stack-empty">Nessuna playlist</div>`;
        listaVisualizzata = [];
        renderListaCanzoni();
        return;
      }

      playlistsData.forEach((pl, index) => {
        const card = document.createElement('div');
        card.className = `stack-card playlist-card ${pl.color_class || 'pink-bg-1'}`;
        card.title = pl.name;

        if (pl.image_url) {
          card.style.backgroundImage = `url("${pl.image_url}")`;
        } else {
          card.textContent = '♪';
        }

        const nomeEl = document.createElement('span');
        nomeEl.className = 'card-name';
        nomeEl.textContent = pl.name;
        card.appendChild(nomeEl);

        card.addEventListener('click', () => {
          selectedIndex = index;
          updateStack();
          caricaCanzoniPlaylist(pl.id);
        });

        card.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          activeContextMenuPlaylistId = pl.id;
          apriMenuContestuale(e.clientX, e.clientY);
        });

        aggiungiLongPress(card, (x, y) => {
          activeContextMenuPlaylistId = pl.id;
          apriMenuContestuale(x, y);
        });

        playlistsColumn.appendChild(card);
        cardElements.push(card);
      });

      updateStack();
    }

    function updateStack() {
      if (!playlistsColumn || cardElements.length === 0) return;

      playlistsColumn.style.width = '';
      playlistsColumn.style.height = '';
      const size = playlistsColumn.offsetWidth;
      if (size === 0) return;

      const horizontal = true; // le playlist scorrono sempre in orizzontale (PC e telefono)
      const peek = size * PEEK_RATIO;
      const step = peek - (size * SHRINK) / 2;
      const area = playlistsColumn.parentElement.clientWidth - ADD_SPACE_H;

      const maxLevels = Math.max(0, Math.floor((area - size) / (2 * step)));
      const L = Math.min(MAX_VISIBLE, cardElements.length - 1, maxLevels);

      const total = size + 2 * L * step;
      if (horizontal) playlistsColumn.style.width = `${total}px`;
      else playlistsColumn.style.height = `${total}px`;
      const base = L * step;

      cardElements.forEach((card, i) => {
        const rank = i - selectedIndex;
        const abs = Math.abs(rank);
        const level = Math.sign(rank) * Math.min(abs, L);
        const visible = abs <= L;
        const offset = base + level * peek;
        const move = horizontal ? `translateX(${offset}px)` : `translateY(${offset}px)`;

        card.style.transform = `${move} scale(${1 - Math.abs(level) * SHRINK})`;
        card.style.zIndex = String(100 - abs);
        card.style.filter = `brightness(${1 - Math.abs(level) * 0.14})`;
        card.style.opacity = visible ? '1' : '0';
        card.style.pointerEvents = visible ? 'auto' : 'none';
      });
    }

    function muoviSelezione(direzione) {
      if (cardElements.length === 0) return;
      const nuovo = Math.min(Math.max(selectedIndex + direzione, 0), cardElements.length - 1);
      if (nuovo !== selectedIndex) {
        selectedIndex = nuovo;
        updateStack();
        if (playlistsData[selectedIndex]) {
          caricaCanzoniPlaylist(playlistsData[selectedIndex].id);
        }
      }
    }

    function apriMenuContestuale(x, y) {
      if (!contextMenu) return;
      if (songMenu) songMenu.classList.remove('open');
      const w = 156, h = 84;
      const left = Math.min(x, window.innerWidth - w - 8);
      const top = Math.min(y, window.innerHeight - h - 8);
      contextMenu.style.left = `${left}px`;
      contextMenu.style.top = `${top}px`;
      contextMenu.classList.add('open');
    }

    function chiudiMenuContestuale() {
      if (contextMenu) contextMenu.classList.remove('open');
      if (songMenu) songMenu.classList.remove('open');
    }

    // menu del tasto destro sulle canzoni
    const songMenu = document.getElementById('song-context-menu');
    const ctxSongRemove = document.getElementById('ctx-song-remove');
    let branoMenu = null;

    function apriMenuBrano(x, y) {
      if (!songMenu) return;
      chiudiMenuContestuale();
      const w = 200, h = 44;
      songMenu.style.left = `${Math.min(x, window.innerWidth - w - 8)}px`;
      songMenu.style.top = `${Math.min(y, window.innerHeight - h - 8)}px`;
      songMenu.classList.add('open');
    }

    document.addEventListener('click', chiudiMenuContestuale);

    const panel = document.querySelector('.playlist-panel');
    if (panel) {
      let lastWheel = 0;
      panel.addEventListener('wheel', (e) => {
        e.preventDefault();

        const now = Date.now();
        if (now - lastWheel < WHEEL_COOLDOWN) return;
        lastWheel = now;

        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        let dir = d > 0 ? 1 : -1;
        if (WHEEL_INVERT) dir = -dir;
        muoviSelezione(dir);
      }, { passive: false });

      let touchStartY = null;
      let touchStartX = null;
      panel.addEventListener('touchstart', (e) => {
        touchStartY = e.touches[0].clientY;
        touchStartX = e.touches[0].clientX;
      }, { passive: true });

      panel.addEventListener('touchend', (e) => {
        if (touchStartY === null) return;
        const dy = e.changedTouches[0].clientY - touchStartY;
        const dx = e.changedTouches[0].clientX - touchStartX;
        touchStartY = null;
        touchStartX = null;

        const delta = dx;
        const trasversale = dy;
        if (Math.abs(delta) < 30 || Math.abs(delta) < Math.abs(trasversale)) return;
        let dir = delta < 0 ? 1 : -1;
        if (WHEEL_INVERT) dir = -dir;
        muoviSelezione(dir);
      }, { passive: true });
    }

    if (ctxEdit) {
      ctxEdit.addEventListener('click', () => {
        const pl = playlistsData.find(p => p.id === activeContextMenuPlaylistId);
        if (pl) apriModalPlaylist(true, pl);
      });
    }

    if (ctxDelete) {
      ctxDelete.addEventListener('click', async () => {
        const idDaEliminare = activeContextMenuPlaylistId;
        const ok = await chiediConferma({
          titolo: 'Eliminare la playlist?',
          testo: 'L\'azione non si può annullare.',
          conferma: 'Elimina',
          pericolo: true
        });
        if (!ok) return;

        const { error } = await supabase
          .from('playlists')
          .delete()
          .eq('id', idDaEliminare);

        if (error) {
          await mostraMessaggio('Errore durante l\'eliminazione', error.message);
        } else {
          caricaPlaylistUtente();
        }
      });
    }

    if (addPlaylistBtn) {
      addPlaylistBtn.addEventListener('click', () => apriModalPlaylist(false));
    }

    function apriModalPlaylist(isEdit = false, playlistData = null) {
      if (!playlistModal) return;

      if (isEdit && playlistData) {
        editingPlaylistId = playlistData.id;
        modalTitle.textContent = 'Modifica playlist';
        newPlaylistInput.value = playlistData.name;
        savePlaylistBtn.textContent = 'Salva';
        impostaAnteprima(playlistData.image_url || null);
      } else {
        editingPlaylistId = null;
        modalTitle.textContent = 'Nuova playlist';
        newPlaylistInput.value = '';
        savePlaylistBtn.textContent = 'Crea';
        impostaAnteprima(null);
      }
      if (newPlaylistImage) newPlaylistImage.value = '';
      if (fileChosenName) fileChosenName.textContent = 'Nessun file selezionato';

      playlistModal.classList.add('open');
      setTimeout(() => newPlaylistInput.focus(), 80);
    }

    function chiudiModalPlaylist() {
      if (playlistModal) playlistModal.classList.remove('open');
    }

    if (cancelPlaylistBtn) {
      cancelPlaylistBtn.addEventListener('click', chiudiModalPlaylist);
    }

    if (playlistModal) {
      playlistModal.addEventListener('click', (e) => {
        if (e.target === playlistModal) chiudiModalPlaylist();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        chiudiModalPlaylist();
        chiudiMenuContestuale();
        chiudiRisultatiRicerca();
      }
    });

    if (newPlaylistInput) {
      newPlaylistInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && savePlaylistBtn) savePlaylistBtn.click();
      });
    }

    if (savePlaylistBtn) {
      savePlaylistBtn.addEventListener('click', async () => {
        const nome = newPlaylistInput.value.trim();
        if (!nome || !currentUser) return;

        savePlaylistBtn.textContent = editingPlaylistId ? 'Salvataggio...' : 'Creazione...';
        savePlaylistBtn.disabled = true;

        let imageUrl = undefined;
        if (newPlaylistImage && newPlaylistImage.files && newPlaylistImage.files[0]) {
          const file = newPlaylistImage.files[0];
          imageUrl = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.readAsDataURL(file);
          });
        }

        let messaggioErrore = null;

        if (editingPlaylistId) {
          const updateData = { name: nome };
          if (imageUrl !== undefined) updateData.image_url = imageUrl;

          const { error } = await supabase
            .from('playlists')
            .update(updateData)
            .eq('id', editingPlaylistId);

          if (error) messaggioErrore = { titolo: 'Errore nella modifica', testo: error.message };
        } else {
          const colori = ['pink-bg-1', 'pink-bg-2', 'pink-bg-3', 'pink-bg-4'];
          const coloreCasuale = colori[Math.floor(Math.random() * colori.length)];

          const { error } = await supabase
            .from('playlists')
            .insert([{
              user_id: currentUser.id,
              name: nome,
              color_class: coloreCasuale,
              image_url: imageUrl || null
            }]);

          if (error) {
            messaggioErrore = { titolo: 'Errore nella creazione', testo: error.message };
          } else {
            selectedIndex = 0;
          }
        }

        savePlaylistBtn.textContent = editingPlaylistId ? 'Salva' : 'Crea';
        savePlaylistBtn.disabled = false;
        chiudiModalPlaylist();
        caricaPlaylistUtente();

        if (messaggioErrore) {
          await mostraMessaggio(messaggioErrore.titolo, messaggioErrore.testo);
        }
      });
    }

    // =====================================================
    // MENU PROFILO + MODIFICA PROFILO
    // =====================================================
    // Per la foto serve un bucket pubblico "avatars" su Supabase Storage
    // (vedi SQL fornito a parte). Nei metadati dell'utente salviamo solo l'URL.
    const AVATAR_BUCKET = 'avatars';
    const AVATAR_DEFAULT = 'icons/profilo.png';
    const AVATAR_SIZE = 256;

    const profileWrap = document.getElementById('profile-wrap');
    const profileBtn = document.getElementById('user-profile-btn');
    const profileMenu = document.getElementById('profile-menu');
    const pmProfile = document.getElementById('pm-profile');
    const pmLogout = document.getElementById('pm-logout');
    const userAvatar = document.getElementById('user-avatar');

    const profileModal = document.getElementById('profile-modal');
    const profileUsername = document.getElementById('profile-username');
    const profileImage = document.getElementById('profile-image');
    const profilePreview = document.getElementById('profile-preview');
    const profileFileName = document.getElementById('profile-file-name');
    const profileCancel = document.getElementById('profile-cancel');
    const profileSave = document.getElementById('profile-save');

    let anteprimaProfiloUrl = null;

    function nomeUtente(user) {
      const meta = user && user.user_metadata;
      if (meta && meta.username) return meta.username;
      return user && user.email ? user.email.split('@')[0] : '';
    }

    function aggiornaAvatar(user) {
      if (!userAvatar) return;
      const url = user && user.user_metadata && user.user_metadata.avatar_url;
      userAvatar.src = url || AVATAR_DEFAULT;
    }

    if (userAvatar) {
      userAvatar.addEventListener('error', () => {
        if (!userAvatar.src.endsWith(AVATAR_DEFAULT)) userAvatar.src = AVATAR_DEFAULT;
      });
    }

    function impostaAnteprimaProfilo(url) {
      if (!profilePreview) return;
      profilePreview.style.backgroundImage = `url("${url || AVATAR_DEFAULT}")`;
    }

    // ritaglia al centro in un quadrato e rimpicciolisce (evita upload da diversi MB)
    function ridimensionaFoto(file, size = AVATAR_SIZE) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const lato = Math.min(img.naturalWidth, img.naturalHeight);
          const sx = (img.naturalWidth - lato) / 2;
          const sy = (img.naturalHeight - lato) / 2;
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = size;
          canvas.getContext('2d').drawImage(img, sx, sy, lato, lato, 0, 0, size, size);
          URL.revokeObjectURL(url);
          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('Immagine non valida'))),
            'image/jpeg',
            0.88
          );
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error('Impossibile leggere l\'immagine'));
        };
        img.src = url;
      });
    }

    // ---- tendina ----
    function chiudiMenuProfilo() {
      if (!profileMenu) return;
      profileMenu.classList.remove('open');
      if (profileBtn) profileBtn.setAttribute('aria-expanded', 'false');
    }

    function apriMenuProfilo() {
      if (!profileMenu) return;
      chiudiMenuContestuale();
      profileMenu.classList.add('open');
      if (profileBtn) profileBtn.setAttribute('aria-expanded', 'true');
    }

    if (profileBtn) {
      profileBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (profileMenu.classList.contains('open')) chiudiMenuProfilo();
        else apriMenuProfilo();
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#profile-wrap')) chiudiMenuProfilo();
    });

    // ---- finestra profilo ----
    function apriModalProfilo() {
      if (!currentUser || !profileModal) return;
      chiudiMenuProfilo();
      profileUsername.value = nomeUtente(currentUser);
      profileImage.value = '';
      profileFileName.textContent = 'Nessun file selezionato';
      if (anteprimaProfiloUrl) {
        URL.revokeObjectURL(anteprimaProfiloUrl);
        anteprimaProfiloUrl = null;
      }
      impostaAnteprimaProfilo(currentUser.user_metadata && currentUser.user_metadata.avatar_url);
      profileSave.disabled = false;
      profileSave.textContent = 'Salva';
      profileModal.classList.add('open');
      setTimeout(() => profileUsername.focus(), 60);
    }

    function chiudiModalProfilo() {
      if (profileModal) profileModal.classList.remove('open');
    }

    if (pmProfile) pmProfile.addEventListener('click', apriModalProfilo);

    if (pmLogout) {
      pmLogout.addEventListener('click', async () => {
        chiudiMenuProfilo();
        await segnaOffline();
        await supabase.auth.signOut();
        aggiornaStatoUtente(null);
      });
    }

    if (profileImage) {
      profileImage.addEventListener('change', () => {
        const file = profileImage.files && profileImage.files[0];
        if (anteprimaProfiloUrl) {
          URL.revokeObjectURL(anteprimaProfiloUrl);
          anteprimaProfiloUrl = null;
        }
        if (file) {
          profileFileName.textContent = file.name;
          anteprimaProfiloUrl = URL.createObjectURL(file);
          impostaAnteprimaProfilo(anteprimaProfiloUrl);
        } else {
          profileFileName.textContent = 'Nessun file selezionato';
          impostaAnteprimaProfilo(currentUser && currentUser.user_metadata && currentUser.user_metadata.avatar_url);
        }
      });
    }

    if (profileCancel) profileCancel.addEventListener('click', chiudiModalProfilo);

    if (profileModal) {
      profileModal.addEventListener('click', (e) => {
        if (e.target === profileModal) chiudiModalProfilo();
      });
    }

    if (profileUsername) {
      profileUsername.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && profileSave) profileSave.click();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        chiudiMenuProfilo();
        chiudiModalProfilo();
      }
    });

    if (profileSave) {
      profileSave.addEventListener('click', async () => {
        if (!currentUser) return;
        const nome = profileUsername.value.trim();
        if (!nome) {
          await mostraMessaggio('Nome utente mancante', 'Scrivi il nome che vuoi usare.');
          return;
        }

        profileSave.disabled = true;
        profileSave.textContent = 'Salvataggio...';

        const datiNuovi = { username: nome };
        let errore = null;

        const file = profileImage.files && profileImage.files[0];
        if (file) {
          try {
            const blob = await ridimensionaFoto(file);
            const percorso = `${currentUser.id}/avatar.jpg`;
            const { error: upErr } = await supabase.storage
              .from(AVATAR_BUCKET)
              .upload(percorso, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
            if (upErr) throw upErr;
            const { data: pub } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(percorso);
            // il parametro v= forza il browser a ricaricare la nuova foto
            datiNuovi.avatar_url = `${pub.publicUrl}?v=${Date.now()}`;
          } catch (err) {
            const msg = err && err.message ? err.message : 'Errore sconosciuto';
            errore = {
              titolo: 'Foto non salvata',
              testo: /bucket not found/i.test(msg)
                ? 'Su Supabase manca il bucket "avatars". Crealo (pubblico) e riprova.'
                : msg
            };
          }
        }

        if (!errore) {
          const { data, error } = await supabase.auth.updateUser({ data: datiNuovi });
          if (error) {
            errore = { titolo: 'Profilo non salvato', testo: error.message };
          } else {
            currentUser = data.user;
            aggiornaAvatar(currentUser);
          }
        }

        profileSave.disabled = false;
        profileSave.textContent = 'Salva';

        if (errore) {
          await mostraMessaggio(errore.titolo, errore.testo);
          return;
        }
        chiudiModalProfilo();
      });
    }

    if (ctxSongRemove) {
      ctxSongRemove.addEventListener('click', async () => {
        const brano = branoMenu;
        const pl = playlistsData[selectedIndex];
        if (!brano || !pl) return;

        const ok = await chiediConferma({
          titolo: 'Rimuovere la canzone?',
          testo: `"${brano.title}" verrà tolta dalla playlist "${pl.name}".`,
          conferma: 'Rimuovi',
          pericolo: true
        });
        if (!ok) return;

        const { error } = await supabase.from('songs').delete().eq('id', brano.id);
        if (error) {
          await mostraMessaggio('Errore durante la rimozione', error.message);
          return;
        }
        await aggiornaListaCanzoni(pl.id);
      });
    }

    if (songsOpenBtn) songsOpenBtn.addEventListener('click', apriListaCanzoni);
    if (songsCloseBtn) songsCloseBtn.addEventListener('click', chiudiListaCanzoni);

    // =====================================================
    // AMICI: richieste di amicizia e attività in tempo reale
    // =====================================================
    // Tabelle Supabase: profiles, friendships, listening (vedi supabase_amici.sql)
    const LIVE_MS = 150000;        // dopo 2,5 minuti senza segnali non è più "in ascolto"
    const BATTITO_MS = 60000;      // ogni minuto confermiamo che stiamo ancora ascoltando
    const SHARE_KEY = 'candy_share_activity';

    const friendsList = document.getElementById('friends-list');
    const friendsCount = document.getElementById('friends-count');
    const friendsBadge = document.getElementById('friends-badge');
    const friendAddInput = document.getElementById('friend-add-input');
    const friendAddBtn = document.getElementById('friend-add-btn');
    const friendAddMsg = document.getElementById('friend-add-msg');
    const shareToggle = document.getElementById('share-activity');

    let amici = { amici: [], ricevute: [], inviate: [] };
    let ascoltoAmici = new Map();   // id utente -> riga della tabella "listening"
    let canaleAmici = null;
    let amiciUtenteId = null;
    let timerRenderAmici = null;
    let timerBattito = null;
    let timerPubblica = null;
    let timerMsgAmici = null;
    let condividi = true;
    try { condividi = localStorage.getItem(SHARE_KEY) !== 'off'; } catch (_) { /* ignora */ }
    if (shareToggle) shareToggle.checked = condividi;

    function elemento(tag, classe, testo) {
      const e = document.createElement(tag);
      if (classe) e.className = classe;
      if (testo !== undefined) e.textContent = testo;
      return e;
    }

    function tempoFa(iso) {
      const sec = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
      if (sec < 60) return 'adesso';
      const min = Math.floor(sec / 60);
      if (min < 60) return `${min} min fa`;
      const ore = Math.floor(min / 60);
      if (ore < 24) return `${ore} h fa`;
      const giorni = Math.floor(ore / 24);
      return giorni === 1 ? 'ieri' : `${giorni} giorni fa`;
    }

    function messaggioAmici(testo, tipo = '') {
      if (!friendAddMsg) return;
      friendAddMsg.textContent = testo;
      friendAddMsg.className = `friend-msg ${tipo}`.trim();
      clearTimeout(timerMsgAmici);
      if (testo) timerMsgAmici = setTimeout(() => messaggioAmici(''), 5000);
    }

    function eInAscolto(riga) {
      return !!(riga && riga.is_playing && Date.now() - new Date(riga.updated_at).getTime() < LIVE_MS);
    }

    // ---------- caricamento ----------
    async function caricaAmici() {
      if (!currentUser) return;
      const me = currentUser.id;

      const { data: rel, error } = await supabase
        .from('friendships')
        .select('id, requester, addressee, status');

      if (error) {
        console.error('Errore amici:', error);
        if (friendsList) {
          friendsList.replaceChildren(
            elemento('p', 'songs-empty', 'Non riesco a caricare gli amici. Hai eseguito lo script supabase_amici.sql su Supabase?')
          );
        }
        return;
      }

      const altri = [...new Set((rel || []).map((r) => (r.requester === me ? r.addressee : r.requester)))];
      const profili = new Map();
      if (altri.length) {
        const { data } = await supabase.from('profiles').select('id, username, avatar_url').in('id', altri);
        (data || []).forEach((p) => profili.set(p.id, p));
      }

      const nuovo = { amici: [], ricevute: [], inviate: [] };
      (rel || []).forEach((r) => {
        const idAltro = r.requester === me ? r.addressee : r.requester;
        const profilo = profili.get(idAltro) || { id: idAltro, username: 'Utente', avatar_url: null };
        const voce = { relId: r.id, id: idAltro, profilo };
        if (r.status === 'accepted') nuovo.amici.push(voce);
        else if (r.addressee === me) nuovo.ricevute.push(voce);
        else nuovo.inviate.push(voce);
      });
      amici = nuovo;

      ascoltoAmici = new Map();
      const idAmici = nuovo.amici.map((a) => a.id);
      if (idAmici.length) {
        const { data } = await supabase.from('listening').select('*').in('user_id', idAmici);
        (data || []).forEach((riga) => ascoltoAmici.set(riga.user_id, riga));
      }

      renderAmici();
    }

    // ---------- disegno ----------
    function creaAvatar(profilo) {
      const img = elemento('img', 'friend-avatar');
      img.alt = '';
      img.src = (profilo && profilo.avatar_url) || AVATAR_DEFAULT;
      img.addEventListener('error', () => {
        if (!img.src.endsWith(AVATAR_DEFAULT)) img.src = AVATAR_DEFAULT;
      });
      return img;
    }

    function creaBottone(testo, classe, onClick) {
      const b = elemento('button', `friend-btn ${classe}`.trim(), testo);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    }

    function rigaAmico(a) {
      const riga = ascoltoAmici.get(a.id);
      const live = eInAscolto(riga);
      const row = elemento('div', `friend-row${live ? ' live' : ''}`);
      row.appendChild(creaAvatar(a.profilo));

      const info = elemento('div', 'friend-info');
      info.appendChild(elemento('span', 'friend-name', a.profilo.username || 'Utente'));

      let stato;
      if (riga && riga.title) {
        const brano = riga.artist ? `${riga.title} – ${riga.artist}` : riga.title;
        stato = live ? brano : `Ultimo ascolto: ${brano} · ${tempoFa(riga.updated_at)}`;
      } else {
        stato = 'Ancora nessun ascolto';
      }
      info.appendChild(elemento('span', 'friend-status', stato));
      row.appendChild(info);

      if (live) {
        const bars = elemento('span', 'live-bars');
        bars.setAttribute('aria-label', 'In ascolto adesso');
        bars.append(elemento('i'), elemento('i'), elemento('i'));
        row.appendChild(bars);
      }

      const azioni = elemento('div', 'friend-actions');
      azioni.appendChild(creaBottone('Rimuovi', 'remove', () => rimuoviAmico(a)));
      row.appendChild(azioni);
      return row;
    }

    function rigaRicevuta(r) {
      const row = elemento('div', 'friend-row');
      row.appendChild(creaAvatar(r.profilo));
      const info = elemento('div', 'friend-info');
      info.appendChild(elemento('span', 'friend-name', r.profilo.username || 'Utente'));
      info.appendChild(elemento('span', 'friend-status', 'Vuole essere tuo amico'));
      row.appendChild(info);
      const azioni = elemento('div', 'friend-actions');
      azioni.appendChild(creaBottone('Accetta', 'primary', () => rispondiRichiesta(r.relId, true)));
      azioni.appendChild(creaBottone('Rifiuta', '', () => rispondiRichiesta(r.relId, false)));
      row.appendChild(azioni);
      return row;
    }

    function rigaInviata(r) {
      const row = elemento('div', 'friend-row');
      row.appendChild(creaAvatar(r.profilo));
      const info = elemento('div', 'friend-info');
      info.appendChild(elemento('span', 'friend-name', r.profilo.username || 'Utente'));
      info.appendChild(elemento('span', 'friend-status', 'Richiesta inviata'));
      row.appendChild(info);
      const azioni = elemento('div', 'friend-actions');
      azioni.appendChild(creaBottone('Annulla', '', () => rispondiRichiesta(r.relId, false)));
      row.appendChild(azioni);
      return row;
    }

    function renderAmici() {
      const n = amici.amici.length;
      if (friendsCount) friendsCount.textContent = n === 1 ? '1 amico' : `${n} amici`;
      if (friendsBadge) friendsBadge.hidden = amici.ricevute.length === 0;
      if (!friendsList) return;

      const frag = document.createDocumentFragment();
      const sezione = (titolo, voci, crea) => {
        if (!voci.length) return;
        frag.appendChild(elemento('div', 'friends-section-title', titolo));
        voci.forEach((v) => frag.appendChild(crea(v)));
      };

      // chi sta ascoltando in cima, poi chi ha ascoltato più di recente
      const ordinati = [...amici.amici].sort((x, y) => {
        const rx = ascoltoAmici.get(x.id);
        const ry = ascoltoAmici.get(y.id);
        const lx = eInAscolto(rx) ? 1 : 0;
        const ly = eInAscolto(ry) ? 1 : 0;
        if (lx !== ly) return ly - lx;
        const tx = rx ? new Date(rx.updated_at).getTime() : 0;
        const ty = ry ? new Date(ry.updated_at).getTime() : 0;
        if (tx !== ty) return ty - tx;
        return (x.profilo.username || '').localeCompare(y.profilo.username || '');
      });

      sezione('Richieste ricevute', amici.ricevute, rigaRicevuta);
      sezione('Amici', ordinati, rigaAmico);
      sezione('Richieste inviate', amici.inviate, rigaInviata);

      if (!frag.childNodes.length) {
        frag.appendChild(
          elemento('p', 'songs-empty', 'Non hai ancora amici. Scrivi qui sopra il nome utente di un amico per mandargli una richiesta.')
        );
      }
      friendsList.replaceChildren(frag);
    }

    // ---------- azioni ----------
    async function aggiungiAmico() {
      const nome = friendAddInput ? friendAddInput.value.trim() : '';
      if (!nome || !currentUser) return;
      messaggioAmici('');
      friendAddBtn.disabled = true;

      try {
        const { data: trovati, error } = await supabase
          .from('profiles')
          .select('id, username, avatar_url')
          .ilike('username', nome.replace(/[\\%_]/g, '\\$&'))
          .limit(2);
        if (error) throw error;

        if (!trovati || trovati.length === 0) {
          messaggioAmici(`Nessun utente chiamato "${nome}".`, 'error');
          return;
        }
        if (trovati.length > 1) {
          messaggioAmici('Ci sono più utenti con questo nome. Chiedi all\'amico di cambiarlo dal suo profilo.', 'error');
          return;
        }

        const utente = trovati[0];
        if (utente.id === currentUser.id) {
          messaggioAmici('Questo sei tu!', 'error');
          return;
        }
        if (amici.amici.some((a) => a.id === utente.id)) {
          messaggioAmici(`${utente.username} è già tuo amico.`, 'error');
          return;
        }
        if (amici.inviate.some((a) => a.id === utente.id)) {
          messaggioAmici(`Hai già mandato una richiesta a ${utente.username}.`, 'error');
          return;
        }

        // ti aveva già scritto lui: basta accettare
        const ricevuta = amici.ricevute.find((a) => a.id === utente.id);
        if (ricevuta) {
          await rispondiRichiesta(ricevuta.relId, true);
          friendAddInput.value = '';
          messaggioAmici(`Ora tu e ${utente.username} siete amici.`, 'ok');
          return;
        }

        const { error: errIns } = await supabase
          .from('friendships')
          .insert([{ requester: currentUser.id, addressee: utente.id, status: 'pending' }]);
        if (errIns) throw errIns;

        friendAddInput.value = '';
        messaggioAmici(`Richiesta inviata a ${utente.username}.`, 'ok');
        await caricaAmici();
      } catch (err) {
        messaggioAmici(err && err.message ? err.message : 'Qualcosa è andato storto.', 'error');
      } finally {
        friendAddBtn.disabled = false;
      }
    }

    async function rispondiRichiesta(relId, accetta) {
      const q = accetta
        ? supabase.from('friendships').update({ status: 'accepted' }).eq('id', relId)
        : supabase.from('friendships').delete().eq('id', relId);
      const { error } = await q;
      if (error) await mostraMessaggio('Errore', error.message);
      await caricaAmici();
    }

    async function rimuoviAmico(a) {
      const ok = await chiediConferma({
        titolo: 'Rimuovere dagli amici?',
        testo: `Tu e ${a.profilo.username || 'questo utente'} non vedrete più cosa ascoltate.`,
        conferma: 'Rimuovi',
        pericolo: true
      });
      if (!ok) return;
      const { error } = await supabase.from('friendships').delete().eq('id', a.relId);
      if (error) await mostraMessaggio('Errore', error.message);
      await caricaAmici();
    }

    if (friendAddBtn) friendAddBtn.addEventListener('click', aggiungiAmico);
    if (friendAddInput) {
      friendAddInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') aggiungiAmico();
      });
    }

    function apriVistaAmici() {
      caricaAmici();
    }

    // ---------- il mio ascolto ----------
    function leggiBranoCorrente() {
      const t = document.getElementById('vp-title');
      const a = document.getElementById('vp-artist');
      const titolo = t ? t.textContent.trim() : '';
      if (!titolo || titolo === 'Nessuna canzone') return null;
      let artista = a ? a.textContent.trim() : '';
      if (artista === 'GitHub Storage' || artista === 'Cloud Storage') artista = '';
      return { title: titolo, artist: artista };
    }

    async function pubblicaAscolto() {
      if (!currentUser || !condividi) return;
      const brano = leggiBranoCorrente();
      if (!brano) return;
      const suona = !audioElement.paused && !audioElement.ended;
      const { error } = await supabase
        .from('listening')
        .upsert(
          { user_id: currentUser.id, title: brano.title, artist: brano.artist, is_playing: suona },
          { onConflict: 'user_id' }
        );
      if (error) console.warn('Ascolto non condiviso:', error.message);
    }

    function pianificaPubblicazione() {
      clearTimeout(timerPubblica);
      timerPubblica = setTimeout(pubblicaAscolto, 800);
    }

    async function segnaOffline() {
      clearTimeout(timerPubblica);
      if (!currentUser) return;
      await supabase.from('listening').update({ is_playing: false }).eq('user_id', currentUser.id);
    }

    ['playing', 'pause', 'ended'].forEach((ev) => audioElement.addEventListener(ev, pianificaPubblicazione));

    if (shareToggle) {
      shareToggle.addEventListener('change', async () => {
        condividi = shareToggle.checked;
        try { localStorage.setItem(SHARE_KEY, condividi ? 'on' : 'off'); } catch (_) { /* ignora */ }
        if (!currentUser) return;
        if (condividi) {
          pubblicaAscolto();
        } else {
          clearTimeout(timerPubblica);
          await supabase.from('listening').delete().eq('user_id', currentUser.id);
        }
      });
    }

    // ---------- tempo reale ----------
    function iniziaAmici() {
      if (!currentUser || amiciUtenteId === currentUser.id) return;
      fermaAmici();
      amiciUtenteId = currentUser.id;
      caricaAmici();

      canaleAmici = supabase
        .channel(`amici-${currentUser.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => caricaAmici())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'listening' }, (payload) => {
          const nuova = payload.new && payload.new.user_id ? payload.new : null;
          if (nuova && amici.amici.some((a) => a.id === nuova.user_id)) {
            ascoltoAmici.set(nuova.user_id, nuova);
            renderAmici();
          } else if (payload.eventType === 'DELETE' && payload.old && payload.old.user_id) {
            ascoltoAmici.delete(payload.old.user_id);
            renderAmici();
          }
        })
        .subscribe();

      // ridisegna ogni tanto: chi smette di dare segnali smette di risultare "in ascolto"
      timerRenderAmici = setInterval(() => {
        if (currentView === 'friends') renderAmici();
      }, 30000);

      timerBattito = setInterval(() => {
        if (!audioElement.paused) pubblicaAscolto();
      }, BATTITO_MS);
    }

    function fermaAmici() {
      clearInterval(timerRenderAmici);
      clearInterval(timerBattito);
      clearTimeout(timerPubblica);
      timerRenderAmici = timerBattito = null;
      if (canaleAmici) {
        supabase.removeChannel(canaleAmici);
        canaleAmici = null;
      }
      amiciUtenteId = null;
      amici = { amici: [], ricevute: [], inviate: [] };
      ascoltoAmici = new Map();
      if (friendsBadge) friendsBadge.hidden = true;
      renderAmici();
    }

    controllaSessione();
  }
});