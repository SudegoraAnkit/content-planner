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
};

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
            ${state.channels.length ? `
              <select id="channel-switcher">
                ${state.channels.map((c) => `<option value="${c.id}" ${c.id === ch?.id ? 'selected' : ''}>${escapeHtml(c.name)} (${escapeHtml(c.language)})</option>`).join('')}
              </select>
            ` : `<div class="muted small" style="padding:0 4px;">No channel yet</div>`}
            <button class="btn btn-secondary btn-sm" id="btn-new-channel">+ New channel</button>
          </div>
        </div>

        <div>
          <div class="sidebar-section-title">Studio</div>
          <nav class="nav-list">
            <button class="nav-item ${state.tab === 'plan' || state.tab === 'video' ? 'active' : ''}" data-tab="plan">Plan</button>
            <button class="nav-item ${state.tab === 'calendar' ? 'active' : ''}" data-tab="calendar">Calendar & Festivals</button>
            <button class="nav-item ${state.tab === 'performance' ? 'active' : ''}" data-tab="performance">Performance check</button>
            <button class="nav-item ${state.tab === 'settings' ? 'active' : ''}" data-tab="settings">Settings & Email</button>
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

  root.querySelector('#channel-switcher')?.addEventListener('change', async (e) => {
    state.activeChannelId = Number(e.target.value);
    localStorage.setItem('activeChannelId', String(state.activeChannelId));
    if (state.tab === 'video') state.tab = 'plan';
    await renderApp();
  });
  root.querySelector('#btn-new-channel').addEventListener('click', promptCreateChannel);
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
