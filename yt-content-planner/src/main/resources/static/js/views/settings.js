import { api } from '../api.js';
import {
  LANGUAGES, formatNumberIN, formatCurrencyIN, formatDateIN, formatDateTimeIN, formatMmSs, escapeHtml,
} from '../format.js';

export async function renderPerformanceView(container, ctx) {
  const { channel, toast } = ctx;
  let analyticsDays = 28;
  let [checks, savedOverviewRes] = await Promise.all([
    api.listPerformance(channel.id),
    api.getChannelAnalytics(channel.id, analyticsDays).catch(() => ({ hasSnapshot: false })),
  ]);
  let search = '';
  let checkpointFilter = '';
  let fetchedMeta = null; // { youtubeVideoId, title, thumbnailUrl, publishedAt, youtubeChannelTitle, durationSec }
  let channelOverview = savedOverviewRes?.hasSnapshot ? savedOverviewRes.data : null;
  let analyticsLoading = false;
  let analyticsError = '';

  const pctDeltaBadge = (cur, prev, label) => {
    if (prev === null || prev === undefined || Number(prev) === 0) {
      return cur > 0 ? `<div class="small muted">No data in prev ${label}</div>` : `<div class="small muted">—</div>`;
    }
    const pct = ((Number(cur) - Number(prev)) / Math.abs(Number(prev))) * 100;
    const cls = pct > 0 ? 'delta-pos' : (pct < 0 ? 'delta-neg' : 'muted');
    const arrow = pct > 0 ? '▲' : (pct < 0 ? '▼' : '•');
    return `<div class="small ${cls}">${arrow} ${Math.abs(pct).toFixed(1)}% vs prev ${label}</div>`;
  };

  const renderViewsChart = (daily) => {
    if (!daily || daily.length < 2) {
      return `<div class="muted small" style="padding:18px;text-align:center;">Daily chart will appear once YouTube Analytics reports 2+ days in this window.</div>`;
    }
    const W = 760;
    const H = 185;
    const padL = 44;
    const padR = 14;
    const padT = 16;
    const padB = 28;
    const maxV = Math.max(1, ...daily.map((d) => Number(d.views || 0)));
    const xStep = (W - padL - padR) / (daily.length - 1);
    const pt = (i, v) => ({
      x: padL + i * xStep,
      y: padT + (1 - v / maxV) * (H - padT - padB),
    });
    const coords = daily.map((d, i) => pt(i, Number(d.views || 0)));
    const linePath = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(H - padB).toFixed(1)} L${coords[0].x.toFixed(1)},${(H - padB).toFixed(1)} Z`;
    const gridVals = [0, Math.round(maxV / 2), maxV];
    const gridLines = gridVals.map((gv) => {
      const y = pt(0, gv).y;
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#24314a" stroke-dasharray="3,4" />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" fill="#8fa0be" font-size="10.5" text-anchor="end">${formatNumberIN(gv)}</text>
      `;
    }).join('');
    const labelIdxs = [0, Math.floor((daily.length - 1) / 2), daily.length - 1];
    const xLabels = [...new Set(labelIdxs)].map((i) => {
      const x = coords[i].x;
      const anchor = i === 0 ? 'start' : (i === daily.length - 1 ? 'end' : 'middle');
      const shortDate = formatDateIN(daily[i].date, channel.timezone).replace(/\s\d{4}$/, '');
      return `<text x="${x.toFixed(1)}" y="${H - 8}" fill="#8fa0be" font-size="10.5" text-anchor="${anchor}">${escapeHtml(shortDate)}</text>`;
    }).join('');
    const dots = coords.map((p, i) => {
      const d = daily[i];
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#38bdf8" stroke="#0f1624" stroke-width="1.5"><title>${escapeHtml(formatDateIN(d.date, channel.timezone))}: ${formatNumberIN(d.views)} views · ${d.watchHours.toFixed(2)} watch hrs</title></circle>`;
    }).join('');

    return `
      <svg class="yt-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Daily views chart">
        <defs>
          <linearGradient id="ytAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${areaPath}" fill="url(#ytAreaGrad)" />
        <path d="${linePath}" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />
        ${dots}
        ${xLabels}
      </svg>
    `;
  };

  const renderChannelOverviewPanel = () => {
    if (!channelOverview && !analyticsError) {
      return `
        <div class="card between mb-2" style="gap:14px;">
          <div>
            <h3 class="card-title" style="margin:0 0 2px;">Channel analytics (YouTube Studio overview)</h3>
            <p class="small muted" style="margin:0;">Pull subscribers, last ${analyticsDays} days views, watch time, avg view duration, daily chart, and top videos.</p>
          </div>
          <div class="row-wrap" style="gap:8px;">
            <div class="seg-tabs">
              ${[7, 28, 90].map((d) => `<button type="button" class="seg-tab ${analyticsDays === d ? 'active' : ''}" data-ov-days="${d}">${d}D</button>`).join('')}
            </div>
            <button type="button" class="btn btn-indigo btn-sm" id="btn-fetch-overview" ${channel.youtubeConnected && !analyticsLoading ? '' : 'disabled'}>
              ${analyticsLoading ? 'Fetching…' : 'Fetch channel analytics'}
            </button>
          </div>
        </div>
      `;
    }

    if (analyticsError && !channelOverview) {
      return `
        <div class="card mb-2 stack">
          <div class="between">
            <h3 class="card-title" style="margin:0;">Channel analytics</h3>
            <button type="button" class="btn btn-indigo btn-sm" id="btn-fetch-overview" ${channel.youtubeConnected && !analyticsLoading ? '' : 'disabled'}>Retry</button>
          </div>
          <div class="alert alert-error" style="margin:0;">${escapeHtml(analyticsError)}</div>
        </div>
      `;
    }

    const ov = channelOverview;
    const cur = ov.current || {};
    const prev = ov.previous;
    const netSubs = Number(cur.subscribersGained || 0) - Number(cur.subscribersLost || 0);
    const prevNetSubs = prev ? (Number(prev.subscribersGained || 0) - Number(prev.subscribersLost || 0)) : null;

    return `
      <div class="card stack mb-2 yt-overview-card">
        <div class="between row-wrap">
          <div class="row" style="gap:12px;">
            <div class="avatar" style="width:40px;height:40px;">
              ${ov.thumbnailUrl ? `<img src="${escapeHtml(ov.thumbnailUrl)}" alt="">` : escapeHtml((ov.channelTitle || 'YT').slice(0, 2).toUpperCase())}
            </div>
            <div>
              <div class="row" style="gap:8px;">
                <strong style="font-size:16px;">${escapeHtml(ov.channelTitle || channel.name)}</strong>
                ${ov.customUrl ? `<span class="small muted">${escapeHtml(ov.customUrl)}</span>` : ''}
              </div>
              <div class="small muted">
                ${ov.hiddenSubscriberCount ? 'Subscribers hidden' : `<strong>${formatNumberIN(ov.subscribers)}</strong> subscribers`}
                · ${formatNumberIN(ov.totalVideos)} videos
                · ${formatNumberIN(ov.lifetimeViews)} lifetime views
                · ${escapeHtml(formatDateIN(ov.startDate, channel.timezone))} – ${escapeHtml(formatDateIN(ov.endDate, channel.timezone))}
              </div>
              <div class="small muted" style="margin-top:2px;">
                ${ov.fetchedAt ? `Fetched on <strong>${escapeHtml(formatDateTimeIN(ov.fetchedAt, channel.timezone))} IST</strong>` : ''}
                ${ov.fromCache ? ` · <span class="pill" style="padding:1px 6px;font-size:10.5px;">Saved</span>` : ` · <span class="pill pill-ok" style="padding:1px 6px;font-size:10.5px;">Fresh</span>`}
              </div>
            </div>
          </div>
          <div class="row-wrap" style="gap:8px;">
            <div class="seg-tabs">
              ${[7, 28, 90].map((d) => `<button type="button" class="seg-tab ${analyticsDays === d ? 'active' : ''}" data-ov-days="${d}">${d}D</button>`).join('')}
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-fetch-overview" ${analyticsLoading ? 'disabled' : ''}>
              ${analyticsLoading ? 'Fetching…' : '↻ Refresh'}
            </button>
          </div>
        </div>

        ${ov.analyticsNote ? `<div class="alert alert-warn" style="margin:0;">${escapeHtml(ov.analyticsNote)}</div>` : ''}

        <div class="grid-4">
          <div class="perf-metric yt-studio-kpi">
            <div class="small muted">Views (${ov.days}d)</div>
            <strong class="kpi-big">${formatNumberIN(cur.views)}</strong>
            ${pctDeltaBadge(cur.views, prev?.views, `${ov.days}d`)}
          </div>
          <div class="perf-metric yt-studio-kpi">
            <div class="small muted">Watch time (hours)</div>
            <strong class="kpi-big">${Number(cur.watchHours || 0).toFixed(2)}</strong>
            ${pctDeltaBadge(cur.watchHours, prev?.watchHours, `${ov.days}d`)}
          </div>
          <div class="perf-metric yt-studio-kpi">
            <div class="small muted">Subscribers (${ov.days}d)</div>
            <strong class="kpi-big">${netSubs >= 0 ? '+' : ''}${formatNumberIN(netSubs)}</strong>
            <div class="small muted">+${formatNumberIN(cur.subscribersGained)} gained · -${formatNumberIN(cur.subscribersLost)} lost</div>
            ${prevNetSubs !== null ? pctDeltaBadge(netSubs, prevNetSubs, `${ov.days}d`) : ''}
          </div>
          <div class="perf-metric yt-studio-kpi">
            <div class="small muted">Avg view duration</div>
            <strong class="kpi-big">${formatMmSs(cur.avgViewDurationSec || 0)}</strong>
            <div class="small muted">${Number(cur.avgViewPercentage || 0).toFixed(1)}% avg viewed</div>
          </div>
        </div>

        <div class="yt-chart-box">
          <div class="between mb-1">
            <strong class="small">Daily views (last ${ov.days} days)</strong>
            <span class="small muted">Hover dots for exact views & watch hours</span>
          </div>
          ${renderViewsChart(ov.daily)}
        </div>

        <div class="grid-4">
          <div class="perf-metric"><div class="small muted">Total subscribers</div><strong>${ov.hiddenSubscriberCount ? 'Hidden' : formatNumberIN(ov.subscribers)}</strong></div>
          <div class="perf-metric"><div class="small muted">Likes (${ov.days}d)</div><strong>${formatNumberIN(cur.likes)}</strong></div>
          <div class="perf-metric"><div class="small muted">Comments (${ov.days}d)</div><strong>${formatNumberIN(cur.comments)}</strong></div>
          <div class="perf-metric"><div class="small muted">Shares (${ov.days}d)</div><strong>${formatNumberIN(cur.shares)}</strong></div>
        </div>

        ${(ov.topVideos || []).length ? `
          <div class="yt-top-videos">
            <div class="between mb-1">
              <strong class="small">Top videos (last ${ov.days} days)</strong>
              <span class="small muted">Click "Load" to log a check below</span>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Video</th>
                    <th style="text-align:right;">Views</th>
                    <th style="text-align:right;">Watch hrs</th>
                    <th style="text-align:right;">Subs +</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${ov.topVideos.map((tv) => `
                    <tr>
                      <td>
                        <div class="row" style="gap:10px;">
                          ${tv.thumbnailUrl
                            ? `<img src="${escapeHtml(tv.thumbnailUrl)}" alt="" style="width:60px;aspect-ratio:16/9;object-fit:cover;border-radius:4px;flex-shrink:0;">`
                            : ''}
                          <a href="https://youtu.be/${encodeURIComponent(tv.youtubeVideoId)}" target="_blank" rel="noopener noreferrer" style="color:var(--text);font-weight:500;">${escapeHtml(tv.title)} ↗</a>
                        </div>
                      </td>
                      <td style="text-align:right;font-variant-numeric:tabular-nums;"><strong>${formatNumberIN(tv.views)}</strong></td>
                      <td style="text-align:right;font-variant-numeric:tabular-nums;">${Number(tv.watchHours || 0).toFixed(2)}</td>
                      <td style="text-align:right;font-variant-numeric:tabular-nums;">${tv.subscribersGained > 0 ? `+${formatNumberIN(tv.subscribersGained)}` : '0'}</td>
                      <td style="text-align:right;">
                        <button type="button" class="btn btn-secondary btn-sm" data-load-top="${escapeHtml(tv.youtubeVideoId)}">Load</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  };

  const fmtDelta = (val, decimals = 0) => {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '';
    const num = Number(val);
    const sign = num >= 0 ? '+' : '';
    const formatted = decimals > 0 ? num.toFixed(decimals) : formatNumberIN(num);
    const cls = num > 0 ? 'delta-pos' : (num < 0 ? 'delta-neg' : 'muted');
    return `<div class="small ${cls}">${sign}${formatted} since last</div>`;
  };

  const engagementRate = (c) => {
    if (!c.views || c.views <= 0) return '—';
    const eng = (Number(c.likes || 0) + Number(c.comments || 0)) / Number(c.views) * 100;
    return `${eng.toFixed(1)}%`;
  };

  const computeKpis = () => {
    // Use latest check per unique video so repeated 24H/7D checks don't double-count views
    const latestByVideo = new Map();
    for (const c of checks) {
      const key = c.youtubeVideoId || c.youtubeUrl || String(c.id);
      if (!latestByVideo.has(key)) latestByVideo.set(key, c);
    }
    const unique = [...latestByVideo.values()];
    const totalViews = unique.reduce((acc, c) => acc + Number(c.views || 0), 0);
    const totalWatchHours = unique.reduce((acc, c) => acc + Number(c.watchHours || 0), 0);
    const top = unique.sort((a, b) => Number(b.views || 0) - Number(a.views || 0))[0] || null;
    return { uniqueCount: unique.length, totalViews, totalWatchHours, top };
  };

  const render = () => {
    const kpi = computeKpis();
    const filtered = checks.filter((c) => {
      if (checkpointFilter && c.checkpoint !== checkpointFilter) return false;
      if (search) {
        const hay = `${c.videoTitle || ''} ${c.youtubeUrl || ''} ${c.youtubeChannelTitle || ''}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2 class="page-title">Performance</h2>
          <p class="page-subtitle">${escapeHtml(channel.name)} · Lakh/crore formatting (e.g. 12,50,000 and ₹1,00,000) · Live YouTube Data & Analytics sync.</p>
        </div>
      </div>

      <!-- SECTION 1: YouTube Channel Analytics -->
      <div class="perf-section-header">
        <div class="perf-section-title-row">
          <span class="perf-section-dot yt"></span>
          <h3 class="perf-section-title">Channel analytics from YouTube</h3>
          <span class="pill pill-info">Live API</span>
        </div>
        <span class="small muted">Channel-wide totals & last ${analyticsDays} days from YouTube Studio</span>
      </div>

      ${renderChannelOverviewPanel()}

      <!-- SECTION 2: Log a Performance Check -->
      <div class="perf-section-divider"></div>
      <div class="perf-section-header">
        <div class="perf-section-title-row">
          <span class="perf-section-dot log"></span>
          <h3 class="perf-section-title">Log a performance check</h3>
          <span class="pill">Manual / Fetch</span>
        </div>
        <span class="small muted">Save a 24H, 72H, or 7D snapshot with what worked, what dragged, and your next experiment</span>
      </div>

      <form class="card stack mb-2" id="perf-form">
        <div class="between">
          <span class="small muted">Paste a link from <strong>${escapeHtml(channel.name)}</strong> or click <strong>Load</strong> on any Top Video above.</span>
          ${channel.youtubeConnected
            ? `<span class="pill pill-ok">YouTube connected</span>`
            : `<span class="pill pill-warn">Connect YouTube in Settings to auto-fetch</span>`}
        </div>
        <div class="grid-3">
          <div class="field">
            <label>YouTube link</label>
            <div class="row" style="gap:6px;">
              <input id="perf-url" name="youtubeUrl" placeholder="https://youtu.be/…" required>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-fetch-yt" ${channel.youtubeConnected ? '' : 'disabled'}>Fetch</button>
            </div>
          </div>
          <div class="field">
            <label>Checkpoint</label>
            <select name="checkpoint">
              <option value="24H">24 hours</option>
              <option value="72H">72 hours</option>
              <option value="7D">7 days</option>
              <option value="MANUAL">Manual check</option>
            </select>
          </div>
          <div class="field"><label>Video title (auto-filled on Fetch)</label><input id="perf-title" name="videoTitle" placeholder="e.g. Odoo 20 Full Setup in Hinglish"></div>
        </div>

        <div id="perf-preview" style="display:none;"></div>
        <div id="perf-fetch-note" class="small muted" style="display:none;"></div>

        <div class="grid-4">
          <div class="field"><label>Views</label><input id="perf-views" name="views" type="number" min="0" required placeholder="125000"></div>
          <div class="field"><label>Likes</label><input id="perf-likes" name="likes" type="number" min="0"></div>
          <div class="field"><label>Comments</label><input id="perf-comments" name="comments" type="number" min="0"></div>
          <div class="field"><label>Watch hours</label><input id="perf-watch" name="watchHours" type="number" step="0.01" min="0"></div>
        </div>
        <div class="grid-3">
          <div class="field"><label>Avg view duration (sec)</label><input id="perf-avd" name="avgViewDurationSec" type="number" min="0"></div>
          <div class="field"><label>CTR (%)</label><input id="perf-ctr" name="ctrPercent" type="number" step="0.1" min="0" max="100"></div>
          <div class="field"><label>Revenue (₹)</label><input name="revenueInr" type="number" step="1" min="0"></div>
        </div>
        <div class="grid-3">
          <div class="field"><label>What worked</label><textarea name="whatWorked" rows="2" placeholder="Strong hook, clear demo…"></textarea></div>
          <div class="field"><label>What dragged</label><textarea name="whatDragged" rows="2" placeholder="Slow intro, audio dip…"></textarea></div>
          <div class="field"><label>One experiment for next video</label><textarea name="nextExperiment" rows="2" placeholder="Open with final result in first 5s"></textarea></div>
        </div>
        <div><button class="btn btn-sm" type="submit">Save check</button></div>
      </form>

      <!-- SECTION 3: Previously Checked Videos -->
      <div class="perf-section-divider"></div>
      <div class="perf-section-header">
        <div class="perf-section-title-row">
          <span class="perf-section-dot hist"></span>
          <h3 class="perf-section-title">Previously checked videos</h3>
          <span class="pill">${formatNumberIN(checks.length)} saved</span>
        </div>
        <span class="small muted">Summary & history of checks you logged for ${escapeHtml(channel.name)}</span>
      </div>

      ${checks.length ? `
        <div class="grid-4 mb-2">
          <div class="card kpi-card">
            <div class="small muted">Tracked videos</div>
            <div class="kpi-val">${formatNumberIN(kpi.uniqueCount)}</div>
            <div class="small muted">${formatNumberIN(checks.length)} total check${checks.length === 1 ? '' : 's'}</div>
          </div>
          <div class="card kpi-card">
            <div class="small muted">Saved check views</div>
            <div class="kpi-val">${formatNumberIN(kpi.totalViews)}</div>
            <div class="small muted">Latest check per tracked video</div>
          </div>
          <div class="card kpi-card">
            <div class="small muted">Saved watch hours</div>
            <div class="kpi-val">${kpi.totalWatchHours.toFixed(2)}</div>
            <div class="small muted">Across logged checks</div>
          </div>
          <div class="card kpi-card">
            <div class="small muted">Top checked video</div>
            <div class="kpi-title" title="${escapeHtml(kpi.top?.videoTitle || kpi.top?.youtubeUrl || '')}">${escapeHtml(kpi.top?.videoTitle || kpi.top?.youtubeUrl || '—')}</div>
            <div class="small muted">${kpi.top ? `${formatNumberIN(kpi.top.views)} views` : '—'}</div>
          </div>
        </div>
        <div class="row-wrap mb-1" style="justify-content:space-between;">
          <input id="perf-search" type="search" placeholder="Search saved checks by title…" value="${escapeHtml(search)}" style="max-width:280px;">
          <div class="seg-tabs">
            ${['', '24H', '72H', '7D', 'MANUAL'].map((cp) => `
              <button type="button" class="seg-tab ${checkpointFilter === cp ? 'active' : ''}" data-cp-filter="${cp}">${cp || 'All'}</button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="stack">
        ${filtered.length ? filtered.map((c) => {
          const displayTitle = c.videoTitle || c.youtubeUrl || 'Linked video';
          const hasFeedback = Boolean(c.whatWorked || c.whatDragged || c.nextExperiment);
          return `
            <div class="card perf-card">
              <div class="perf-header">
                <a class="perf-thumb" href="${escapeHtml(c.youtubeUrl || '#')}" target="_blank" rel="noopener noreferrer">
                  ${c.thumbnailUrl
                    ? `<img src="${escapeHtml(c.thumbnailUrl)}" alt="" loading="lazy">`
                    : `<span class="perf-thumb-fallback">▶</span>`}
                  ${c.durationSec ? `<span class="perf-duration">${formatMmSs(c.durationSec)}</span>` : ''}
                </a>
                <div class="perf-title-block">
                  <div class="row-wrap" style="gap:7px;">
                    <span class="pill pill-info">${escapeHtml(c.checkpoint)}</span>
                    ${c.notComparable ? `<span class="pill pill-warn">Not comparable</span>` : ''}
                    ${c.youtubeChannelTitle ? `<span class="small muted">${escapeHtml(c.youtubeChannelTitle)}</span>` : ''}
                  </div>
                  <a class="perf-video-title" href="${escapeHtml(c.youtubeUrl || '#')}" target="_blank" rel="noopener noreferrer" title="Open on YouTube">
                    ${escapeHtml(displayTitle)} <span class="muted small">↗</span>
                  </a>
                  <div class="small muted">
                    ${c.publishedAt ? `Published ${escapeHtml(formatDateIN(c.publishedAt, channel.timezone))} · ` : ''}
                    Checked ${escapeHtml(formatDateTimeIN(c.checkedAt, channel.timezone))}
                    ${c.youtubeVideoId ? ` · <code>${escapeHtml(c.youtubeVideoId)}</code>` : ''}
                  </div>
                </div>
                <div class="row" style="gap:6px;flex-shrink:0;">
                  ${channel.youtubeConnected ? `<button type="button" class="btn btn-secondary btn-sm" data-refresh-check="${c.id}" title="Fetch title, thumbnail, duration, and latest stats from YouTube">↻ Refresh</button>` : ''}
                  <button type="button" class="btn btn-ghost btn-sm" data-del-check="${c.id}">Delete</button>
                </div>
              </div>

              ${c.notComparableReason ? `<div class="alert alert-warn" style="margin:8px 0 0;">${escapeHtml(c.notComparableReason)}</div>` : ''}

              <div class="perf-metrics">
                <div class="perf-metric">
                  <div class="small muted">Views</div>
                  <strong>${formatNumberIN(c.views)}</strong>
                  ${fmtDelta(c.viewsDelta)}
                </div>
                <div class="perf-metric">
                  <div class="small muted">Likes</div>
                  <strong>${formatNumberIN(c.likes)}</strong>
                  ${fmtDelta(c.likesDelta)}
                </div>
                <div class="perf-metric">
                  <div class="small muted">Comments</div>
                  <strong>${formatNumberIN(c.comments)}</strong>
                </div>
                <div class="perf-metric">
                  <div class="small muted">Watch hours</div>
                  <strong>${c.watchHours !== null && c.watchHours !== undefined ? Number(c.watchHours).toFixed(2) : '—'}</strong>
                  ${fmtDelta(c.watchHoursDelta, 2)}
                </div>
                <div class="perf-metric">
                  <div class="small muted">Avg view dur.</div>
                  <strong>${c.avgViewDurationSec ? formatMmSs(c.avgViewDurationSec) : '—'}</strong>
                </div>
                <div class="perf-metric">
                  <div class="small muted">Engagement</div>
                  <strong>${engagementRate(c)}</strong>
                  ${c.ctrPercent !== null && c.ctrPercent !== undefined ? `<div class="small muted">CTR ${c.ctrPercent}%</div>` : ''}
                </div>
                ${c.revenueInr !== null && c.revenueInr !== undefined ? `
                  <div class="perf-metric">
                    <div class="small muted">Revenue</div>
                    <strong>${formatCurrencyIN(c.revenueInr)}</strong>
                  </div>
                ` : ''}
              </div>

              ${hasFeedback ? `
                <div class="grid-3 perf-feedback small">
                  <div><strong class="muted">What worked</strong><div>${escapeHtml(c.whatWorked || '—')}</div></div>
                  <div><strong class="muted">What dragged</strong><div>${escapeHtml(c.whatDragged || '—')}</div></div>
                  <div><strong class="muted">Next experiment</strong><div>${escapeHtml(c.nextExperiment || '—')}</div></div>
                </div>
              ` : ''}
            </div>
          `;
        }).join('') : `<div class="empty-state">${checks.length ? 'No checks match your filter.' : `No performance checks logged yet for ${escapeHtml(channel.name)}.`}</div>`}
      </div>
    `;

    const loadSavedOverview = async (days) => {
      analyticsDays = days;
      analyticsError = '';
      try {
        const res = await api.getChannelAnalytics(channel.id, days);
        channelOverview = res?.hasSnapshot ? res.data : null;
      } catch (err) {
        channelOverview = null;
        analyticsError = err.message;
      }
      render();
    };

    const refreshOverview = async (days = analyticsDays) => {
      analyticsDays = days;
      analyticsLoading = true;
      analyticsError = '';
      render();
      try {
        const res = await api.refreshChannelAnalytics(channel.id, days);
        channelOverview = res?.data || null;
        toast(`Refreshed ${days}-day YouTube analytics`, 'ok');
      } catch (err) {
        analyticsError = err.message;
        toast(err.message, 'err');
      } finally {
        analyticsLoading = false;
        render();
      }
    };

    container.querySelector('#btn-fetch-overview')?.addEventListener('click', () => refreshOverview(analyticsDays));
    container.querySelectorAll('[data-ov-days]').forEach((btn) => {
      btn.addEventListener('click', () => loadSavedOverview(Number(btn.dataset.ovDays)));
    });
    container.querySelectorAll('[data-load-top]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ytId = btn.dataset.loadTop;
        const urlInput = container.querySelector('#perf-url');
        if (urlInput) {
          urlInput.value = `https://youtu.be/${ytId}`;
          urlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          container.querySelector('#btn-fetch-yt')?.click();
        }
      });
    });

    container.querySelector('#perf-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const inp = container.querySelector('#perf-search');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    });
    container.querySelectorAll('[data-cp-filter]').forEach((btn) => {
      btn.addEventListener('click', () => { checkpointFilter = btn.dataset.cpFilter; render(); });
    });

    container.querySelector('#btn-fetch-yt')?.addEventListener('click', async () => {
      const url = container.querySelector('#perf-url').value.trim();
      const btn = container.querySelector('#btn-fetch-yt');
      const noteEl = container.querySelector('#perf-fetch-note');
      const previewEl = container.querySelector('#perf-preview');
      if (!url) { toast('Paste a YouTube link first.', 'err'); return; }
      btn.disabled = true;
      btn.textContent = '…';
      noteEl.style.display = 'none';
      previewEl.style.display = 'none';
      try {
        const stats = await api.fetchYouTubeStats(channel.id, url);
        fetchedMeta = {
          youtubeVideoId: stats.youtubeVideoId,
          videoTitle: stats.title,
          thumbnailUrl: stats.thumbnailUrl,
          publishedAt: stats.publishedAt,
          youtubeChannelTitle: stats.youtubeChannelTitle,
          durationSec: stats.durationSec,
        };
        container.querySelector('#perf-title').value = stats.title || '';
        container.querySelector('#perf-views').value = stats.views ?? '';
        container.querySelector('#perf-likes').value = stats.likes ?? '';
        container.querySelector('#perf-comments').value = stats.comments ?? '';
        container.querySelector('#perf-watch').value = stats.watchHours ?? '';
        container.querySelector('#perf-avd').value = stats.avgViewDurationSec ?? '';

        previewEl.style.display = 'flex';
        previewEl.className = 'perf-preview-bar';
        previewEl.innerHTML = `
          ${stats.thumbnailUrl ? `<img src="${escapeHtml(stats.thumbnailUrl)}" alt="" class="perf-preview-img">` : ''}
          <div style="min-width:0;">
            <strong style="display:block;">${escapeHtml(stats.title || stats.youtubeVideoId)}</strong>
            <div class="small muted">
              ${escapeHtml(stats.youtubeChannelTitle || '')}
              ${stats.publishedAt ? ` · Published ${escapeHtml(formatDateIN(stats.publishedAt, channel.timezone))}` : ''}
              ${stats.durationSec ? ` · ${formatMmSs(stats.durationSec)}` : ''}
            </div>
          </div>
        `;

        noteEl.className = stats.analyticsNote ? 'alert alert-warn' : 'alert alert-ok';
        noteEl.style.margin = '0';
        noteEl.style.display = 'block';
        noteEl.textContent = stats.analyticsNote
          ? stats.analyticsNote
          : 'Loaded live metrics from YouTube Data API + YouTube Analytics API.';
        toast('Stats & title fetched from YouTube', 'ok');
      } catch (err) {
        fetchedMeta = null;
        container.querySelector('#perf-title').value = '';
        container.querySelector('#perf-views').value = '';
        container.querySelector('#perf-likes').value = '';
        container.querySelector('#perf-comments').value = '';
        container.querySelector('#perf-watch').value = '';
        container.querySelector('#perf-avd').value = '';
        noteEl.className = 'alert alert-error';
        noteEl.style.margin = '0';
        noteEl.style.display = 'block';
        noteEl.textContent = err.message;
        toast(err.message, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Fetch';
      }
    });

    container.querySelector('#perf-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api.createPerformance({
        channelId: channel.id,
        youtubeUrl: String(fd.get('youtubeUrl') || '').trim(),
        youtubeVideoId: fetchedMeta?.youtubeVideoId || null,
        videoTitle: String(fd.get('videoTitle') || '').trim() || fetchedMeta?.videoTitle || null,
        thumbnailUrl: fetchedMeta?.thumbnailUrl || null,
        publishedAt: fetchedMeta?.publishedAt || null,
        youtubeChannelTitle: fetchedMeta?.youtubeChannelTitle || null,
        durationSec: fetchedMeta?.durationSec ?? null,
        checkpoint: String(fd.get('checkpoint')),
        views: Number(fd.get('views') || 0),
        likes: fd.get('likes') ? Number(fd.get('likes')) : null,
        comments: fd.get('comments') ? Number(fd.get('comments')) : null,
        watchHours: fd.get('watchHours') ? Number(fd.get('watchHours')) : null,
        avgViewDurationSec: fd.get('avgViewDurationSec') ? Number(fd.get('avgViewDurationSec')) : null,
        ctrPercent: fd.get('ctrPercent') ? Number(fd.get('ctrPercent')) : null,
        revenueInr: fd.get('revenueInr') ? Number(fd.get('revenueInr')) : null,
        whatWorked: String(fd.get('whatWorked') || ''),
        whatDragged: String(fd.get('whatDragged') || ''),
        nextExperiment: String(fd.get('nextExperiment') || ''),
      });
      fetchedMeta = null;
      toast('Performance check saved', 'ok');
      checks = await api.listPerformance(channel.id);
      render();
    });

    container.querySelectorAll('[data-refresh-check]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = '…';
        try {
          const res = await api.refreshPerformance(Number(btn.dataset.refreshCheck));
          toast(res.title ? `Updated "${res.title}"` : 'Check refreshed', 'ok');
          checks = await api.listPerformance(channel.id);
          render();
        } catch (err) {
          toast(err.message, 'err');
          btn.disabled = false;
          btn.textContent = '↻ Refresh';
        }
      });
    });

    container.querySelectorAll('[data-del-check]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api.deletePerformance(Number(btn.dataset.delCheck));
        checks = await api.listPerformance(channel.id);
        render();
      });
    });
  };

  render();
}

