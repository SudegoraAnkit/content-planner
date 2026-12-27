import { api } from '../api.js';
import { escapeHtml } from '../format.js';

export function renderAuthView(container, { providers, authError, onSignedIn }) {
  let mode = 'signin';
  let error = authError || '';
  let busy = false;

  const draw = () => {
    const googleEnabled = Boolean(providers?.google);
    const allowReg = providers?.allowRegistration !== false;

    container.innerHTML = `
      <div class="auth-page">
        <div class="auth-card">
          <div class="brand-row">
            <span class="brand-mark">▶</span>
            <h1 style="margin:0;font-size:20px;font-weight:800;">CreatorDesk</h1>
          </div>
          <p class="auth-subtitle">YouTube planner for Indian creators — IST, lakh/crore numbers, 13 languages, and festival calendar.</p>

          ${allowReg ? `
            <div class="auth-tabs">
              <button type="button" class="auth-tab ${mode === 'signin' ? 'active' : ''}" data-mode="signin">Sign in</button>
              <button type="button" class="auth-tab ${mode === 'signup' ? 'active' : ''}" data-mode="signup">Create account</button>
            </div>
          ` : ''}

          ${error ? `<div class="alert alert-error">${escapeHtml(error)}</div>` : ''}

          ${googleEnabled ? `
            <a class="btn-google" href="${escapeHtml((window.__API_BASE__ || '') + (providers.googleLoginUrl || '/oauth2/authorization/google'))}">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
                <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
              </svg>
              <span>Continue with Google</span>
            </a>
          ` : `
            <button type="button" class="btn-google" disabled title="Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable Google Sign-In">
              <span>Google Sign-In (not configured yet)</span>
            </button>
            <div class="hint-box">
              To turn on Google Sign-In, set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> before starting the app.
            </div>
          `}

          <div class="divider">or use email & password</div>

          <form id="auth-form">
            ${mode === 'signin' ? `
              <div class="field">
                <label for="auth-id">Email or username</label>
                <input id="auth-id" name="identifier" type="text" autocomplete="username" required placeholder="you@example.com">
              </div>
              <div class="field">
                <label for="auth-pw">Password</label>
                <input id="auth-pw" name="password" type="password" autocomplete="current-password" required placeholder="••••••••">
              </div>
            ` : `
              <div class="field">
                <label for="auth-name">Display name</label>
                <input id="auth-name" name="displayName" type="text" placeholder="Ambuj Kumar Rai">
              </div>
              <div class="field">
                <label for="auth-email">Email</label>
                <input id="auth-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com">
              </div>
              <div class="field">
                <label for="auth-user">Username (optional)</label>
                <input id="auth-user" name="username" type="text" autocomplete="username" placeholder="ambuj_rai">
              </div>
              <div class="field">
                <label for="auth-pw">Password (8+ characters)</label>
                <input id="auth-pw" name="password" type="password" autocomplete="new-password" minlength="8" required placeholder="At least 8 characters">
              </div>
            `}

            <button type="submit" class="btn btn-block mt-1" ${busy ? 'disabled' : ''}>
              ${busy ? 'Please wait…' : (mode === 'signin' ? 'Sign in' : 'Create account')}
            </button>
          </form>

          <p class="muted small" style="margin:16px 0 0;text-align:center;">
            Your channels, scripts, slots, and rules stay separated per account.
          </p>
        </div>
      </div>
    `;

    container.querySelectorAll('.auth-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        error = '';
        draw();
      });
    });

    const form = container.querySelector('#auth-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      error = '';
      busy = true;
      draw();
      try {
        const fd = new FormData(form);
        let res;
        if (mode === 'signin') {
          res = await api.login({
            identifier: String(fd.get('identifier') || '').trim(),
            password: String(fd.get('password') || ''),
          });
        } else {
          res = await api.register({
            displayName: String(fd.get('displayName') || '').trim(),
            email: String(fd.get('email') || '').trim(),
            username: String(fd.get('username') || '').trim(),
            password: String(fd.get('password') || ''),
          });
        }
        onSignedIn(res.user);
      } catch (err) {
        error = err.message || 'Sign-in failed.';
        busy = false;
        draw();
      }
    });
  };

  draw();
}
