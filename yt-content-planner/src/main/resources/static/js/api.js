// Single API gateway module — all server calls go through this file so Tauri can
// override window.__API_BASE__ cleanly without changing any UI code.

const API_BASE = (typeof window !== 'undefined' && window.__API_BASE__) ? window.__API_BASE__ : '';

function readCookie(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + escaped + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

async function request(path, options = {}, attempt = 0) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const xsrf = readCookie('XSRF-TOKEN');
    if (xsrf) {
      headers['X-XSRF-TOKEN'] = xsrf;
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: API_BASE ? 'include' : 'same-origin',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  // Automatic client-side retry with growing gap for transient errors on idempotent GETs
  if (method === 'GET' && attempt < 2 && [429, 502, 503, 504].includes(res.status)) {
    const retryAfterSec = Number(res.headers.get('Retry-After')) || 0;
    const waitMs = Math.min(4000, Math.max(600 * (attempt + 1), retryAfterSec * 1000));
    await new Promise((r) => setTimeout(r, waitMs));
    return request(path, options, attempt + 1);
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code || 'HTTP_ERROR';
    err.fields = data?.fields || null;
    err.retryAfterSeconds = data?.retryAfterSeconds || null;
    throw err;
  }
  return data;
}

export const api = {
  // Auth
  providers: () => request('/api/auth/providers'),
  me: () => request('/api/auth/me'),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  updateProfile: (displayName) => request('/api/auth/profile', { method: 'PUT', body: { displayName } }),
  changePassword: (currentPassword, newPassword) =>
    request('/api/auth/password', { method: 'PUT', body: { currentPassword, newPassword } }),

  // Channels & rules
  listChannels: (includeArchived = false) => request(`/api/channels?includeArchived=${includeArchived}`),
  createChannel: (payload) => request('/api/channels', { method: 'POST', body: payload }),
  updateChannel: (id, payload) => request(`/api/channels/${id}`, { method: 'PATCH', body: payload }),
  addChannelRule: (channelId, payload) => request(`/api/channels/${channelId}/rules`, { method: 'POST', body: payload }),
  deleteChannelRule: (channelId, ruleId) => request(`/api/channels/${channelId}/rules/${ruleId}`, { method: 'DELETE' }),
  getQuota: (channelId) => request(`/api/channels/${channelId}/quota`),
  getYouTubeConnectUrl: (channelId) => request(`/api/channels/${channelId}/youtube/connect-url`),
  disconnectYouTube: (channelId) => request(`/api/channels/${channelId}/youtube`, { method: 'DELETE' }),
  fetchYouTubeStats: (channelId, youtubeUrl) =>
    request(`/api/channels/${channelId}/youtube/fetch-stats`, { method: 'POST', body: { youtubeUrl } }),
  getChannelAnalytics: (channelId, days = 28) =>
    request(`/api/channels/${channelId}/youtube/analytics?days=${days}`),
  refreshChannelAnalytics: (channelId, days = 28) =>
    request(`/api/channels/${channelId}/youtube/analytics/refresh?days=${days}`, { method: 'POST' }),

  // Plan: tree, collections, videos
  getTree: (channelId) => request(`/api/channels/${channelId}/tree`),
  createCollection: (payload) => request('/api/collections', { method: 'POST', body: payload }),
  updateCollection: (id, payload) => request(`/api/collections/${id}`, { method: 'PATCH', body: payload }),
  reorderCollections: (ids) => request('/api/collections/reorder', { method: 'POST', body: { ids } }),
  createGroup: (collectionId, title) => request(`/api/collections/${collectionId}/groups`, { method: 'POST', body: { title } }),
  updateGroup: (collectionId, groupId, title) =>
    request(`/api/collections/${collectionId}/groups/${groupId}`, { method: 'PATCH', body: { title } }),
  reorderGroups: (collectionId, ids) => request(`/api/collections/${collectionId}/groups/reorder`, { method: 'POST', body: { ids } }),
  reorderVideos: (payload) => request('/api/videos/reorder', { method: 'POST', body: payload }),

  listVideos: (channelId, filters = {}) => {
    const params = new URLSearchParams({ channelId: String(channelId) });
    if (filters.stage) params.set('stage', filters.stage);
    if (filters.format) params.set('format', filters.format);
    if (filters.q) params.set('q', filters.q);
    if (filters.collectionId) params.set('collectionId', String(filters.collectionId));
    return request(`/api/videos?${params.toString()}`);
  },
  createVideo: (payload) => request('/api/videos', { method: 'POST', body: payload }),
  getVideo: (id) => request(`/api/videos/${id}`),
  updateVideo: (id, payload) => request(`/api/videos/${id}`, { method: 'PATCH', body: payload }),
  updateSlot: (id, scheduledAt) => request(`/api/videos/${id}/slot`, { method: 'PATCH', body: { scheduledAt } }),
  deleteVideo: (id) => request(`/api/videos/${id}`, { method: 'DELETE' }),
  transferVideo: (id, targetChannelId, copy) =>
    request(`/api/videos/${id}/transfer`, { method: 'POST', body: { targetChannelId, copy } }),
  saveScriptBlocks: (id, blocks, saveVersion, versionLabel) =>
    request(`/api/videos/${id}/script-blocks`, { method: 'PUT', body: { blocks, saveVersion, versionLabel } }),
  saveScriptVersion: (id, label) =>
    request(`/api/videos/${id}/script-versions`, { method: 'POST', body: { label } }),
  restoreScriptVersion: (id, versionId) =>
    request(`/api/videos/${id}/script-versions/${versionId}/restore`, { method: 'POST' }),
  getUploadKit: (id) => request(`/api/videos/${id}/upload-kit`),

  // Calendar & festivals
  getCalendar: (channelId, from, to) =>
    request(`/api/calendar?channelId=${channelId}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  getFestivals: (year = 2027) => request(`/api/festivals?year=${year}`),

  // Email preferences
  getEmailPrefs: () => request('/api/email-preferences'),
  updateEmailPrefs: (payload) => request('/api/email-preferences', { method: 'PUT', body: payload }),

  // Performance checks
  listPerformance: (channelId, videoId = null) => {
    const q = new URLSearchParams({ channelId: String(channelId) });
    if (videoId) q.set('videoId', String(videoId));
    return request(`/api/performance-checks?${q.toString()}`);
  },
  createPerformance: (payload) => request('/api/performance-checks', { method: 'POST', body: payload }),
  refreshPerformance: (id) => request(`/api/performance-checks/${id}/refresh`, { method: 'POST' }),
  deletePerformance: (id) => request(`/api/performance-checks/${id}`, { method: 'DELETE' }),

  // AI help & jobs
  listAiSuggestions: (videoId) => request(`/api/videos/${videoId}/ai-suggestions`),
  generateAi: (videoId, jobType, currentText) =>
    request(`/api/videos/${videoId}/ai-suggestions`, { method: 'POST', body: { jobType, currentText } }),
  decideAi: (id, payload) => request(`/api/ai-suggestions/${id}`, { method: 'PATCH', body: payload }),
  listJobs: (channelId = null) => request(channelId ? `/api/jobs?channelId=${channelId}` : '/api/jobs'),
};