export async function renderSettingsView(container, ctx) {
  const { user, channel, onRefreshChannels, onUserUpdated, toast } = ctx;
  let emailPrefs = await api.getEmailPrefs();
  let quota = await api.getQuota(channel.id);

  const render = () => {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2 class="page-title">Settings & Email</h2>
          <p class="page-subtitle">Channel rules, email quiet hours, YouTube quota counters, and account sign-in.</p>
        </div>
      </div>

      <div class="grid-2">
        <form class="card stack" id="channel-form">
          <div class="between">
            <h3 class="card-title" style="margin:0;">Channel settings</h3>
            <span class="pill">${escapeHtml(channel.timezone)}</span>
          </div>
          <div class="field"><label>Channel name</label><input name="name" value="${escapeHtml(channel.name)}" required></div>
          <div class="grid-2">
            <div class="field">
              <label>Language</label>
              <select name="language">
                ${LANGUAGES.map((l) => `<option value="${l}" ${channel.language === l ? 'selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Usual upload time (IST)</label><input name="usualUploadTime" type="time" value="${escapeHtml(channel.usualUploadTime)}"></div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Audience</label><input name="audience" value="${escapeHtml(channel.audience || '')}" placeholder="e.g. Indian devs learning Java"></div>
            <div class="field"><label>Tone</label><input name="tone" value="${escapeHtml(channel.tone || '')}" placeholder="e.g. Practical Hinglish, friendly"></div>
          </div>
          <div class="field"><label>Standard description text</label><textarea name="standardDescription" rows="3">${escapeHtml(channel.standardDescription || '')}</textarea></div>
          <div class="grid-2">
            <div class="field">
              <label>Default privacy</label>
              <select name="defaultPrivacy">
                <option value="PRIVATE" ${channel.defaultPrivacy === 'PRIVATE' ? 'selected' : ''}>Private (recommended)</option>
                <option value="UNLISTED" ${channel.defaultPrivacy === 'UNLISTED' ? 'selected' : ''}>Unlisted</option>
                <option value="PUBLIC" ${channel.defaultPrivacy === 'PUBLIC' ? 'selected' : ''}>Public</option>
              </select>
            </div>
            <div class="field">
              <label>Automatic upload</label>
              <select name="autoUploadEnabled">
                <option value="false" ${!channel.autoUploadEnabled ? 'selected' : ''}>Off (default)</option>
                <option value="true" ${channel.autoUploadEnabled ? 'selected' : ''}>On (only when checklist complete)</option>
              </select>
            </div>
          </div>
          <div class="row-wrap">
            <button class="btn btn-sm" type="submit">Save channel</button>
            <button type="button" class="btn btn-danger btn-sm" id="btn-archive-channel">Archive channel</button>
          </div>
        </form>

        <div class="stack">
          <form class="card stack" id="email-form">
            <h3 class="card-title" style="margin:0;">Email alerts & quiet hours</h3>
            <div class="field"><label>Send emails to</label><input name="recipientEmail" type="email" value="${escapeHtml(emailPrefs.recipientEmail || user.email || '')}"></div>
            <label class="row"><input type="checkbox" name="weeklyPlanEnabled" ${emailPrefs.weeklyPlanEnabled ? 'checked' : ''} style="width:auto;"> Weekly plan (coming uploads & missing scripts)</label>
            <label class="row"><input type="checkbox" name="slotReminderEnabled" ${emailPrefs.slotReminderEnabled ? 'checked' : ''} style="width:auto;"> Reminder before upload slot if not ready</label>
            <div class="grid-3">
              <div class="field"><label>Reminder (24–48 hrs)</label><input name="reminderHoursBefore" type="number" min="24" max="48" value="${emailPrefs.reminderHoursBefore}"></div>
              <div class="field"><label>Quiet start (IST)</label><input name="quietStart" type="time" value="${escapeHtml(emailPrefs.quietStart)}"></div>
              <div class="field"><label>Quiet end (IST)</label><input name="quietEnd" type="time" value="${escapeHtml(emailPrefs.quietEnd)}"></div>
            </div>
            <label class="row"><input type="checkbox" name="uploadSuccessEnabled" ${emailPrefs.uploadSuccessEnabled ? 'checked' : ''} style="width:auto;"> One email when an upload succeeds</label>
            <label class="row"><input type="checkbox" name="uploadFailedEnabled" ${emailPrefs.uploadFailedEnabled ? 'checked' : ''} style="width:auto;"> One email when an upload fails</label>
            <div><button class="btn btn-sm" type="submit">Save email settings</button></div>
          </form>

          <div class="card">
            <div class="between mb-1">
              <h3 class="card-title" style="margin:0;">YouTube connection</h3>
              ${channel.youtubeConnected
                ? `<span class="pill pill-ok">Connected</span>`
                : `<span class="pill">Not connected</span>`}
            </div>
            ${channel.youtubeConnected ? `
              <div class="small muted mb-1">
                Channel ID: <code>${escapeHtml(channel.youtubeChannelId || '—')}</code>
              </div>
              ${(() => {
                if (!channel.youtubeTokenExpiresAt) return '';
                const msLeft = new Date(channel.youtubeTokenExpiresAt).getTime() - Date.now();
                const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));
                if (daysLeft <= 0) {
                  return `<div class="alert alert-error" style="margin:8px 0;">Testing token expired — reconnect YouTube to keep fetching stats.</div>`;
                }
                if (daysLeft <= 2) {
                  return `<div class="alert alert-warn" style="margin:8px 0;">Testing token expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'} — reconnect soon.</div>`;
                }
                return `<div class="small muted mb-1">Testing token expires in ${daysLeft} days (${escapeHtml(formatDateTimeIN(channel.youtubeTokenExpiresAt, channel.timezone))}).</div>`;
              })()}
              <div class="row-wrap mt-1">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-yt-connect">Reconnect YouTube</button>
                <button type="button" class="btn btn-danger btn-sm" id="btn-yt-disconnect">Disconnect</button>
              </div>
            ` : `
              <p class="small muted" style="margin:0 0 10px;">Connect this YouTube channel to fetch live views, likes, comments, and watch hours in Performance check.</p>
              <button type="button" class="btn btn-sm" id="btn-yt-connect">Connect YouTube</button>
            `}
            <div class="hint-box" style="margin-top:10px;">
              Add redirect URI in Google Cloud Console:<br>
              <code>${escapeHtml((window.__API_BASE__ || window.location.origin) + '/api/youtube/callback')}</code>
            </div>
          </div>

          <div class="card">
            <h3 class="card-title">YouTube daily quota (today)</h3>
            <div class="grid-2">
              <div class="group-box">
                <div class="small muted">Uploads</div>
                <strong>${formatNumberIN(quota.uploadsUsed)} / ${formatNumberIN(quota.uploadsLimit)}</strong>
              </div>
              <div class="group-box">
                <div class="small muted">API units</div>
                <strong>${formatNumberIN(quota.unitsUsed)} / ${formatNumberIN(quota.unitsLimit)}</strong>
              </div>
            </div>
            <p class="small muted" style="margin:8px 0 0;">Thumbnail costs ${quota.thumbnailCostUnits} units; captions cost ${quota.captionsCostUnits} units.</p>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-2">
        <div class="card stack">
          <h3 class="card-title" style="margin:0;">Channel rules</h3>
          <form class="row" id="rule-form">
            <input name="ruleText" placeholder="Lesson applied to every new video…" required>
            <button class="btn btn-secondary btn-sm" type="submit">Add</button>
          </form>
          ${(channel.rules || []).length ? (channel.rules || []).map((r) => `
            <div class="group-box between">
              <span>${escapeHtml(r.ruleText)}</span>
              <button class="btn btn-ghost btn-sm" data-del-rule="${r.id}">Remove</button>
            </div>
          `).join('') : `<div class="muted small">No channel rules yet.</div>`}
        </div>

        <div class="card stack">
          <h3 class="card-title" style="margin:0;">Account & Sign-in</h3>
          <div class="small muted">
            Signed in as <strong>${escapeHtml(user.email)}</strong>
            ${user.googleLinked ? ' · <span class="pill pill-ok">Google linked</span>' : ''}
            ${user.hasPassword ? ' · <span class="pill">Password set</span>' : ''}
          </div>
          <form class="stack" id="profile-form">
            <div class="field" style="margin:0;"><label>Display name</label><input name="displayName" value="${escapeHtml(user.displayName)}" required></div>
            <div><button class="btn btn-secondary btn-sm" type="submit">Update name</button></div>
          </form>
          <form class="stack" id="pw-form">
            ${user.hasPassword ? `<div class="field" style="margin:0;"><label>Current password</label><input name="currentPassword" type="password"></div>` : ''}
            <div class="field" style="margin:0;"><label>${user.hasPassword ? 'New password' : 'Add a local password (8+ chars)'}</label><input name="newPassword" type="password" minlength="8" required></div>
            <div><button class="btn btn-secondary btn-sm" type="submit">${user.hasPassword ? 'Change password' : 'Set password'}</button></div>
          </form>
        </div>
      </div>
    `;

    container.querySelector('#btn-yt-connect')?.addEventListener('click', async () => {
      try {
        const res = await api.getYouTubeConnectUrl(channel.id);
        window.location.href = res.url;
      } catch (err) {
        toast(err.message, 'err');
      }
    });
    container.querySelector('#btn-yt-disconnect')?.addEventListener('click', async () => {
      if (!confirm('Disconnect YouTube from this channel?')) return;
      try {
        await api.disconnectYouTube(channel.id);
        toast('YouTube disconnected', 'ok');
        await onRefreshChannels();
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    container.querySelector('#channel-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api.updateChannel(channel.id, {
          name: String(fd.get('name')).trim(),
          language: String(fd.get('language')),
          usualUploadTime: String(fd.get('usualUploadTime')),
          audience: String(fd.get('audience')),
          tone: String(fd.get('tone')),
          standardDescription: String(fd.get('standardDescription')),
          defaultPrivacy: String(fd.get('defaultPrivacy')),
          autoUploadEnabled: String(fd.get('autoUploadEnabled')) === 'true',
        });
        toast('Channel updated', 'ok');
        await onRefreshChannels();
      } catch (err) { toast(err.message, 'err'); }
    });

    container.querySelector('#btn-archive-channel').addEventListener('click', async () => {
      if (!confirm(`Archive "${channel.name}"?`)) return;
      await api.updateChannel(channel.id, { archived: true });
      toast('Channel archived', 'ok');
      await onRefreshChannels();
    });

    container.querySelector('#email-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        emailPrefs = await api.updateEmailPrefs({
          recipientEmail: String(fd.get('recipientEmail') || '').trim(),
          weeklyPlanEnabled: fd.get('weeklyPlanEnabled') === 'on',
          slotReminderEnabled: fd.get('slotReminderEnabled') === 'on',
          reminderHoursBefore: Number(fd.get('reminderHoursBefore') || 24),
          quietStart: String(fd.get('quietStart') || '22:00'),
          quietEnd: String(fd.get('quietEnd') || '08:00'),
          uploadSuccessEnabled: fd.get('uploadSuccessEnabled') === 'on',
          uploadFailedEnabled: fd.get('uploadFailedEnabled') === 'on',
        });
        toast('Email preferences saved', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    });

    container.querySelector('#rule-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ruleText = new FormData(e.target).get('ruleText');
      await api.addChannelRule(channel.id, { ruleText: String(ruleText).trim() });
      toast('Channel rule added', 'ok');
      await onRefreshChannels();
    });
    container.querySelectorAll('[data-del-rule]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api.deleteChannelRule(channel.id, Number(btn.dataset.delRule));
        toast('Rule removed', 'ok');
        await onRefreshChannels();
      });
    });

    container.querySelector('#profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = String(new FormData(e.target).get('displayName')).trim();
      const res = await api.updateProfile(name);
      toast('Profile updated', 'ok');
      onUserUpdated(res.user);
    });
    container.querySelector('#pw-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api.changePassword(String(fd.get('currentPassword') || ''), String(fd.get('newPassword') || ''));
        toast('Password updated', 'ok');
        const me = await api.me();
        onUserUpdated(me.user);
      } catch (err) { toast(err.message, 'err'); }
    });
  };

  render();
}
