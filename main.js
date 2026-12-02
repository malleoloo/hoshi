document.addEventListener('DOMContentLoaded', () => {
  // Gestione finestra personalizzata (Tauri) in modo sicuro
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

    const authScreen = document.getElementById('auth-screen');
    const usernameInput = document.getElementById('auth-username');
    const emailInput = document.getElementById('auth-email');
    const passwordInput = document.getElementById('auth-password');
    const submitBtn = document.getElementById('auth-submit-btn');
    const switchModeBtn = document.getElementById('switch-mode-btn');
    const switchText = document.getElementById('switch-text');
    const errorMsg = document.getElementById('auth-error');
    const displayUsername = document.getElementById('display-username');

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
      if (authScreen) {
        if (user) {
          authScreen.style.display = 'none';
          const nome = user.user_metadata?.username || user.email.split('@')[0];
          if (displayUsername) displayUsername.textContent = nome;
        } else {
          authScreen.style.display = 'flex';
        }
      }
    }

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