document.addEventListener('DOMContentLoaded', () => {
  // DISABILITA TASTO DESTRO E F12 / ISPEZIONA
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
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

    let isRegisterMode = false;
    let currentUser = null;

    const authScreen = document.getElementById('auth-screen');
    const usernameInput = document.getElementById('auth-username');
    const emailInput = document.getElementById('auth-email');
    const passwordInput = document.getElementById('auth-password');
    const submitBtn = document.getElementById('auth-submit-btn');
    const switchModeBtn = document.getElementById('switch-mode-btn');
    const switchText = document.getElementById('switch-text');
    const errorMsg = document.getElementById('auth-error');

    // Elementi Playlist & Modal
    const playlistsGrid = document.getElementById('playlists-grid');
    const playlistModal = document.getElementById('playlist-modal');
    const newPlaylistInput = document.getElementById('new-playlist-name');
    const newPlaylistImage = document.getElementById('new-playlist-image');
    const fileChosenName = document.getElementById('file-chosen-name');
    const btnNewPlaylist = document.getElementById('btn-new-playlist');
    const cancelPlaylistBtn = document.getElementById('cancel-playlist-btn');
    const savePlaylistBtn = document.getElementById('save-playlist-btn');

    // Mostra nome file selezionato nella modale
    if (newPlaylistImage) {
      newPlaylistImage.addEventListener('change', () => {
        if (newPlaylistImage.files && newPlaylistImage.files[0]) {
          fileChosenName.textContent = newPlaylistImage.files[0].name;
        } else {
          fileChosenName.textContent = 'Nessun file selezionato';
        }
      });
    }

    // Cambia tra Accedi e Registrati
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

    // Invio form Login / Registrazione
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
          if (playlistsGrid) playlistsGrid.innerHTML = '';
        }
      }
    }

    // Carica le playlist dell'utente loggato
    async function caricaPlaylistUtente() {
      if (!currentUser || !playlistsGrid) return;

      const { data: playlists, error } = await supabase
        .from('playlists')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Errore nel caricamento playlist:', error);
        return;
      }

      playlistsGrid.innerHTML = '';

      if (!playlists || playlists.length === 0) {
        playlistsGrid.innerHTML = `
          <div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: #a7a7a7;">
            <p style="font-size: 15px; font-weight: 600;">Non hai ancora nessuna playlist 🌟</p>
            <p style="font-size: 13px; margin-top: 5px;">Clicca sul tasto <b>+</b> nella barra a sinistra per crearne una!</p>
          </div>
        `;
        return;
      }

      const nomeUtente = currentUser.user_metadata?.username || currentUser.email.split('@')[0];

      playlists.forEach((pl) => {
        const card = document.createElement('div');
        card.className = 'card';
        
        let imgStyle = '';
        let textContent = pl.name;

        if (pl.image_url) {
          imgStyle = `background-image: url('${pl.image_url}');`;
          textContent = '';
        }

        card.innerHTML = `
          <div class="card-img ${pl.color_class || 'pink-bg-1'}" style="${imgStyle}">
            <span>${textContent}</span>
          </div>
          <p class="card-title">${pl.name}</p>
          <p class="card-subtitle">Di ${nomeUtente}</p>
        `;
        playlistsGrid.appendChild(card);
      });
    }

    // Apri finestrella creazione playlist
    function apriModalPlaylist() {
      if (playlistModal) {
        newPlaylistInput.value = '';
        if (newPlaylistImage) newPlaylistImage.value = '';
        if (fileChosenName) fileChosenName.textContent = 'Nessun file selezionato';
        playlistModal.style.display = 'flex';
        newPlaylistInput.focus();
      }
    }

    if (btnNewPlaylist) btnNewPlaylist.addEventListener('click', apriModalPlaylist);

    // Chiudi finestrella
    if (cancelPlaylistBtn) {
      cancelPlaylistBtn.addEventListener('click', () => {
        playlistModal.style.display = 'none';
      });
    }

    // Salva nuova playlist su Supabase con supporto immagine
    if (savePlaylistBtn) {
      savePlaylistBtn.addEventListener('click', async () => {
        const nome = newPlaylistInput.value.trim();
        if (!nome || !currentUser) return;

        savePlaylistBtn.textContent = 'Creazione...';
        savePlaylistBtn.disabled = true;

        let imageUrl = null;

        if (newPlaylistImage && newPlaylistImage.files && newPlaylistImage.files[0]) {
          const file = newPlaylistImage.files[0];
          imageUrl = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.readAsDataURL(file);
          });
        }

        const colori = ['pink-bg-1', 'pink-bg-2', 'pink-bg-3', 'pink-bg-4'];
        const coloreCasuale = colori[Math.floor(Math.random() * colori.length)];

        const { error } = await supabase
          .from('playlists')
          .insert([{ 
            user_id: currentUser.id, 
            name: nome, 
            color_class: coloreCasuale,
            image_url: imageUrl 
          }]);

        savePlaylistBtn.textContent = 'Crea';
        savePlaylistBtn.disabled = false;

        if (error) {
          alert('Errore nella creazione: ' + error.message);
        } else {
          playlistModal.style.display = 'none';
          caricaPlaylistUtente();
        }
      });
    }

    // Logout cliccando sul profilo in alto a destra
    const profileBtn = document.getElementById('user-profile-btn');
    if (profileBtn) {
      profileBtn.addEventListener('click', async () => {
        if (confirm('Vuoi uscire dal tuo account?')) {
          await supabase.auth.signOut();
          aggiornaStatoUtente(null);
        }
      });
    }

    controllaSessione();
  }
});