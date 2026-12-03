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
  }

  // INIZIALIZZA SUPABASE
  const SUPABASE_URL = 'https://kblfdoopnquvoartvseh.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_hxMRWdO3STT2sdkRZCnhwA_Wjg2rw6o';

  if (window.supabase) {
    const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

    // ---- IMPOSTAZIONI DELLA PILA ----
    const WHEEL_INVERT = false;
    const MAX_VISIBLE = 3;
    const PEEK_RATIO = 0.16;
    const SHRINK = 0.05;
    const WHEEL_COOLDOWN = 120;
    const ADD_SPACE = 66;
    const STORAGE_BUCKET = 'music-files'; // Nome del bucket su Supabase

    // Layout telefono: playlist scorrevoli in orizzontale, highlight che sale/scende
    const mobileMQ = window.matchMedia('(max-width: 768px)');
    const isMobile = () => mobileMQ.matches;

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
    const vinylPlayer = document.getElementById('vinyl-player');
    const vinylEl = document.getElementById('vp-vinyl');
    const playPauseBtn = document.getElementById('vp-play');
    const trackNameEl = document.getElementById('vp-title');
    const artistNameEl = document.getElementById('vp-artist');
    const timeCurrentEl = document.getElementById('vp-time-current');
    const timeRemainingEl = document.getElementById('vp-time-remaining');
    const nextBtn = document.getElementById('vp-next');
    const prevBtn = document.getElementById('vp-prev');
    const shuffleBtn = document.getElementById('vp-shuffle');
    const repeatBtn = document.getElementById('vp-repeat');
    const arcSvg = document.getElementById('vp-arc');
    const arcFill = document.getElementById('vp-fill');
    const arcThumb = document.getElementById('vp-thumb');
    const arcHit = document.getElementById('vp-hit');
    const volFill = document.getElementById('vp-vol-fill');
    const volThumb = document.getElementById('vp-vol-thumb');
    const volHit = document.getElementById('vp-vol-hit');
    const ARC = { cx: 180, cy: 165, r: 160 };  // arco della durata
    const VOL = { cx: 180, cy: 165, r: 134 };  // arco del volume

    // Barra di ricerca globale e risultati
    const searchInput = document.getElementById('search-input');
    const searchResultsEl = document.getElementById('search-results');

    // Finestra di conferma / messaggio
    const confirmModal = document.getElementById('confirm-modal');
    const confirmTitle = document.getElementById('confirm-title');
    const confirmText = document.getElementById('confirm-text');
    const confirmOk = document.getElementById('confirm-ok');
    const confirmCancel = document.getElementById('confirm-cancel');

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

    // Punto "fuori dallo schermo" da cui l'evidenza esce / rientra:
    // su PC a sinistra, su telefono in alto.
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
      if (nome === 'playlists') updateStack();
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

    // Rimette il quadrato sul pulsante della vista attuale.
    // Viene richiamata in tanti momenti (avvio, riapertura dell'app, cambio
    // dimensioni...) perché su telefono, alla riapertura, il layout può cambiare
    // dopo il primo calcolo e il quadrato restava invisibile.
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
      if (authScreen) {
        if (user) {
          authScreen.style.display = 'none';
          caricaPlaylistUtente();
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
      audioElement.src = song.audio_url;
      if (trackNameEl) trackNameEl.textContent = song.title;
      if (artistNameEl) artistNameEl.textContent = song.artist || 'Cloud Storage';
      audioElement.play();
      isPlaying = true;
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

          // Rimuove eventuali altri selettori aperti in precedenza
          document.querySelectorAll('.playlist-picker-dropdown').forEach(el => el.remove());

          if (playlistsData.length === 0) {
            mostraMessaggio('Nessuna playlist', 'Crea prima almeno una playlist!');
            return;
          }

          // Calcola la posizione esatta del bottone "+ Playlist" sullo schermo
          const btnRect = addBtn.getBoundingClientRect();

          const picker = document.createElement('div');
          picker.className = 'playlist-picker-dropdown';

          // Posiziona il menu fluttuante fuori dai box, agganciato al bottone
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

          // Appende il menu direttamente al body per evitare il taglio del riquadro
          document.body.appendChild(picker);

          // Chiude il menu se si clicca altrove sullo schermo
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

          // 1. Cerca nella tabella 'songs' (già flessibile con ilike)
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

          // 2. Preleva la lista completa dei file dal bucket e filtra ovunque nel nome
          const { data: bucketFiles } = await supabase.storage
            .from(STORAGE_BUCKET)
            .list('', { limit: 200 });

          if (bucketFiles) {
            bucketFiles.forEach((file) => {
              if (!file.name || file.name === '.emptyFolderPlaceholder') return;
              
              // Verifica se il nome del file contiene la query digitata (indipendentemente da dove si trova)
              if (file.name.toLowerCase().includes(query)) {
                const { data: pub } = supabase.storage
                  .from(STORAGE_BUCKET)
                  .getPublicUrl(file.name);

                if (pub && pub.publicUrl && !urlsVisti.has(pub.publicUrl)) {
                  urlsVisti.add(pub.publicUrl);

                  const nomeSenzaEstensione = file.name.replace(/\.[^/.]+$/, '');
                  let artista = 'Cloud Storage';
                  let titolo = nomeSenzaEstensione;

                  if (nomeSenzaEstensione.includes(' - ')) {
                    const parti = nomeSenzaEstensione.split(' - ');
                    artista = parti[0].trim();
                    titolo = parti.slice(1).join(' - ').trim();
                  }

                  trovati.push({
                    title: titolo,
                    artist: artista,
                    audio_url: pub.publicUrl
                  });
                }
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
    async function caricaCanzoniPlaylist(playlistId) {
      const { data: songs, error } = await supabase
        .from('songs')
        .select('*')
        .eq('playlist_id', playlistId);

      if (error) {
        console.error('Errore nel caricamento delle canzoni:', error);
        playlistSongs = [];
      } else {
        playlistSongs = songs || [];
      }
      currentSongIndex = 0;
      ricostruisciOrdine();
      if (playlistSongs.length > 0) {
        caricaTraccia(0);
      } else {
        audioElement.pause();
        audioElement.src = '';
        if (trackNameEl) trackNameEl.textContent = 'Nessuna canzone';
        if (artistNameEl) artistNameEl.textContent = '-';
      }
    }

    function caricaTraccia(index) {
      if (!playlistSongs[index]) return;
      currentSongIndex = index;
      const song = playlistSongs[currentSongIndex];

      audioElement.src = song.audio_url;
      if (trackNameEl) trackNameEl.textContent = song.title;
      if (artistNameEl) artistNameEl.textContent = song.artist;
      
      if (isPlaying) {
        audioElement.play();
      }
    }

    if (playPauseBtn) {
      playPauseBtn.addEventListener('click', () => {
        if (playlistSongs.length === 0 && !audioElement.src) {
          mostraMessaggio('Nessuna traccia', 'Questa playlist non ha ancora canzoni!');
          return;
        }

        if (isPlaying) {
          audioElement.pause();
          isPlaying = false;
        } else {
          if (!audioElement.src && playlistSongs.length > 0) {
            caricaTraccia(0);
          }
          audioElement.play();
          isPlaying = true;
        }
      });
    }

    // =====================================================
    // CASUALE / RIPETI / AVANTI / INDIETRO
    // =====================================================
    let shuffleOn = false;
    let repeatMode = 'off'; // 'off' | 'all' | 'one'
    let ordine = [];        // ordine di riproduzione (indici di playlistSongs)
    let posizione = 0;      // posizione corrente dentro "ordine"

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
        if (k > 0) [ordine[0], ordine[k]] = [ordine[k], ordine[0]]; // la canzone attuale resta per prima
      }
      posizione = Math.max(0, ordine.indexOf(currentSongIndex));
    }

    function vaiAvanti(fineNaturale = false) {
      if (playlistSongs.length === 0 || ordine.length === 0) return;
      let nuova = posizione + 1;

      if (nuova >= ordine.length) {
        if (fineNaturale && repeatMode === 'off') {
          // fine playlist: ci si ferma e si torna alla prima canzone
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
      if (isPlaying) audioElement.play();
    }

    function vaiIndietro() {
      if (playlistSongs.length === 0 || ordine.length === 0) return;
      if (audioElement.currentTime > 3) {
        audioElement.currentTime = 0; // come Spotify: prima si riparte dall'inizio
        return;
      }
      posizione = (posizione - 1 + ordine.length) % ordine.length;
      caricaTraccia(ordine[posizione]);
      if (isPlaying) audioElement.play();
    }

    if (nextBtn) nextBtn.addEventListener('click', () => vaiAvanti(false));
    if (prevBtn) prevBtn.addEventListener('click', vaiIndietro);

    if (shuffleBtn) {
      shuffleBtn.addEventListener('click', () => {
        shuffleOn = !shuffleOn;
        shuffleBtn.classList.toggle('on', shuffleOn);
        shuffleBtn.setAttribute('aria-pressed', String(shuffleOn));
        ricostruisciOrdine();
      });
    }

    if (repeatBtn) {
      repeatBtn.addEventListener('click', () => {
        repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
        repeatBtn.dataset.mode = repeatMode;
        repeatBtn.classList.toggle('on', repeatMode !== 'off');
        repeatBtn.setAttribute('aria-pressed', String(repeatMode !== 'off'));
      });
    }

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

    // Aggiorna arco, pallino e tempi. p = 0..1
    function aggiornaProgresso(p, corrente = 0, durata = 0) {
      p = clamp01(p || 0);
      if (arcFill) {
        arcFill.style.strokeDasharray = `${p * 100} 200`;
        arcFill.style.visibility = p <= 0.001 ? 'hidden' : 'visible';
      }
      if (arcThumb) {
        const th = Math.PI * (1 - p);
        arcThumb.setAttribute('cx', (ARC.cx + ARC.r * Math.cos(th)).toFixed(2));
        arcThumb.setAttribute('cy', (ARC.cy - ARC.r * Math.sin(th)).toFixed(2));
      }
      if (timeCurrentEl) timeCurrentEl.textContent = formatoTempo(corrente);
      if (timeRemainingEl) timeRemainingEl.textContent = '-' + formatoTempo(Math.max(0, durata - corrente));
    }

    // stato dello "scorrimento" (scrub) sull'arco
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

    // ---------- VINILE: gira in avanti suonando, avanti/indietro scorrendo ----------
    const GRADI_AL_SEC = 360 / 3.2; // un giro ogni 3,2 secondi a velocità normale
    let angolo = 0;
    let spinRAF = null;
    let spinUltimoT = 0;

    function cicloSpin(t) {
      const dt = Math.min((t - spinUltimoT) / 1000, 0.1);
      spinUltimoT = t;

      if (scrub.attivo) {
        // il disco segue il dito: avanti se scorri avanti, indietro se scorri indietro
        const prima = scrub.visPos;
        scrub.visPos += (scrub.targetSec - scrub.visPos) * (1 - Math.exp(-dt / 0.06));
        const max = 1500 * dt; // limite per evitare effetti strani a velocità enormi
        angolo += Math.min(Math.max((scrub.visPos - prima) * GRADI_AL_SEC, -max), max);
      } else if (!audioElement.paused) {
        angolo += GRADI_AL_SEC * dt;
      } else {
        spinRAF = null; // fermo: niente più frame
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
      if (!audioElement.paused) avviaSpin();
    }
    ['play', 'playing', 'pause', 'ended'].forEach((ev) =>
      audioElement.addEventListener(ev, aggiornaUIRiproduzione)
    );

    // ---------- SCRATCH AUDIO (si sente avanti / al contrario mentre scorri) ----------
    // La canzone viene scaricata e decodificata in background (in mono, per
    // risparmiare memoria) e riprodotta con Web Audio a velocità e verso variabili.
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
        if (grezzo.byteLength > 60 * 1024 * 1024) return; // file troppo grande: niente scratch
        const buf = await scratch.ctx.decodeAudioData(grezzo);
        if (scratch.url !== url) return; // nel frattempo è cambiata la traccia

        const mono = new Float32Array(buf.length);
        const canali = buf.numberOfChannels;
        for (let c = 0; c < canali; c++) {
          const d = buf.getChannelData(c);
          for (let i = 0; i < d.length; i++) mono[i] += d[i] / canali;
        }
        scratch.data = mono;
        scratch.sr = buf.sampleRate;
      } catch (err) {
        console.warn('Scratch audio non disponibile per questa traccia:', err);
      }
    }

    // il disco "insegue" la posizione del dito: velocità = distanza residua,
    // con segno negativo si legge il brano al contrario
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

      // se il dito è molto lontano, non inseguire per ore: tieni al massimo 1,5 s di ritardo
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
        const g = Math.min(1, Math.abs(rate) * 2.5); // fermo = silenzio
        L[i] = R[i] = campione * g;
      }
      scratch.pos = pos;
    }

    audioElement.addEventListener('playing', () => {
      const url = audioElement.currentSrc || audioElement.src;
      setTimeout(() => {
        if (url === (audioElement.currentSrc || audioElement.src)) preparaScratch(url);
      }, 1200);
    });

    audioElement.addEventListener('emptied', () => {
      scratch.data = null; // libera la memoria della traccia precedente
      scratch.url = null;
      aggiornaProgresso(0, 0, 0);
      aggiornaUIRiproduzione();
    });

    // ---------- scorrimento sull'arco ----------
    function progressoDaEvento(e) {
      const r = arcSvg.getBoundingClientRect();
      const k = r.width / 360;
      const x = (e.clientX - r.left) / k - ARC.cx;
      const y = (e.clientY - r.top) / k - ARC.cy;
      let th = Math.atan2(-y, x);
      if (th < 0) th = x < 0 ? Math.PI : 0; // sotto il centro: scegli l'estremo più vicino
      return 1 - th / Math.PI;
    }

    function iniziaScrub() {
      const d = audioElement.duration;
      if (!d || !isFinite(d)) return false;

      scrub.attivo = true;
      scrub.eraInRiproduzione = !audioElement.paused;
      scrub.targetSec = scrub.visPos = audioElement.currentTime;
      progressoTrascinato = audioElement.currentTime / d;
      audioElement.pause(); // durante lo scorrimento il flusso normale si ferma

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

    if (arcHit) {
      arcHit.addEventListener('pointerdown', (e) => {
        if (!iniziaScrub()) return;
        arcHit.setPointerCapture(e.pointerId);
        muoviScrub(e);
        e.preventDefault();
      });
      arcHit.addEventListener('pointermove', (e) => { if (scrub.attivo) muoviScrub(e); });
      arcHit.addEventListener('pointerup', finisciScrub);
      arcHit.addEventListener('pointercancel', finisciScrub);
    }

    // ---------- volume (arco interno, solo PC) ----------
    function aggiornaVolumeUI(v) {
      if (volFill) {
        volFill.style.strokeDasharray = `${v * 100} 200`;
        volFill.style.visibility = v <= 0.001 ? 'hidden' : 'visible';
      }
      if (volThumb) {
        const th = Math.PI * (1 - v);
        volThumb.setAttribute('cx', (VOL.cx + VOL.r * Math.cos(th)).toFixed(2));
        volThumb.setAttribute('cy', (VOL.cy - VOL.r * Math.sin(th)).toFixed(2));
      }
    }

    function impostaVolume(v) {
      v = clamp01(v);
      audioElement.volume = v;
      aggiornaVolumeUI(v);
      if (scratch.gain && scrub.attivo) scratch.gain.gain.value = v;
      try { localStorage.setItem('candy-volume', String(v)); } catch (_) {}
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
      const salvato = parseFloat(localStorage.getItem('candy-volume'));
      if (!isNaN(salvato)) volumeIniziale = salvato;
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

        playlistsColumn.appendChild(card);
        cardElements.push(card);
      });

      updateStack();
    }

    function updateStack() {
      if (!playlistsColumn || cardElements.length === 0) return;

      // riparto dalla misura base (quadrato definito da --size)
      playlistsColumn.style.width = '';
      playlistsColumn.style.height = '';
      const size = playlistsColumn.offsetWidth;
      if (size === 0) return;

      const horizontal = isMobile();
      const peek = size * PEEK_RATIO;
      const step = peek - (size * SHRINK) / 2;
      const area = horizontal
        ? playlistsColumn.parentElement.clientWidth
        : playlistsColumn.parentElement.clientHeight - ADD_SPACE;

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
      const w = 156, h = 84;
      const left = Math.min(x, window.innerWidth - w - 8);
      const top = Math.min(y, window.innerHeight - h - 8);
      contextMenu.style.left = `${left}px`;
      contextMenu.style.top = `${top}px`;
      contextMenu.classList.add('open');
    }

    function chiudiMenuContestuale() {
      if (contextMenu) contextMenu.classList.remove('open');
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

        let dir = e.deltaY > 0 ? 1 : -1;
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

        // Telefono: scorrimento destra/sinistra. PC/tablet largo: su/giù.
        const delta = isMobile() ? dx : dy;
        const trasversale = isMobile() ? dy : dx;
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

    const profileBtn = document.getElementById('user-profile-btn');
    if (profileBtn) {
      profileBtn.addEventListener('click', async () => {
        const ok = await chiediConferma({
          titolo: 'Uscire dall\'account?',
          testo: 'Dovrai accedere di nuovo per ascoltare la tua musica.',
          conferma: 'Esci'
        });
        if (!ok) return;

        await supabase.auth.signOut();
        aggiornaStatoUtente(null);
      });
    }

    controllaSessione();
  }
});