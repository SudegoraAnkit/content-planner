import { api } from '../api.js';
import {
  STAGES, FORMATS, stageMeta, formatLabel, formatDateTimeIN, toIstDatetimeLocal, istLocalToIso, escapeHtml,
} from '../format.js';

function loadCollapsedSet(key) {
  try {
    const raw = localStorage.getItem(key);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function saveCollapsedSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    // ignore storage quota errors
  }
}

function pluralVideos(n) {
  return `${n} ${n === 1 ? 'video' : 'videos'}`;
}

function stageBadgeHtml(stageKey) {
  const st = stageMeta(stageKey);
  return `<span class="stage-badge" style="background:${st.bg};border-color:${st.border};color:${st.text};"><span class="stage-dot" style="background:${st.color}"></span>${escapeHtml(st.label)}</span>`;
}

function defaultSlotLocal(usualUploadTime = '18:00') {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(tomorrow);
  const get = (t) => parts.find((p) => p.type === t)?.value || '01';
  return `${get('year')}-${get('month')}-${get('day')}T${usualUploadTime || '18:00'}`;
}

const COLL_GRADIENTS = [
  'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
  'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
  'linear-gradient(135deg, #10b981 0%, #0d9488 100%)',
  'linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)',
  'linear-gradient(135deg, #ec4899 0%, #e11d48 100%)',
];

function monogramFor(title) {
  const words = String(title || 'C').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || 'C').slice(0, 2).toUpperCase();
}

function collectAllTreeVideos(data) {
  if (!data) return [];
  return [
    ...(data.oneOffVideos || []),
    ...(data.shorts || []),
    ...(data.collections || []).flatMap((c) => [
      ...(c.ungroupedVideos || []),
      ...(c.groups || []).flatMap((g) => g.videos || []),
    ]),
  ];
}

function computeCourseStats(coll) {
  const all = [
    ...(coll.ungroupedVideos || []),
    ...(coll.groups || []).flatMap((g) => g.videos || []),
  ];
  const scheduled = all.filter((v) => Boolean(v.scheduledAt)).length;
  const ready = all.filter((v) => v.checklistReady && v.stage !== 'PUBLISHED').length;
  const published = coll.publishedVideos || 0;
  const failed = all.filter((v) => v.uploadFailed).length;
  const wip = all.filter((v) => v.stage !== 'IDEA' && v.stage !== 'PUBLISHED' && !v.checklistReady && !v.scheduledAt).length;
  return { total: coll.totalVideos || all.length, scheduled, ready, published, failed, wip };
}

function renderCourseProgressBar(stats) {
  if (!stats.total) return '';
  const pct = (n) => ((n / stats.total) * 100).toFixed(1);
  const donePct = Math.round(((stats.published + stats.ready) / stats.total) * 100);
  return `
    <div class="coll-progress-wrap" title="${stats.published} published · ${stats.ready} ready · ${stats.scheduled} scheduled">
      <div class="coll-progress-track">
        ${stats.published > 0 ? `<div class="coll-progress-seg pub" style="width:${pct(stats.published)}%"></div>` : ''}
        ${stats.ready > 0 ? `<div class="coll-progress-seg ready" style="width:${pct(stats.ready)}%"></div>` : ''}
        ${stats.scheduled > 0 ? `<div class="coll-progress-seg sched" style="width:${pct(stats.scheduled)}%"></div>` : ''}
        ${stats.wip > 0 ? `<div class="coll-progress-seg wip" style="width:${pct(stats.wip)}%"></div>` : ''}
      </div>
      <span class="small muted">${donePct}% ready/live</span>
    </div>
  `;
}

function computeCourseRollup(coll) {
  const stats = computeCourseStats(coll);
  const parts = [
    `<span>${pluralVideos(stats.total)}</span>`,
    `<span>${stats.scheduled} scheduled</span>`,
    `<span class="${stats.published > 0 ? 'rollup-ok' : ''}">${stats.published} published</span>`,
  ];
  if (stats.ready > 0) parts.push(`<span class="rollup-ok">${stats.ready} ready</span>`);
  if (stats.failed > 0) parts.push(`<span class="rollup-err">${stats.failed} failed</span>`);
  return parts.join('<span aria-hidden="true">·</span>');
}

