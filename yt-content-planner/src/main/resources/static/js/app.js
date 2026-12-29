import { api } from './api.js';
import { escapeHtml } from './format.js';
import { renderAuthView } from './views/auth.js';
import { renderPlanView } from './views/plan.js';
import { renderCalendarView } from './views/calendar.js';
import { renderVideoView } from './views/video.js';
import { renderPerformanceView, renderSettingsView } from './views/settings.js';

const root = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

const state = {
  providers: null,
  user: null,
  channels: [],
  activeChannelId: Number(localStorage.getItem('activeChannelId')) || null,
  tab: 'plan', // plan | calendar | performance | settings | video
  activeVideoId: null,
  planViewMode: 'tree',
  channelMenuOpen: false,
};

function channelInitials(name) {
  const words = String(name || 'C').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || 'C').slice(0, 2).toUpperCase();
}

const CH_GRADIENTS = [
  'linear-gradient(135deg, #e11d48 0%, #6366f1 100%)',
  'linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)',
  'linear-gradient(135deg, #10b981 0%, #0d9488 100%)',
  'linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)',
];

function chGrad(idx) {
  return CH_GRADIENTS[idx % CH_GRADIENTS.length];
}

document.addEventListener('click', (e) => {
  if (!state.channelMenuOpen) return;
  if (e.target.closest('.ch-switcher-wrap')) return;
  state.channelMenuOpen = false;
  root.querySelector('.ch-switcher-wrap')?.classList.remove('open');
  root.querySelector('#ch-menu-panel')?.remove();
  root.querySelector('#ch-trigger-btn')?.setAttribute('aria-expanded', 'false');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.channelMenuOpen) {
    state.channelMenuOpen = false;
    root.querySelector('.ch-switcher-wrap')?.classList.remove('open');
    root.querySelector('#ch-menu-panel')?.remove();
    root.querySelector('#ch-trigger-btn')?.setAttribute('aria-expanded', 'false');
  }
});

function toast(message, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind === 'ok' ? 'ok' : (kind === 'err' ? 'err' : '')}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function activeChannel() {
  return state.channels.find((c) => c.id === state.activeChannelId) || state.channels[0] || null;
}

async function refreshChannels() {
  state.channels = await api.listChannels(false);
  if (!state.channels.some((c) => c.id === state.activeChannelId)) {
    state.activeChannelId = state.channels[0]?.id || null;
    if (state.activeChannelId) localStorage.setItem('activeChannelId', String(state.activeChannelId));
  }
  await renderApp();
}

