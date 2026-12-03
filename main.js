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

    // Elementi Player in basso
    const playPauseBtn = document.querySelector('.play-pause-btn');
    const trackNameEl = document.querySelector('.track-name');
    const artistNameEl = document.querySelector('.artist-name');
    const progressBar = document.querySelector('.progress');
    const progressBarContainer = document.querySelector('.progress-bar');
    const timeCurrentEl = document.querySelectorAll('.time')[0];
    const timeTotalEl = document.querySelectorAll('.time')[1];
    const nextBtn = document.querySelector('.control-buttons button:nth-child(4)');
    const prevBtn = document.querySelector('.control-buttons button:nth-child(2)');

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

    function posizionaEvidenza(btn) {
      if (!navHighlight || !btn) return;
      navHighlight.style.left = `${btn.offsetLeft}px`;
      navHighlight.style.top = `${btn.offsetTop}px`;
      navHighlight.style.width = `${btn.offsetWidth}px`;
      navHighlight.style.height = `${btn.offsetHeight}px`;
      navHighlightBtn = btn;
    }

    function fuoriSchermoX(btn) {
      const sb = sidebar.getBoundingClientRect();
      return -(sb.left + btn.offsetLeft + btn.offsetWidth + 16);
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

      navButtons.forEach(b => b.classList.remove('active'));
      navHighlight.style.transition = 'transform 0.22s cubic-bezier(0.4, 0, 1, 1)';
      navHighlight.style.transform = `translateX(${fuoriSchermoX(navHighlightBtn)}px)`;

      navTimer = setTimeout(() => {
        navHighlight.style.transition = 'none';
        posizionaEvidenza(btn);
        navHighlight.style.transform = `translateX(${fuoriSchermoX(btn)}px)`;
        void navHighlight.offsetWidth;

        btn.classList.add('active');
        navHighlight.style.transition = 'transform 0.38s cubic-bezier(0.22, 0.8, 0.3, 1)';
        navHighlight.style.transform = 'translateX(0)';
      }, 230);
    }

    navButtons.forEach(btn => btn.addEventListener('click', () => selezionaNav(btn)));

    function riposizionaEvidenza() {
      navHighlight.style.transition = 'none';
      navHighlight.style.transform = 'translateX(0)';
      posizionaEvidenza(navHighlightBtn);
    }
    riposizionaEvidenza();
    window.addEventListener('resize', () => {
      riposizionaEvidenza();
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
    // GESTIONE RICERCA GLOBALE (CON MENU A TENDINA)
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
        addBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const playlistAttiva = playlistsData[selectedIndex];
          if (!playlistAttiva) {
            await mostraMessaggio('Nessuna playlist', 'Crea o seleziona prima una playlist!');
            return;
          }
          await aggiungiCanzoneAllaPlaylist(
            playlistAttiva.id,
            brano.title,
            brano.artist || 'Cloud Storage',
            brano.audio_url
          );
          chiudiRisultatiRicerca();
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
        const query = searchInput.value.trim();

        if (query.length < 2) {
          chiudiRisultatiRicerca();
          return;
        }

        searchTimer = setTimeout(async () => {
          const trovati = [];
          const urlsVisti = new Set();

          // 1. Cerca nella tabella 'songs'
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

          // 2. Cerca nel bucket Storage 'music-files'
          const { data: bucketFiles } = await supabase.storage
            .from(STORAGE_BUCKET)
            .list('', { limit: 100, search: query });

          if (bucketFiles) {
            bucketFiles.forEach((file) => {
              if (!file.name || file.name === '.emptyFolderPlaceholder') return;
              const { data: pub } = supabase.storage
                .from(STORAGE_BUCKET)
                .getPublicUrl(file.name);

              if (pub && pub.publicUrl && !urlsVisti.has(pub.publicUrl)) {
                urlsVisti.add(pub.publicUrl);
                const titoloPulito = file.name.replace(/\.[^/.]+$/, '');
                trovati.push({
                  title: titoloPulito,
                  artist: 'Cloud Storage',
                  audio_url: pub.publicUrl
                });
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

    async function aggiungiCanzoneAllaPlaylist(playlistId, songTitle, songArtist, audioUrl) {
      const { error } = await supabase
        .from('songs')
        .insert([{
          playlist_id: playlistId,
          title: songTitle,
          artist: songArtist,
          audio_url: audioUrl
        }]);

      if (error) {
        await mostraMessaggio('Errore', 'Impossibile aggiungere la canzone: ' + error.message);
      } else {
        const nomePl = playlistsData[selectedIndex]?.name || 'playlist';
        await mostraMessaggio('Aggiunta!', `"${songTitle}" aggiunta a ${nomePl}.`);
        caricaCanzoniPlaylist(playlistId);
      }
    }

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

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (playlistSongs.length === 0) return;
        currentSongIndex = (currentSongIndex + 1) % playlistSongs.length;
        caricaTraccia(currentSongIndex);
        if (isPlaying) audioElement.play();
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (playlistSongs.length === 0) return;
        currentSongIndex = (currentSongIndex - 1 + playlistSongs.length) % playlistSongs.length;
        caricaTraccia(currentSongIndex);
        if (isPlaying) audioElement.play();
      });
    }

    audioElement.addEventListener('timeupdate', () => {
      if (audioElement.duration) {
        const progressPercent = (audioElement.currentTime / audioElement.duration) * 100;
        if (progressBar) progressBar.style.width = `${progressPercent}%`;

        if (timeCurrentEl) timeCurrentEl.textContent = formatoTempo(audioElement.currentTime);
        if (timeTotalEl) timeTotalEl.textContent = formatoTempo(audioElement.duration);
      }
    });

    if (progressBarContainer) {
      progressBarContainer.addEventListener('click', (e) => {
        const width = progressBarContainer.clientWidth;
        const clickX = e.offsetX;
        const duration = audioElement.duration;
        if (duration) {
          audioElement.currentTime = (clickX / width) * duration;
        }
      });
    }

    audioElement.addEventListener('ended', () => {
      if (nextBtn) nextBtn.click();
    });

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

      const size = playlistsColumn.clientWidth;
      if (size === 0) return;

      const peek = size * PEEK_RATIO;
      const step = peek - (size * SHRINK) / 2;
      const area = playlistsColumn.parentElement.clientHeight - ADD_SPACE;

      const maxLevels = Math.max(0, Math.floor((area - size) / (2 * step)));
      const L = Math.min(MAX_VISIBLE, cardElements.length - 1, maxLevels);

      playlistsColumn.style.height = `${size + 2 * L * step}px`;
      const base = L * step;

      cardElements.forEach((card, i) => {
        const rank = i - selectedIndex;
        const abs = Math.abs(rank);
        const level = Math.sign(rank) * Math.min(abs, L);
        const visible = abs <= L;

        card.style.transform = `translateY(${base + level * peek}px) scale(${1 - Math.abs(level) * SHRINK})`;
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
      panel.addEventListener('touchstart', (e) => {
        touchStartY = e.touches[0].clientY;
      }, { passive: true });

      panel.addEventListener('touchend', (e) => {
        if (touchStartY === null) return;
        const dy = e.changedTouches[0].clientY - touchStartY;
        touchStartY = null;
        if (Math.abs(dy) < 30) return;
        let dir = dy < 0 ? 1 : -1;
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