export async function renderPlanView(container, ctx) {
  const { channel, onOpenVideo, toast } = ctx;
  let viewMode = ctx.planViewMode || 'tree'; // tree | board | table
  let filters = { stage: '', format: '', q: '' };
  let treeData = null;
  let videos = [];

  const collKey = `ytp.collapsedColls.${channel.id}`;
  const grpKey = `ytp.collapsedGroups.${channel.id}`;
  const collapsedColls = loadCollapsedSet(collKey);
  const collapsedGroups = loadCollapsedSet(grpKey);

  let showEmptyBuckets = false;
  let openMenuKey = null; // 'new' | 'coll:<id>' | 'grp:<id>' | 'vid:<id>'
  let openSlotVideoId = null;
  let editingCollId = null;
  let editingGroupId = null;
  let moveModalVideo = null; // { id, title, collectionId, groupId }
  let dragState = null; // { kind: 'coll' | 'group' | 'video', id, collectionId, groupId }

  // Clean up any previous document listeners from an earlier Plan view mount
  if (container.__planCleanup) container.__planCleanup();

  // Close popovers on outside click / Escape
  const onDocClick = (e) => {
    if (!container.querySelector('.capture-bar')) {
      cleanup();
      return;
    }
    if (e.target.closest('.menu-wrap') || e.target.closest('.split-wrap') || e.target.closest('.vr-slot-cell')) return;
    if (openMenuKey || openSlotVideoId) {
      openMenuKey = null;
      openSlotVideoId = null;
      render();
    }
  };
  const onDocKey = (e) => {
    if (!container.querySelector('.capture-bar')) {
      cleanup();
      return;
    }
    if (e.key === 'Escape' && (openMenuKey || openSlotVideoId || moveModalVideo || editingCollId !== null || editingGroupId !== null)) {
      openMenuKey = null;
      openSlotVideoId = null;
      moveModalVideo = null;
      editingCollId = null;
      editingGroupId = null;
      render();
    }
  };
  const cleanup = () => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onDocKey);
    if (container.__planCleanup === cleanup) delete container.__planCleanup;
  };
  container.__planCleanup = cleanup;
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onDocKey);

  const loadData = async () => {
    if (viewMode === 'tree') {
      treeData = await api.getTree(channel.id);
    } else {
      videos = await api.listVideos(channel.id, filters);
    }
  };

  const getVideoList = (collectionId, groupId, bucket) => {
    if (collectionId) {
      const coll = (treeData.collections || []).find((c) => c.id === collectionId);
      if (!coll) return [];
      if (groupId) {
        const grp = (coll.groups || []).find((g) => g.id === groupId);
        return grp ? [...grp.videos] : [];
      }
      return [...(coll.ungroupedVideos || [])];
    }
    if (bucket === 'SHORT') return [...(treeData.shorts || [])];
    return [...(treeData.oneOffVideos || [])];
  };

  const clearDragStyles = () => {
    container.querySelectorAll('.is-dragging, .drag-over-coll, .drag-over-zone, .drop-before, .drop-after')
      .forEach((el) => el.classList.remove('is-dragging', 'drag-over-coll', 'drag-over-zone', 'drop-before', 'drop-after'));
  };

  const drawVideoRow = (v, idx, listLen, listMeta, parentType = null) => {
    const metaAttr = `data-list-coll="${listMeta.collectionId ?? ''}" data-list-grp="${listMeta.groupId ?? ''}" data-list-bucket="${listMeta.bucket || ''}"`;
    // Omit redundant Course/Show pill when already nested inside that container
    const showFormatPill = !parentType || (v.format !== parentType);
    const checklistLabel = `${v.checklistCompleted}/${v.checklistTotal}`;
    const checklistTitle = `${v.checklistCompleted} of ${v.checklistTotal} upload checklist items complete`;
    const slotOpen = openSlotVideoId === v.id;
    const menuOpen = openMenuKey === `vid:${v.id}`;

    return `
      <div class="video-row" draggable="true" data-video-id="${v.id}" data-vidx="${idx}" ${metaAttr}>
        <div class="vr-title-cell">
          <span class="drag-handle" title="Drag to reorder or move">⠿</span>
          <span class="vr-index">${String(idx + 1).padStart(2, '0')}</span>
          <span class="vr-title-text" title="${escapeHtml(v.title)}">${escapeHtml(v.title)}</span>
          ${showFormatPill ? `<span class="pill">${escapeHtml(formatLabel(v.format))}</span>` : ''}
          ${v.uploadFailed ? `<span class="pill pill-err">Failed</span>` : ''}
        </div>
        <div class="vr-stage-cell">
          ${stageBadgeHtml(v.stage)}
        </div>
        <div class="vr-progress-cell ${v.checklistReady ? 'done' : ''}" title="${escapeHtml(checklistTitle)}" aria-label="${escapeHtml(checklistTitle)}">
          ${checklistLabel} <span class="unit">checklist</span>
        </div>
        <div class="vr-slot-cell">
          <button type="button" class="slot-btn ${v.scheduledAt ? 'has-slot' : ''}" data-open-slot="${v.id}" title="${v.scheduledAt ? 'Edit IST upload slot' : `Quick-set IST slot (default ${channel.usualUploadTime})`}">
            ${v.scheduledAt ? escapeHtml(formatDateTimeIN(v.scheduledAt, channel.timezone)) : '+ Slot'}
          </button>
          ${slotOpen ? `
            <div class="slot-popover" data-slot-pop="${v.id}">
              <label style="margin:0;">Upload slot (IST · Asia/Kolkata)</label>
              <input type="datetime-local" class="slot-input" value="${escapeHtml(v.scheduledAt ? toIstDatetimeLocal(v.scheduledAt) : defaultSlotLocal(channel.usualUploadTime))}">
              <div class="row between">
                ${v.scheduledAt
                  ? `<button type="button" class="btn btn-ghost btn-sm" data-clear-slot="${v.id}">Clear</button>`
                  : `<span class="small muted">Default ${escapeHtml(channel.usualUploadTime)}</span>`}
                <div class="row">
                  <button type="button" class="btn btn-secondary btn-sm" data-cancel-slot="1">Cancel</button>
                  <button type="button" class="btn btn-sm" data-save-slot="${v.id}">Save</button>
                </div>
              </div>
            </div>
          ` : ''}
        </div>
        <div class="menu-wrap">
          <button type="button" class="icon-btn" data-toggle-menu="vid:${v.id}" aria-label="More actions for ${escapeHtml(v.title)}" aria-expanded="${menuOpen ? 'true' : 'false'}">⋯</button>
          ${menuOpen ? `
            <div class="popover-menu" role="menu">
              <button type="button" class="popover-item" data-act-open-video="${v.id}">Open video</button>
              <button type="button" class="popover-item" data-act-move-modal="${v.id}">Move to module…</button>
              <div class="popover-sep"></div>
              <button type="button" class="popover-item" data-move-video="-1" data-video-id="${v.id}" data-vidx="${idx}" ${metaAttr} ${idx === 0 ? 'disabled' : ''}>Move up <span>↑</span></button>
              <button type="button" class="popover-item" data-move-video="1" data-video-id="${v.id}" data-vidx="${idx}" ${metaAttr} ${idx === listLen - 1 ? 'disabled' : ''}>Move down <span>↓</span></button>
              <div class="popover-sep"></div>
              <button type="button" class="popover-item danger" data-act-delete-video="${v.id}">Delete</button>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  };

  const drawTree = () => {
    const collections = treeData?.collections || [];
    const oneOffs = treeData?.oneOffVideos || [];
    const shorts = treeData?.shorts || [];
    const hasActiveCourses = collections.length > 0;

    // Track empty top-level buckets (One-off / Shorts) so they stay tucked away when active courses exist
    const showOneOffs = !hasActiveCourses || oneOffs.length > 0 || showEmptyBuckets;
    const showShorts = !hasActiveCourses || shorts.length > 0 || showEmptyBuckets;
    const hiddenBuckets = [];
    if (hasActiveCourses && oneOffs.length === 0 && !showEmptyBuckets) hiddenBuckets.push('One-off videos');
    if (hasActiveCourses && shorts.length === 0 && !showEmptyBuckets) hiddenBuckets.push('Shorts');
    for (const c of collections) {
      if ((c.ungroupedVideos || []).length === 0 && !showEmptyBuckets) {
        if (!hiddenBuckets.includes('Unassigned')) hiddenBuckets.push('Unassigned');
      }
    }

    const collHtml = collections.map((c, idx) => {
      const typeLabel = c.type === 'COURSE' ? 'Course' : 'Show';
      const groupLabel = c.type === 'COURSE' ? 'Module' : 'Season';
      const isCollapsed = collapsedColls.has(c.id);
      const ugList = c.ungroupedVideos || [];
      const collMenuOpen = openMenuKey === `coll:${c.id}`;
      const showUnassigned = ugList.length > 0 || showEmptyBuckets;

      return `
        <div class="coll-card ${isCollapsed ? 'collapsed' : ''}" data-coll-id="${c.id}" data-coll-idx="${idx}">
          <div class="coll-header" draggable="true" data-drag-coll="${c.id}">
            <div class="coll-title-block">
              <div class="row-wrap" style="gap:8px;min-width:0;">
                <span class="drag-handle" title="Drag to reorder ${typeLabel.toLowerCase()}">⠿</span>
                <button type="button" class="collapse-btn" data-toggle-coll="${c.id}" aria-label="${isCollapsed ? 'Expand' : 'Collapse'} ${escapeHtml(c.title)}" title="${isCollapsed ? 'Expand' : 'Collapse'}">
                  ${isCollapsed ? '▸' : '▾'}
                </button>
                <span class="coll-monogram" style="background:${COLL_GRADIENTS[idx % COLL_GRADIENTS.length]}">${escapeHtml(monogramFor(c.title))}</span>
                <span class="pill pill-info">${typeLabel}</span>
                ${editingCollId === c.id ? `
                  <form class="inline-title-form" data-rename-coll-form="${c.id}">
                    <input type="text" class="inline-title-input" value="${escapeHtml(c.title)}" maxlength="200" required>
                    <button type="submit" class="btn btn-sm">Save</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-cancel-rename-coll="1">Cancel</button>
                  </form>
                ` : `
                  <strong class="coll-title-text" data-dbl-rename-coll="${c.id}" title="Double-click to edit ${typeLabel.toLowerCase()} title">${escapeHtml(c.title)}</strong>
                `}
                ${c.language ? `<span class="pill">${escapeHtml(c.language)}</span>` : ''}
              </div>
              <div class="coll-rollup">
                ${computeCourseRollup(c)}
              </div>
              ${renderCourseProgressBar(computeCourseStats(c))}
            </div>
            <div class="row" style="gap:6px;">
              <button type="button" class="btn btn-ghost btn-sm" data-add-group="${c.id}" data-group-label="${groupLabel}">+ ${groupLabel}</button>
              <button type="button" class="btn btn-secondary btn-sm" data-add-coll-video="${c.id}" data-coll-type="${c.type}">+ Video</button>
              <div class="menu-wrap">
                <button type="button" class="icon-btn" data-toggle-menu="coll:${c.id}" aria-label="More actions for ${escapeHtml(c.title)}" aria-expanded="${collMenuOpen ? 'true' : 'false'}">⋯</button>
                ${collMenuOpen ? `
                  <div class="popover-menu" role="menu">
                    <button type="button" class="popover-item" data-act-rename-coll="${c.id}">Edit title</button>
                    <div class="popover-sep"></div>
                    <button type="button" class="popover-item" data-move-coll="-1" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>Move up <span>↑</span></button>
                    <button type="button" class="popover-item" data-move-coll="1" data-idx="${idx}" ${idx === collections.length - 1 ? 'disabled' : ''}>Move down <span>↓</span></button>
                  </div>
                ` : ''}
              </div>
            </div>
          </div>

          <div class="coll-body">
            ${(c.groups || []).map((g, gIdx) => {
              const gCollapsed = collapsedGroups.has(g.id);
              const gv = g.videos || [];
              const gMenuOpen = openMenuKey === `grp:${g.id}`;
              const isEmpty = gv.length === 0;
              const modCode = `${c.type === 'SHOW' ? 'S' : 'M'}${gIdx + 1}`;
              return `
                <div class="group-section ${gCollapsed ? 'collapsed' : ''} ${isEmpty ? 'is-empty' : ''}" data-drop-zone="video" data-zone-coll="${c.id}" data-zone-grp="${g.id}" data-group-card="${g.id}" data-coll-id="${c.id}" data-gidx="${gIdx}">
                  <div class="group-header" draggable="true" data-drag-group="${g.id}" data-coll-id="${c.id}">
                    <div class="row-wrap" style="gap:8px;min-width:0;flex:1;">
                      <span class="drag-handle" title="Drag to reorder ${groupLabel.toLowerCase()}">⠿</span>
                      ${isEmpty
                        ? `<span class="collapse-spacer" aria-hidden="true"></span>`
                        : `<button type="button" class="collapse-btn" data-toggle-grp="${g.id}" aria-label="${gCollapsed ? 'Expand' : 'Collapse'} ${escapeHtml(g.title)}">${gCollapsed ? '▸' : '▾'}</button>`}
                      <span class="mod-badge ${isEmpty ? '' : 'has-videos'}">${modCode}</span>
                      ${editingGroupId === g.id ? `
                        <form class="inline-title-form" data-rename-grp-form="${g.id}" data-coll-id="${c.id}">
                          <input type="text" class="inline-title-input" value="${escapeHtml(g.title)}" maxlength="200" required>
                          <button type="submit" class="btn btn-sm">Save</button>
                          <button type="button" class="btn btn-ghost btn-sm" data-cancel-rename-grp="1">Cancel</button>
                        </form>
                      ` : `
                        <span class="mod-title coll-title-text" data-dbl-rename-grp="${g.id}" title="Double-click to edit ${groupLabel.toLowerCase()} title">${escapeHtml(g.title)}</span>
                      `}
                    </div>
                    <div class="row" style="gap:8px;">
                      <span class="mod-meta">${pluralVideos(g.totalVideos)}${g.totalVideos > 0 ? ` · ${g.publishedVideos} published` : ''}</span>
                      <button type="button" class="btn btn-ghost btn-sm" data-add-grp-video="${g.id}" data-coll-id="${c.id}" data-coll-type="${c.type}">+ Add</button>
                      <div class="menu-wrap">
                        <button type="button" class="icon-btn" data-toggle-menu="grp:${g.id}" aria-label="More actions for ${escapeHtml(g.title)}" aria-expanded="${gMenuOpen ? 'true' : 'false'}">⋯</button>
                        ${gMenuOpen ? `
                          <div class="popover-menu" role="menu">
                            <button type="button" class="popover-item" data-act-rename-grp="${g.id}">Edit title</button>
                            <div class="popover-sep"></div>
                            <button type="button" class="popover-item" data-move-grp="-1" data-coll-id="${c.id}" data-gidx="${gIdx}" ${gIdx === 0 ? 'disabled' : ''}>Move up <span>↑</span></button>
                            <button type="button" class="popover-item" data-move-grp="1" data-coll-id="${c.id}" data-gidx="${gIdx}" ${gIdx === c.groups.length - 1 ? 'disabled' : ''}>Move down <span>↓</span></button>
                          </div>
                        ` : ''}
                      </div>
                    </div>
                  </div>
                  ${!isEmpty ? `
                    <div class="group-videos">
                      <div class="video-col-head" aria-hidden="true">
                        <span>Video</span>
                        <span>Stage</span>
                        <span>Checklist</span>
                        <span style="text-align:right;">Slot (IST)</span>
                        <span></span>
                      </div>
                      ${gv.map((v, vIdx) => drawVideoRow(v, vIdx, gv.length, { collectionId: c.id, groupId: g.id }, c.type)).join('')}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}

            ${showUnassigned ? `
              <div class="group-section ${ugList.length === 0 ? 'is-empty' : ''}" data-drop-zone="video" data-zone-coll="${c.id}" data-zone-grp="">
                <div class="group-header">
                  <div class="row" style="gap:8px;">
                    <span class="collapse-spacer" aria-hidden="true"></span>
                    <span class="mod-badge">UN</span>
                    <span class="mod-title">Unassigned videos</span>
                  </div>
                  <span class="mod-meta">${pluralVideos(ugList.length)}</span>
                </div>
                ${ugList.length
                  ? `<div class="group-videos">${ugList.map((v, vIdx) => drawVideoRow(v, vIdx, ugList.length, { collectionId: c.id, groupId: null }, c.type)).join('')}</div>`
                  : `<div class="drop-empty-hint" style="margin:6px 10px 10px;">Drop a video here to keep it in ${escapeHtml(c.title)} without a ${groupLabel.toLowerCase()}.</div>`}
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');

    const showBucketGrid = showOneOffs || showShorts;

    return `
      ${collections.length ? `
        <div class="tree-toolbar">
          <span class="small muted">${collections.length} ${collections.length === 1 ? 'course / show' : 'courses & shows'}</span>
          <div class="row" style="gap:4px;">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-expand-all">Expand all</button>
            <span class="muted small">·</span>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-collapse-all">Collapse all</button>
          </div>
        </div>
      ` : ''}

      ${collHtml || `<div class="empty-state mb-2">No courses or shows in ${escapeHtml(channel.name)} yet. Use <strong>+ New</strong> above to create one.</div>`}

      ${showBucketGrid ? `
        <div class="bucket-grid">
          ${showOneOffs ? `
            <div class="card" data-drop-zone="video" data-zone-coll="" data-zone-grp="" data-zone-bucket="ONE_OFF">
              <div class="between mb-1">
                <h3 class="card-title" style="margin:0;">One-off videos</h3>
                <span class="small muted">${pluralVideos(oneOffs.length)}</span>
              </div>
              ${oneOffs.length
                ? oneOffs.map((v, vIdx) => drawVideoRow(v, vIdx, oneOffs.length, { collectionId: null, groupId: null, bucket: 'ONE_OFF' }, 'ONE_OFF')).join('')
                : `<div class="drop-empty-hint">Drop a video here to detach it from a course or show.</div>`}
            </div>
          ` : ''}
          ${showShorts ? `
            <div class="card" data-drop-zone="video" data-zone-coll="" data-zone-grp="" data-zone-bucket="SHORT">
              <div class="between mb-1">
                <h3 class="card-title" style="margin:0;">Shorts</h3>
                <span class="small muted">${pluralVideos(shorts.length)}</span>
              </div>
              ${shorts.length
                ? shorts.map((v, vIdx) => drawVideoRow(v, vIdx, shorts.length, { collectionId: null, groupId: null, bucket: 'SHORT' }, 'SHORT')).join('')
                : `<div class="drop-empty-hint">No Shorts yet.</div>`}
            </div>
          ` : ''}
        </div>
      ` : ''}

      ${hiddenBuckets.length ? `
        <div class="empty-buckets-bar">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-toggle-empty">
            Show empty buckets (${hiddenBuckets.length})
          </button>
        </div>
      ` : (hasActiveCourses && showEmptyBuckets ? `
        <div class="empty-buckets-bar">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-toggle-empty">
            Hide empty buckets
          </button>
        </div>
      ` : '')}
    `;
  };

  const renderMoveModal = () => {
    if (!moveModalVideo) return '';
    const collections = treeData?.collections || [];
    const currentColl = collections.find((c) => c.id === moveModalVideo.collectionId) || null;
    const groups = currentColl?.groups || [];
    return `
      <div class="modal-backdrop" id="move-backdrop">
        <div class="modal-card" style="max-width:440px;">
          <div class="between mb-2">
            <h3 style="margin:0;">Move video</h3>
            <button type="button" class="icon-btn" id="move-close">✕</button>
          </div>
          <p class="small muted" style="margin:0 0 12px;">${escapeHtml(moveModalVideo.title)}</p>
          <div class="field">
            <label>Course / Show</label>
            <select id="mm-coll">
              <option value="">Standalone (One-off video)</option>
              ${collections.map((c) => `<option value="${c.id}" ${moveModalVideo.collectionId === c.id ? 'selected' : ''}>${c.type === 'COURSE' ? 'Course' : 'Show'}: ${escapeHtml(c.title)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label id="mm-grp-label">${currentColl?.type === 'SHOW' ? 'Season' : 'Module'}</label>
            <select id="mm-grp" ${currentColl ? '' : 'disabled'}>
              <option value="">Unassigned</option>
              ${groups.map((g) => `<option value="${g.id}" ${moveModalVideo.groupId === g.id ? 'selected' : ''}>${escapeHtml(g.title)}</option>`).join('')}
            </select>
          </div>
          <div class="row" style="justify-content:flex-end;margin-top:14px;">
            <button type="button" class="btn btn-secondary btn-sm" id="move-cancel">Cancel</button>
            <button type="button" class="btn btn-sm" id="move-save">Move</button>
          </div>
        </div>
      </div>
    `;
  };

  const drawBoard = () => `
    <div class="board-wrap">
      ${STAGES.map((st) => {
        const colVideos = videos.filter((v) => v.stage === st.key);
        return `
          <div class="board-col" data-stage="${st.key}">
            <div class="board-col-header">
              <span class="row"><span class="stage-dot" style="background:${st.color}"></span>${escapeHtml(st.label)}</span>
              <span class="pill">${colVideos.length}</span>
            </div>
            ${colVideos.map((v) => `
              <div class="board-card" draggable="true" data-video-id="${v.id}">
                <div style="font-weight:600;">${escapeHtml(v.title)}</div>
                <div class="row-wrap">
                  <span class="pill">${escapeHtml(formatLabel(v.format))}</span>
                  <span class="pill ${v.checklistReady ? 'pill-ok' : ''}" title="${v.checklistCompleted} of ${v.checklistTotal} upload checklist items complete">${v.checklistCompleted}/${v.checklistTotal} checklist</span>
                  ${v.uploadFailed ? `<span class="pill pill-err">Failed</span>` : ''}
                </div>
                ${v.scheduledAt ? `<div class="small muted">${escapeHtml(formatDateTimeIN(v.scheduledAt, channel.timezone))}</div>` : ''}
              </div>
            `).join('')}
          </div>
        `;
      }).join('')}
    </div>
  `;

  const drawTable = () => `
    <div class="card">
      <div class="row-wrap mb-2">
        <input id="tbl-search" type="search" placeholder="Search title or notes…" value="${escapeHtml(filters.q)}" style="max-width:260px;">
        <select id="tbl-stage" style="max-width:190px;">
          <option value="">All stages</option>
          ${STAGES.map((s) => `<option value="${s.key}" ${filters.stage === s.key ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
        </select>
        <select id="tbl-format" style="max-width:190px;">
          <option value="">All formats</option>
          ${FORMATS.map((f) => `<option value="${f.key}" ${filters.format === f.key ? 'selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}
        </select>
        <button type="button" class="btn btn-secondary btn-sm" id="tbl-apply">Filter</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Format</th>
              <th>Stage</th>
              <th>Language</th>
              <th>Checklist</th>
              <th>Upload slot (IST)</th>
            </tr>
          </thead>
          <tbody>
            ${videos.length ? videos.map((v) => `
              <tr class="clickable" data-video-id="${v.id}">
                <td>
                  <strong>${escapeHtml(v.title)}</strong>
                  ${v.collectionTitle ? `<div class="small muted">${escapeHtml(v.collectionTitle)}${v.groupTitle ? ` › ${escapeHtml(v.groupTitle)}` : ' › Unassigned'}</div>` : ''}
                  ${v.uploadFailed ? `<span class="pill pill-err">Upload failed</span>` : ''}
                </td>
                <td>${escapeHtml(formatLabel(v.format))}</td>
                <td>${stageBadgeHtml(v.stage)}</td>
                <td>${escapeHtml(v.effectiveLanguage || '')}</td>
                <td><span class="pill ${v.checklistReady ? 'pill-ok' : 'pill-warn'}" title="${v.checklistCompleted} of ${v.checklistTotal} upload checklist items complete">${v.checklistCompleted}/${v.checklistTotal} checklist</span></td>
                <td class="small muted">${v.scheduledAt ? escapeHtml(formatDateTimeIN(v.scheduledAt, channel.timezone)) : 'Unscheduled'}</td>
              </tr>
            `).join('') : `<tr><td colspan="6" class="muted" style="text-align:center;padding:24px;">No videos match your filter.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const bindTreeInteractions = () => {
    container.querySelector('#btn-toggle-empty')?.addEventListener('click', () => {
      showEmptyBuckets = !showEmptyBuckets;
      render();
    });

    // Overflow menus (⋯)
    container.querySelectorAll('[data-toggle-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSlotVideoId = null;
        const key = btn.dataset.toggleMenu;
        openMenuKey = openMenuKey === key ? null : key;
        render();
      });
    });

    // Inline Course / Show title rename (from ⋯ menu or double-click)
    const startRenameColl = (id) => {
      openMenuKey = null;
      openSlotVideoId = null;
      editingCollId = id;
      render();
      const input = container.querySelector(`[data-rename-coll-form="${id}"] .inline-title-input`);
      if (input) {
        input.focus();
        input.select();
      }
    };
    container.querySelectorAll('[data-act-rename-coll]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        startRenameColl(Number(btn.dataset.actRenameColl));
      });
    });
    container.querySelectorAll('[data-dbl-rename-coll]').forEach((el) => {
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        startRenameColl(Number(el.dataset.dblRenameColl));
      });
    });
    container.querySelectorAll('[data-cancel-rename-coll]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        editingCollId = null;
        render();
      });
    });
    container.querySelectorAll('[data-rename-coll-form]').forEach((form) => {
      form.addEventListener('click', (e) => e.stopPropagation());
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = Number(form.dataset.renameCollForm);
        const newTitle = form.querySelector('.inline-title-input').value.trim();
        if (!newTitle) return;
        try {
          await api.updateCollection(id, { title: newTitle });
          editingCollId = null;
          toast('Course title updated', 'ok');
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Inline Module / Season title rename (from ⋯ menu or double-click)
    const startRenameGrp = (id) => {
      openMenuKey = null;
      openSlotVideoId = null;
      editingCollId = null;
      editingGroupId = id;
      render();
      const input = container.querySelector(`[data-rename-grp-form="${id}"] .inline-title-input`);
      if (input) {
        input.focus();
        input.select();
      }
    };
    container.querySelectorAll('[data-act-rename-grp]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        startRenameGrp(Number(btn.dataset.actRenameGrp));
      });
    });
    container.querySelectorAll('[data-dbl-rename-grp]').forEach((el) => {
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        startRenameGrp(Number(el.dataset.dblRenameGrp));
      });
    });
    container.querySelectorAll('[data-cancel-rename-grp]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        editingGroupId = null;
        render();
      });
    });
    container.querySelectorAll('[data-rename-grp-form]').forEach((form) => {
      form.addEventListener('click', (e) => e.stopPropagation());
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const grpId = Number(form.dataset.renameGrpForm);
        const collId = Number(form.dataset.collId);
        const newTitle = form.querySelector('.inline-title-input').value.trim();
        if (!newTitle) return;
        try {
          await api.updateGroup(collId, grpId, newTitle);
          editingGroupId = null;
          toast('Module title updated', 'ok');
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Overflow menu actions
    container.querySelectorAll('[data-act-open-video]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openMenuKey = null;
        onOpenVideo(Number(btn.dataset.actOpenVideo));
      });
    });
    container.querySelectorAll('[data-act-move-modal]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const vid = Number(btn.dataset.actMoveModal);
        openMenuKey = null;
        // Locate video inside treeData
        const all = [
          ...(treeData.oneOffVideos || []),
          ...(treeData.shorts || []),
          ...(treeData.collections || []).flatMap((c) => [
            ...(c.ungroupedVideos || []),
            ...(c.groups || []).flatMap((g) => g.videos || []),
          ]),
        ];
        const found = all.find((x) => x.id === vid);
        if (found) {
          moveModalVideo = {
            id: found.id,
            title: found.title,
            collectionId: found.collectionId,
            groupId: found.groupId,
          };
          render();
        }
      });
    });
    container.querySelectorAll('[data-act-delete-video]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const vid = Number(btn.dataset.actDeleteVideo);
        openMenuKey = null;
        if (!confirm('Delete this video?')) return;
        try {
          await api.deleteVideo(vid);
          toast('Video deleted', 'ok');
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Move modal wiring
    const mmColl = container.querySelector('#mm-coll');
    const mmGrp = container.querySelector('#mm-grp');
    const mmLabel = container.querySelector('#mm-grp-label');
    mmColl?.addEventListener('change', () => {
      const nextId = mmColl.value ? Number(mmColl.value) : null;
      const coll = (treeData.collections || []).find((c) => c.id === nextId) || null;
      mmLabel.textContent = coll?.type === 'SHOW' ? 'Season' : 'Module';
      if (!coll) {
        mmGrp.innerHTML = '<option value="">Unassigned</option>';
        mmGrp.disabled = true;
      } else {
        mmGrp.disabled = false;
        mmGrp.innerHTML = '<option value="">Unassigned</option>'
          + (coll.groups || []).map((g) => `<option value="${g.id}">${escapeHtml(g.title)}</option>`).join('');
      }
    });
    const closeMove = () => { moveModalVideo = null; render(); };
    container.querySelector('#move-close')?.addEventListener('click', closeMove);
    container.querySelector('#move-cancel')?.addEventListener('click', closeMove);
    container.querySelector('#move-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'move-backdrop') closeMove();
    });
    container.querySelector('#move-save')?.addEventListener('click', async () => {
      const collVal = mmColl.value ? Number(mmColl.value) : null;
      const grpVal = collVal && mmGrp.value ? Number(mmGrp.value) : null;
      try {
        await api.updateVideo(moveModalVideo.id, {
          collectionId: collVal,
          clearCollection: !collVal,
          groupId: grpVal,
          clearGroup: !collVal || !grpVal,
        });
        moveModalVideo = null;
        toast('Video moved', 'ok');
        await loadData();
        render();
      } catch (err) { toast(err.message, 'err'); }
    });

    // Inline IST slot popover
    container.querySelectorAll('[data-open-slot]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openMenuKey = null;
        const vid = Number(btn.dataset.openSlot);
        openSlotVideoId = openSlotVideoId === vid ? null : vid;
        render();
      });
    });
    container.querySelectorAll('.slot-popover').forEach((pop) => {
      pop.addEventListener('click', (e) => e.stopPropagation());
    });
    container.querySelectorAll('[data-cancel-slot]').forEach((btn) => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); openSlotVideoId = null; render(); });
    });
    container.querySelectorAll('[data-save-slot]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const vid = Number(btn.dataset.saveSlot);
        const pop = btn.closest('.slot-popover');
        const val = pop.querySelector('.slot-input').value;
        if (!val) return;
        try {
          await api.updateSlot(vid, istLocalToIso(val));
          openSlotVideoId = null;
          toast('Upload slot saved (IST)', 'ok');
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
    container.querySelectorAll('[data-clear-slot]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const vid = Number(btn.dataset.clearSlot);
        try {
          await api.updateSlot(vid, null);
          openSlotVideoId = null;
          toast('Upload slot cleared', 'ok');
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Collapse / Expand Courses & Shows
    container.querySelectorAll('[data-toggle-coll]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.dataset.toggleColl);
        if (collapsedColls.has(id)) collapsedColls.delete(id);
        else collapsedColls.add(id);
        saveCollapsedSet(collKey, collapsedColls);
        render();
      });
    });

    // Collapse / Expand Modules & Seasons
    container.querySelectorAll('[data-toggle-grp]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.dataset.toggleGrp);
        if (collapsedGroups.has(id)) collapsedGroups.delete(id);
        else collapsedGroups.add(id);
        saveCollapsedSet(grpKey, collapsedGroups);
        render();
      });
    });

    container.querySelector('#btn-expand-all')?.addEventListener('click', () => {
      collapsedColls.clear();
      collapsedGroups.clear();
      saveCollapsedSet(collKey, collapsedColls);
      saveCollapsedSet(grpKey, collapsedGroups);
      render();
    });

    container.querySelector('#btn-collapse-all')?.addEventListener('click', () => {
      for (const c of (treeData.collections || [])) {
        collapsedColls.add(c.id);
      }
      saveCollapsedSet(collKey, collapsedColls);
      render();
    });

    // Video Move up / Move down inside overflow menu
    container.querySelectorAll('[data-move-video]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        openMenuKey = null;
        const collId = btn.dataset.listColl ? Number(btn.dataset.listColl) : null;
        const grpId = btn.dataset.listGrp ? Number(btn.dataset.listGrp) : null;
        const bucket = btn.dataset.listBucket || '';
        const list = getVideoList(collId, grpId, bucket);
        const idx = Number(btn.dataset.vidx);
        const nextIdx = idx + Number(btn.dataset.moveVideo);
        if (nextIdx < 0 || nextIdx >= list.length) return;
        [list[idx], list[nextIdx]] = [list[nextIdx], list[idx]];
        try {
          await api.reorderVideos({
            collectionId: collId,
            groupId: grpId,
            targetFormat: collId ? null : (bucket || null),
            ids: list.map((v) => v.id),
          });
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Drag Courses / Shows to reorder (and accept dropped videos when collapsed)
    container.querySelectorAll('[data-drag-coll]').forEach((header) => {
      header.addEventListener('dragstart', (e) => {
        if (editingCollId !== null || e.target.closest('button') || e.target.closest('input') || e.target.closest('form')) {
          e.preventDefault();
          return;
        }
        const id = Number(header.dataset.dragColl);
        dragState = { kind: 'coll', id };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `coll:${id}`);
        header.closest('.coll-card')?.classList.add('is-dragging');
      });
      header.addEventListener('dragend', () => { dragState = null; clearDragStyles(); });
    });

    container.querySelectorAll('.coll-card').forEach((card) => {
      card.addEventListener('dragover', (e) => {
        if (!dragState) return;
        if (dragState.kind === 'coll' && dragState.id !== Number(card.dataset.collId)) {
          e.preventDefault();
          card.classList.add('drag-over-coll');
        } else if (dragState.kind === 'video' && card.classList.contains('collapsed')) {
          e.preventDefault();
          card.classList.add('drag-over-coll');
        }
      });
      card.addEventListener('dragleave', (e) => {
        if (!card.contains(e.relatedTarget)) card.classList.remove('drag-over-coll');
      });
      card.addEventListener('drop', async (e) => {
        if (!dragState) return;
        const targetCollId = Number(card.dataset.collId);
        if (dragState.kind === 'coll' && dragState.id !== targetCollId) {
          e.preventDefault();
          e.stopPropagation();
          clearDragStyles();
          const list = [...(treeData.collections || [])];
          const fromIdx = list.findIndex((c) => c.id === dragState.id);
          const toIdx = list.findIndex((c) => c.id === targetCollId);
          if (fromIdx < 0 || toIdx < 0) return;
          const [moved] = list.splice(fromIdx, 1);
          list.splice(toIdx, 0, moved);
          dragState = null;
          try {
            await api.reorderCollections(list.map((c) => c.id));
            toast('Course order updated', 'ok');
            await loadData();
            render();
          } catch (err) { toast(err.message, 'err'); }
        } else if (dragState.kind === 'video' && card.classList.contains('collapsed')) {
          e.preventDefault();
          e.stopPropagation();
          const videoId = dragState.id;
          dragState = null;
          clearDragStyles();
          const targetList = getVideoList(targetCollId, null, '').filter((v) => v.id !== videoId);
          targetList.push({ id: videoId });
          try {
            await api.reorderVideos({ collectionId: targetCollId, groupId: null, ids: targetList.map((v) => v.id) });
            toast('Video moved into course', 'ok');
            await loadData();
            render();
          } catch (err) { toast(err.message, 'err'); }
        }
      });
    });

    // Drag Modules / Seasons to reorder inside the same Course/Show
    container.querySelectorAll('[data-drag-group]').forEach((header) => {
      header.addEventListener('dragstart', (e) => {
        if (editingGroupId !== null || e.target.closest('button') || e.target.closest('input') || e.target.closest('form')) {
          e.preventDefault();
          return;
        }
        e.stopPropagation();
        const id = Number(header.dataset.dragGroup);
        const collectionId = Number(header.dataset.collId);
        dragState = { kind: 'group', id, collectionId };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `group:${id}`);
        header.closest('.group-section')?.classList.add('is-dragging');
      });
      header.addEventListener('dragend', () => { dragState = null; clearDragStyles(); });
    });

    container.querySelectorAll('[data-group-card]').forEach((gCard) => {
      gCard.addEventListener('dragover', (e) => {
        if (dragState?.kind === 'group'
          && dragState.collectionId === Number(gCard.dataset.collId)
          && dragState.id !== Number(gCard.dataset.groupCard)) {
          e.preventDefault();
          e.stopPropagation();
          gCard.classList.add('drag-over-zone');
        }
      });
      gCard.addEventListener('drop', async (e) => {
        if (dragState?.kind !== 'group') return;
        const targetCollId = Number(gCard.dataset.collId);
        const targetGrpId = Number(gCard.dataset.groupCard);
        if (dragState.collectionId !== targetCollId || dragState.id === targetGrpId) return;
        e.preventDefault();
        e.stopPropagation();
        clearDragStyles();
        const coll = (treeData.collections || []).find((c) => c.id === targetCollId);
        if (!coll) return;
        const list = [...(coll.groups || [])];
        const fromIdx = list.findIndex((g) => g.id === dragState.id);
        const toIdx = list.findIndex((g) => g.id === targetGrpId);
        if (fromIdx < 0 || toIdx < 0) return;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        dragState = null;
        try {
          await api.reorderGroups(targetCollId, list.map((g) => g.id));
          toast('Module order updated', 'ok');
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Drag Videos to reorder or move across modules/courses/buckets
    container.querySelectorAll('.video-row[draggable="true"]').forEach((row) => {
      row.addEventListener('dragstart', (e) => {
        if (e.target.closest('button') || e.target.closest('.slot-popover')) { e.preventDefault(); return; }
        e.stopPropagation();
        const id = Number(row.dataset.videoId);
        dragState = {
          kind: 'video',
          id,
          collectionId: row.dataset.listColl ? Number(row.dataset.listColl) : null,
          groupId: row.dataset.listGrp ? Number(row.dataset.listGrp) : null,
          bucket: row.dataset.listBucket || '',
        };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `video:${id}`);
        row.classList.add('is-dragging');
      });
      row.addEventListener('dragend', () => { dragState = null; clearDragStyles(); });

      row.addEventListener('dragover', (e) => {
        if (dragState?.kind !== 'video' || dragState.id === Number(row.dataset.videoId)) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = row.getBoundingClientRect();
        const before = (e.clientY - rect.top) < rect.height / 2;
        row.classList.toggle('drop-before', before);
        row.classList.toggle('drop-after', !before);
      });
      row.addEventListener('dragleave', () => {
        row.classList.remove('drop-before', 'drop-after');
      });
      row.addEventListener('drop', async (e) => {
        if (dragState?.kind !== 'video') return;
        const targetId = Number(row.dataset.videoId);
        if (dragState.id === targetId) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = row.getBoundingClientRect();
        const before = (e.clientY - rect.top) < rect.height / 2;
        const targetCollId = row.dataset.listColl ? Number(row.dataset.listColl) : null;
        const targetGrpId = row.dataset.listGrp ? Number(row.dataset.listGrp) : null;
        const targetBucket = row.dataset.listBucket || '';
        const movedId = dragState.id;
        dragState = null;
        clearDragStyles();

        const targetList = getVideoList(targetCollId, targetGrpId, targetBucket).filter((v) => v.id !== movedId);
        const targetIdx = targetList.findIndex((v) => v.id === targetId);
        const insertAt = targetIdx < 0 ? targetList.length : (before ? targetIdx : targetIdx + 1);
        targetList.splice(insertAt, 0, { id: movedId });

        try {
          await api.reorderVideos({
            collectionId: targetCollId,
            groupId: targetGrpId,
            targetFormat: targetCollId ? null : (targetBucket || null),
            ids: targetList.map((v) => v.id),
          });
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Drop video into an empty module, unassigned rail, or bucket card
    container.querySelectorAll('[data-drop-zone="video"]').forEach((zone) => {
      zone.addEventListener('dragover', (e) => {
        if (dragState?.kind !== 'video') return;
        e.preventDefault();
        zone.classList.add('drag-over-zone');
      });
      zone.addEventListener('dragleave', (e) => {
        if (!zone.contains(e.relatedTarget)) zone.classList.remove('drag-over-zone');
      });
      zone.addEventListener('drop', async (e) => {
        if (dragState?.kind !== 'video') return;
        e.preventDefault();
        e.stopPropagation();
        const targetCollId = zone.dataset.zoneColl ? Number(zone.dataset.zoneColl) : null;
        const targetGrpId = zone.dataset.zoneGrp ? Number(zone.dataset.zoneGrp) : null;
        const targetBucket = zone.dataset.zoneBucket || '';
        const movedId = dragState.id;
        dragState = null;
        clearDragStyles();

        const targetList = getVideoList(targetCollId, targetGrpId, targetBucket).filter((v) => v.id !== movedId);
        targetList.push({ id: movedId });

        try {
          await api.reorderVideos({
            collectionId: targetCollId,
            groupId: targetGrpId,
            targetFormat: targetCollId ? null : (targetBucket || null),
            ids: targetList.map((v) => v.id),
          });
          toast('Video moved', 'ok');
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
  };

  const renderPlanKpis = () => {
    const all = viewMode === 'tree' ? collectAllTreeVideos(treeData) : videos;
    const total = all.length;
    const ready = all.filter((v) => v.checklistReady && v.stage !== 'PUBLISHED').length;
    const scheduledList = all.filter((v) => Boolean(v.scheduledAt))
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    const upcoming = scheduledList.find((v) => new Date(v.scheduledAt) >= new Date()) || scheduledList[0] || null;
    const published = all.filter((v) => v.stage === 'PUBLISHED').length;
    const pubPct = total > 0 ? Math.round((published / total) * 100) : 0;
    const collCount = viewMode === 'tree' ? (treeData?.collections?.length || 0) : null;

    return `
      <div class="plan-kpi-strip">
        <div class="studio-kpi">
          <div class="studio-kpi-icon slate">🎬</div>
          <div style="min-width:0;">
            <div class="studio-kpi-num">${total}</div>
            <div class="studio-kpi-label">Total videos</div>
            <div class="studio-kpi-sub">${collCount !== null ? `${collCount} ${collCount === 1 ? 'course/show' : 'courses & shows'}` : escapeHtml(channel.name)}</div>
          </div>
        </div>
        <div class="studio-kpi">
          <div class="studio-kpi-icon emerald">✓</div>
          <div style="min-width:0;">
            <div class="studio-kpi-num">${ready}</div>
            <div class="studio-kpi-label">Ready to upload</div>
            <div class="studio-kpi-sub">${ready > 0 ? 'Checklist complete' : 'Finish checklists to upload'}</div>
          </div>
        </div>
        <div class="studio-kpi">
          <div class="studio-kpi-icon indigo">◷</div>
          <div style="min-width:0;">
            <div class="studio-kpi-num">${scheduledList.length}</div>
            <div class="studio-kpi-label">Scheduled</div>
            <div class="studio-kpi-sub">${upcoming ? escapeHtml(formatDateTimeIN(upcoming.scheduledAt, channel.timezone)) : 'No upcoming slot'}</div>
          </div>
        </div>
        <div class="studio-kpi">
          <div class="studio-kpi-icon rose">▶</div>
          <div style="min-width:0;">
            <div class="studio-kpi-num">${published}</div>
            <div class="studio-kpi-label">Published</div>
            <div class="studio-kpi-sub">${pubPct}% of pipeline live</div>
          </div>
        </div>
      </div>
    `;
  };

  const render = () => {
    const newMenuOpen = openMenuKey === 'new';

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2 class="page-title">Plan</h2>
          <p class="page-subtitle">${escapeHtml(channel.name)} · ${escapeHtml(channel.language)} · IST (${escapeHtml(channel.usualUploadTime)} usual slot)</p>
        </div>
        <div class="seg-tabs">
          <button type="button" class="seg-tab ${viewMode === 'tree' ? 'active' : ''}" data-view="tree">Tree</button>
          <button type="button" class="seg-tab ${viewMode === 'board' ? 'active' : ''}" data-view="board">Board</button>
          <button type="button" class="seg-tab ${viewMode === 'table' ? 'active' : ''}" data-view="table">Table</button>
        </div>
      </div>

      ${renderPlanKpis()}

      <div class="capture-bar">
        <form class="quick-add" id="quick-add-form">
          <input id="qa-title" type="text" placeholder="Save a new idea (title only + format)…" required>
          <select id="qa-format">
            ${FORMATS.map((f) => `<option value="${f.key}">${escapeHtml(f.label)}</option>`).join('')}
          </select>
          <button class="btn" type="submit">+ Save idea</button>
        </form>
        ${viewMode === 'tree' ? `
          <div class="capture-utilities">
            <div class="split-wrap">
              <button type="button" class="btn btn-secondary" id="btn-new-split" aria-expanded="${newMenuOpen ? 'true' : 'false'}">+ New ▾</button>
              ${newMenuOpen ? `
                <div class="popover-menu" role="menu">
                  <button type="button" class="popover-item" id="btn-new-course">New course</button>
                  <button type="button" class="popover-item" id="btn-new-show">New show</button>
                </div>
              ` : ''}
            </div>
          </div>
        ` : ''}
      </div>

      <div id="plan-body">
        ${viewMode === 'tree' ? drawTree() : (viewMode === 'board' ? drawBoard() : drawTable())}
      </div>

      ${renderMoveModal()}
    `;

    // View mode switch
    container.querySelectorAll('.seg-tab').forEach((btn) => {
      btn.addEventListener('click', async () => {
        viewMode = btn.dataset.view;
        ctx.planViewMode = viewMode;
        openMenuKey = null;
        openSlotVideoId = null;
        await loadData();
        render();
      });
    });

    // Quick add idea
    container.querySelector('#quick-add-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = container.querySelector('#qa-title').value.trim();
      const format = container.querySelector('#qa-format').value;
      if (!title) return;
      try {
        await api.createVideo({ channelId: channel.id, title, format });
        toast('Idea saved', 'ok');
        await loadData();
        render();
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // + New ▾ split menu
    container.querySelector('#btn-new-split')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openSlotVideoId = null;
      openMenuKey = openMenuKey === 'new' ? null : 'new';
      render();
    });

    // Open video on row click
    container.querySelectorAll('[data-video-id]').forEach((el) => {
      if (el.tagName === 'BUTTON') return;
      el.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('.drag-handle')
          || e.target.closest('.menu-wrap') || e.target.closest('.vr-slot-cell')) return;
        onOpenVideo(Number(el.dataset.videoId));
      });
    });

    // Tree creation actions
    container.querySelector('#btn-new-course')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      openMenuKey = null;
      const title = prompt('Course title:');
      if (!title?.trim()) return render();
      try {
        await api.createCollection({ channelId: channel.id, type: 'COURSE', title: title.trim() });
        toast('Course added', 'ok');
        await loadData();
        render();
      } catch (err) { toast(err.message, 'err'); }
    });
    container.querySelector('#btn-new-show')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      openMenuKey = null;
      const title = prompt('Show title:');
      if (!title?.trim()) return render();
      try {
        await api.createCollection({ channelId: channel.id, type: 'SHOW', title: title.trim() });
        toast('Show added', 'ok');
        await loadData();
        render();
      } catch (err) { toast(err.message, 'err'); }
    });
    container.querySelectorAll('[data-add-group]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const title = prompt(`${btn.dataset.groupLabel} title:`);
        if (!title?.trim()) return;
        try {
          await api.createGroup(Number(btn.dataset.addGroup), title.trim());
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
    container.querySelectorAll('[data-add-coll-video]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const title = prompt('Video title:');
        if (!title?.trim()) return;
        try {
          await api.createVideo({
            channelId: channel.id,
            title: title.trim(),
            format: btn.dataset.collType,
            collectionId: Number(btn.dataset.addCollVideo),
          });
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
    container.querySelectorAll('[data-add-grp-video]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const title = prompt('Video title:');
        if (!title?.trim()) return;
        try {
          await api.createVideo({
            channelId: channel.id,
            title: title.trim(),
            format: btn.dataset.collType,
            collectionId: Number(btn.dataset.collId),
            groupId: Number(btn.dataset.addGrpVideo),
          });
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
    container.querySelectorAll('[data-move-coll]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        openMenuKey = null;
        const dir = Number(btn.dataset.moveColl);
        const idx = Number(btn.dataset.idx);
        const list = [...(treeData.collections || [])];
        const nextIdx = idx + dir;
        if (nextIdx < 0 || nextIdx >= list.length) return;
        [list[idx], list[nextIdx]] = [list[nextIdx], list[idx]];
        await api.reorderCollections(list.map((c) => c.id));
        await loadData();
        render();
      });
    });
    container.querySelectorAll('[data-move-grp]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        openMenuKey = null;
        const collId = Number(btn.dataset.collId);
        const coll = (treeData.collections || []).find((c) => c.id === collId);
        if (!coll) return;
        const idx = Number(btn.dataset.gidx);
        const nextIdx = idx + Number(btn.dataset.moveGrp);
        const list = [...coll.groups];
        if (nextIdx < 0 || nextIdx >= list.length) return;
        [list[idx], list[nextIdx]] = [list[nextIdx], list[idx]];
        await api.reorderGroups(collId, list.map((g) => g.id));
        await loadData();
        render();
      });
    });

    if (viewMode === 'tree') {
      bindTreeInteractions();
    }

    // Board drag-and-drop
    container.querySelectorAll('.board-card').forEach((card) => {
      card.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', card.dataset.videoId);
      });
    });
    container.querySelectorAll('.board-col').forEach((col) => {
      col.addEventListener('dragover', (e) => {
        e.preventDefault();
        col.classList.add('drag-over');
      });
      col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
      col.addEventListener('drop', async (e) => {
        e.preventDefault();
        col.classList.remove('drag-over');
        const videoId = Number(e.dataTransfer.getData('text/plain'));
        const nextStage = col.dataset.stage;
        if (!videoId || !nextStage) return;
        try {
          await api.updateVideo(videoId, { stage: nextStage });
          await loadData();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Table filters
    container.querySelector('#tbl-apply')?.addEventListener('click', async () => {
      filters.q = container.querySelector('#tbl-search').value.trim();
      filters.stage = container.querySelector('#tbl-stage').value;
      filters.format = container.querySelector('#tbl-format').value;
      await loadData();
      render();
    });
  };

  await loadData();
  render();
}