async function promptCreateChannel() {
  const name = prompt('Channel name (e.g. TechMoodly):');
  if (!name?.trim()) return;
  try {
    const ch = await api.createChannel({ name: name.trim(), language: 'Hinglish' });
    state.activeChannelId = ch.id;
    localStorage.setItem('activeChannelId', String(ch.id));
    toast(`Channel "${ch.name}" created`, 'ok');
    await refreshChannels();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function renderApp() {
  if (!state.user) {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get('authError') || '';
    if (authError) window.history.replaceState({}, '', '/');
    renderAuthView(root, {
      providers: state.providers,
      authError,
      onSignedIn: async (user) => {
        state.user = user;
        await refreshChannels();
      },
    });
    return;
  }

  const ch = activeChannel();
  const initials = (state.user.displayName || state.user.username || 'C').slice(0, 2).toUpperCase();

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand-row" style="padding:0 6px;">
          <span class="brand-mark">▶</span>
          <strong style="font-size:16px;">CreatorDesk</strong>
        </div>

        <div>
          <div class="sidebar-section-title">Channel</div>
          <div class="channel-select-row">
            ${ch ? (() => {
              const chIdx = Math.max(0, state.channels.findIndex((c) => c.id === ch.id));
              return `
                <div class="ch-switcher-wrap ${state.channelMenuOpen ? 'open' : ''}">
                  <button type="button" class="ch-trigger" id="ch-trigger-btn" aria-haspopup="listbox" aria-expanded="${state.channelMenuOpen ? 'true' : 'false'}">
                    <span class="ch-avatar" style="background:${chGrad(chIdx)}">${escapeHtml(channelInitials(ch.name))}</span>
                    <span class="ch-trigger-text">
                      <span class="ch-trigger-name">${escapeHtml(ch.name)}</span>
                      <span class="ch-trigger-meta">
                        <span class="status-dot ${ch.youtubeConnected ? 'live' : ''}"></span>
                        <span>${escapeHtml(ch.language)}${ch.youtubeConnected ? ' · Live' : ''}</span>
                      </span>
                    </span>
                    <svg class="ch-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                  </button>
                  ${state.channelMenuOpen ? `
                    <div class="ch-menu" id="ch-menu-panel" role="listbox">
                      <div class="ch-menu-label">Switch channel</div>
                      ${state.channels.map((c, idx) => {
                        const isActive = c.id === ch.id;
                        return `
                          <button type="button" class="ch-option ${isActive ? 'active' : ''}" role="option" aria-selected="${isActive ? 'true' : 'false'}" data-pick-channel="${c.id}">
                            <span class="ch-avatar sm" style="background:${chGrad(idx)}">${escapeHtml(channelInitials(c.name))}</span>
                            <span class="ch-opt-text">
                              <span class="ch-opt-name">${escapeHtml(c.name)}</span>
                              <span class="ch-opt-meta">
                                ${escapeHtml(c.language)} · ${c.videoCount || 0} video${c.videoCount === 1 ? '' : 's'}
                                ${c.youtubeConnected ? ' · <span style="color:#4ade80;">Live</span>' : ''}
                              </span>
                            </span>
                            ${isActive ? `<svg class="ch-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>` : ''}
                          </button>
                        `;
                      }).join('')}
                      <div class="ch-menu-sep"></div>
                      <button type="button" class="ch-option ch-opt-add" id="btn-new-channel-menu">
                        <span class="ch-add-icon">+</span>
                        <span>Create new channel</span>
                      </button>
                    </div>
                  ` : ''}
                </div>
              `;
            })() : `
              <div class="muted small" style="padding:0 4px;">No channel yet</div>
              <button class="btn btn-secondary btn-sm" id="btn-new-channel">+ New channel</button>
            `}
          </div>
        </div>

        <div>
          <div class="sidebar-section-title">Studio</div>
          <nav class="nav-list">
            <button class="nav-item ${state.tab === 'plan' || state.tab === 'video' ? 'active' : ''}" data-tab="plan">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
              <span>Plan</span>
            </button>
            <button class="nav-item ${state.tab === 'calendar' ? 'active' : ''}" data-tab="calendar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <span>Calendar & Festivals</span>
            </button>
            <button class="nav-item ${state.tab === 'performance' ? 'active' : ''}" data-tab="performance">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 14 4-4 4 4 5-6"/></svg>
              <span>Performance check</span>
            </button>
            <button class="nav-item ${state.tab === 'settings' ? 'active' : ''}" data-tab="settings">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              <span>Settings & Email</span>
            </button>
          </nav>
        </div>

        <div class="sidebar-footer">
          <div class="user-chip">
            <div class="avatar">
              ${state.user.avatarUrl ? `<img src="${escapeHtml(state.user.avatarUrl)}" alt="">` : escapeHtml(initials)}
            </div>
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(state.user.displayName)}</div>
              <div class="muted" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(state.user.email)}</div>
            </div>
          </div>
          <button class="btn btn-ghost btn-sm" id="btn-logout" style="justify-content:flex-start;">Sign out</button>
        </div>
      </aside>

      <main class="main-area" id="main-view"></main>
    </div>
  `;

  root.querySelector('#ch-trigger-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.channelMenuOpen = !state.channelMenuOpen;
    renderApp();
  });
  root.querySelectorAll('[data-pick-channel]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const nextId = Number(btn.dataset.pickChannel);
      state.channelMenuOpen = false;
      state.activeChannelId = nextId;
      localStorage.setItem('activeChannelId', String(nextId));
      if (state.tab === 'video') state.tab = 'plan';
      await renderApp();
    });
  });
  root.querySelector('#btn-new-channel-menu')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    state.channelMenuOpen = false;
    await promptCreateChannel();
  });
  root.querySelector('#btn-new-channel')?.addEventListener('click', promptCreateChannel);
  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.tab = btn.dataset.tab;
      state.activeVideoId = null;
      await renderApp();
    });
  });
  root.querySelector('#btn-logout').addEventListener('click', async () => {
    await api.logout();
    state.user = null;
    state.channels = [];
    state.activeVideoId = null;
    await renderApp();
  });

  const main = root.querySelector('#main-view');
  if (!ch) {
    main.innerHTML = `
      <div class="empty-state" style="max-width:520px;margin:60px auto;">
        <h2 style="margin:0 0 8px;color:var(--text);">Welcome, ${escapeHtml(state.user.displayName)}!</h2>
        <p style="margin:0 0 18px;">Create your first YouTube channel to keep plans, scripts, upload slots, checklists, and rules neatly separated.</p>
        <button class="btn" id="btn-first-channel">+ Create your first channel</button>
      </div>
    `;
    main.querySelector('#btn-first-channel').addEventListener('click', promptCreateChannel);
    return;
  }

  const ctx = {
    user: state.user,
    channel: ch,
    channels: state.channels,
    planViewMode: state.planViewMode,
    toast,
    onRefreshChannels: refreshChannels,
    onUserUpdated: (user) => { state.user = user; renderApp(); },
    onOpenVideo: (videoId) => {
      state.activeVideoId = videoId;
      state.tab = 'video';
      renderApp();
    },
    onBack: () => {
      state.activeVideoId = null;
      state.tab = 'plan';
      renderApp();
    },
  };

  try {
    if (state.tab === 'video' && state.activeVideoId) {
      await renderVideoView(main, { ...ctx, videoId: state.activeVideoId });
    } else if (state.tab === 'calendar') {
      await renderCalendarView(main, ctx);
    } else if (state.tab === 'performance') {
      await renderPerformanceView(main, ctx);
    } else if (state.tab === 'settings') {
      await renderSettingsView(main, ctx);
    } else {
      await renderPlanView(main, ctx);
    }
  } catch (err) {
    if (err.status === 401) {
      state.user = null;
      await renderApp();
      return;
    }
    main.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

async function boot() {
  try {
    const [providers, me] = await Promise.all([api.providers(), api.me()]);
    state.providers = providers;
    state.user = me.authenticated ? me.user : null;
    if (state.user) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('youtubeConnected') === '1') {
        state.tab = 'settings';
        toast('YouTube channel connected!', 'ok');
        window.history.replaceState({}, '', '/');
      } else if (params.get('youtubeError')) {
        state.tab = 'settings';
        toast(params.get('youtubeError'), 'err');
        window.history.replaceState({}, '', '/');
      }
      await refreshChannels();
    } else {
      await renderApp();
    }
  } catch (err) {
    const apiBase = window.__API_BASE__ || '';
    root.innerHTML = `
      <div class="auth-page">
        <div class="auth-card">
          <div class="brand-row">
            <span class="brand-mark">▶</span>
            <h1 style="margin:0;font-size:20px;font-weight:800;">CreatorDesk</h1>
          </div>
          <div class="alert alert-warn" style="margin-top:14px;">
            <strong>Backend server not connected yet.</strong><br>
            This static frontend is running on <code>${escapeHtml(window.location.origin)}</code>, but could not reach the Spring Boot API
            ${apiBase ? `at <code>${escapeHtml(apiBase)}</code>` : 'on this same address'}.
          </div>
          <div class="hint-box" style="margin-top:0;">
            <div><strong>How to connect it:</strong></div>
            <div style="margin-top:6px;">1. Deploy <code>yt-content-planner/</code> using its <code>Dockerfile</code> (e.g. Render, Railway, or Fly.io) with <code>APP_CORS_ORIGINS=${escapeHtml(window.location.origin)}</code>.</div>
            <div style="margin-top:4px;">2. Set <code>window.__API_BASE__</code> in <code>config.js</code> to your backend URL and redeploy Vercel.</div>
            <div style="margin-top:4px;">3. Or run locally with <code>mvn spring-boot:run</code> and open <code>http://127.0.0.1:8080</code>.</div>
          </div>
          <p class="small muted" style="margin:12px 0 0;">Details: ${escapeHtml(err.message)}</p>
        </div>
      </div>
    `;
  }
}

boot();
