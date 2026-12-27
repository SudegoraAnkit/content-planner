import { api } from '../api.js';
import { STAGES, FORMATS, stageMeta, formatLabel, formatDateTimeIN, escapeHtml } from '../format.js';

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

  // Active drag payload inside the tree view
  let dragState = null; // { kind: 'coll' | 'group' | 'video', id, collectionId, groupId }

  const loadData = async () => {
    if (viewMode === 'tree') {
      treeData = await api.getTree(channel.id);
    } else {
      videos = await api.listVideos(channel.id, filters);
    }
  };

  const drawVideoPillRow = (v, idx, listLen, listMeta) => {
    const st = stageMeta(v.stage);
    const metaAttr = `data-list-coll="${listMeta.collectionId ?? ''}" data-list-grp="${listMeta.groupId ?? ''}" data-list-bucket="${listMeta.bucket || ''}"`;
    return `
      <div class="video-row" draggable="true" data-video-id="${v.id}" data-vidx="${idx}" ${metaAttr}>
        <div class="row" style="min-width:0;flex:1;">
          <span class="drag-handle" title="Drag to reorder or move">⠿</span>
          <span class="stage-dot" style="background:${st.color}"></span>
          <span style="font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(v.title)}</span>
          <span class="pill">${escapeHtml(formatLabel(v.format))}</span>
          ${v.uploadFailed ? `<span class="pill pill-err">Upload failed</span>` : ''}
        </div>
        <div class="row small muted">
          <span class="pill" style="border-color:${st.color}55">${escapeHtml(st.label)}</span>
          <span title="Checklist progress">${v.checklistCompleted}/${v.checklistTotal}</span>
          <span style="min-width:92px;text-align:right;">${v.scheduledAt ? escapeHtml(formatDateTimeIN(v.scheduledAt, channel.timezone)) : 'No slot'}</span>
          <button type="button" class="btn btn-ghost btn-sm" data-move-video="-1" data-video-id="${v.id}" data-vidx="${idx}" ${metaAttr} ${idx === 0 ? 'disabled' : ''} title="Move up">↑</button>
          <button type="button" class="btn btn-ghost btn-sm" data-move-video="1" data-video-id="${v.id}" data-vidx="${idx}" ${metaAttr} ${idx === listLen - 1 ? 'disabled' : ''} title="Move down">↓</button>
        </div>
      </div>
    `;
  };

  const drawTree = () => {
    const collections = treeData?.collections || [];
    const oneOffs = treeData?.oneOffVideos || [];
    const shorts = treeData?.shorts || [];

    const collHtml = collections.map((c, idx) => {
      const typeLabel = c.type === 'COURSE' ? 'Course' : 'Show';
      const groupLabel = c.type === 'COURSE' ? 'Module' : 'Season';
      const isCollapsed = collapsedColls.has(c.id);
      const ugList = c.ungroupedVideos || [];
      return `
        <div class="coll-card ${isCollapsed ? 'collapsed' : ''}" data-coll-id="${c.id}" data-coll-idx="${idx}">
          <div class="coll-header" draggable="true" data-drag-coll="${c.id}">
            <div class="row-wrap" style="min-width:0;">
              <span class="drag-handle" title="Drag to reorder ${typeLabel.toLowerCase()}">⠿</span>
              <button type="button" class="collapse-btn" data-toggle-coll="${c.id}" title="${isCollapsed ? 'Expand' : 'Collapse'} ${typeLabel.toLowerCase()}">
                ${isCollapsed ? '▸' : '▾'}
              </button>
              <span class="pill pill-info">${typeLabel}</span>
              <strong>${escapeHtml(c.title)}</strong>
              <span class="pill" title="Total videos in this ${typeLabel.toLowerCase()}">${pluralVideos(c.totalVideos)}</span>
              <span class="pill pill-ok">${c.publishedVideos}/${c.totalVideos} published</span>
              ${c.language ? `<span class="pill">${escapeHtml(c.language)}</span>` : ''}
            </div>
            <div class="row">
              <button type="button" class="btn btn-secondary btn-sm" data-move-coll="-1" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="Move up">↑</button>
              <button type="button" class="btn btn-secondary btn-sm" data-move-coll="1" data-idx="${idx}" ${idx === collections.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
              <button type="button" class="btn btn-secondary btn-sm" data-add-group="${c.id}" data-group-label="${groupLabel}">+ ${groupLabel}</button>
              <button type="button" class="btn btn-sm" data-add-coll-video="${c.id}" data-coll-type="${c.type}">+ Video</button>
            </div>
          </div>
          <div class="coll-body">
            ${(c.groups || []).map((g, gIdx) => {
              const gCollapsed = collapsedGroups.has(g.id);
              const gv = g.videos || [];
              return `
                <div class="group-box ${gCollapsed ? 'collapsed' : ''}" data-drop-zone="video" data-zone-coll="${c.id}" data-zone-grp="${g.id}" data-group-card="${g.id}" data-coll-id="${c.id}" data-gidx="${gIdx}">
                  <div class="between mb-1" draggable="true" data-drag-group="${g.id}" data-coll-id="${c.id}">
                    <div class="row-wrap">
                      <span class="drag-handle" title="Drag to reorder ${groupLabel.toLowerCase()}">⠿</span>
                      <button type="button" class="collapse-btn" data-toggle-grp="${g.id}" title="${gCollapsed ? 'Expand' : 'Collapse'} ${groupLabel.toLowerCase()}">
                        ${gCollapsed ? '▸' : '▾'}
                      </button>
                      <strong>${escapeHtml(groupLabel)}: ${escapeHtml(g.title)}</strong>
                      <span class="pill">${pluralVideos(g.totalVideos)}</span>
                      <span class="pill pill-ok">${g.publishedVideos}/${g.totalVideos} published</span>
                    </div>
                    <div class="row">
                      <button type="button" class="btn btn-ghost btn-sm" data-move-grp="-1" data-coll-id="${c.id}" data-gidx="${gIdx}" ${gIdx === 0 ? 'disabled' : ''} title="Move up">↑</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-move-grp="1" data-coll-id="${c.id}" data-gidx="${gIdx}" ${gIdx === c.groups.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
                      <button type="button" class="btn btn-secondary btn-sm" data-add-grp-video="${g.id}" data-coll-id="${c.id}" data-coll-type="${c.type}">+ Add</button>
                    </div>
                  </div>
                  <div class="group-videos">
                    ${gv.length
                      ? gv.map((v, vIdx) => drawVideoPillRow(v, vIdx, gv.length, { collectionId: c.id, groupId: g.id })).join('')
                      : `<div class="drop-empty-hint">No videos in this ${groupLabel.toLowerCase()} yet — drag a video here or click + Add.</div>`}
                  </div>
                </div>
              `;
            }).join('')}
            <div class="group-box" data-drop-zone="video" data-zone-coll="${c.id}" data-zone-grp="">
              <div class="between mb-1">
                <span class="row">
                  <span class="small muted"><strong>Unassigned videos</strong></span>
                  <span class="pill">${pluralVideos(ugList.length)}</span>
                </span>
              </div>
              ${ugList.length
                ? ugList.map((v, vIdx) => drawVideoPillRow(v, vIdx, ugList.length, { collectionId: c.id, groupId: null })).join('')
                : `<div class="drop-empty-hint">Drop a video here to keep it in ${escapeHtml(c.title)} without a ${groupLabel.toLowerCase()}.</div>`}
            </div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="between row-wrap mb-2">
        <div class="row-wrap">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-new-course">+ New course</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-new-show">+ New show</button>
        </div>
        ${collections.length ? `
          <div class="row">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-expand-all">Expand all</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-collapse-all">Collapse all</button>
          </div>
        ` : ''}
      </div>
      ${collHtml || `<div class="empty-state mb-2">No courses or shows in ${escapeHtml(channel.name)} yet.</div>`}
      <div class="grid-2 mt-2">
        <div class="card" data-drop-zone="video" data-zone-coll="" data-zone-grp="" data-zone-bucket="ONE_OFF">
          <div class="between mb-1">
            <h3 class="card-title" style="margin:0;">One-off videos</h3>
            <span class="pill">${pluralVideos(oneOffs.length)}</span>
          </div>
          ${oneOffs.length
            ? oneOffs.map((v, vIdx) => drawVideoPillRow(v, vIdx, oneOffs.length, { collectionId: null, groupId: null, bucket: 'ONE_OFF' })).join('')
            : `<div class="drop-empty-hint">No one-off videos yet — drag a video here to detach it from a course/show.</div>`}
        </div>
        <div class="card" data-drop-zone="video" data-zone-coll="" data-zone-grp="" data-zone-bucket="SHORT">
          <div class="between mb-1">
            <h3 class="card-title" style="margin:0;">Shorts</h3>
            <span class="pill">${pluralVideos(shorts.length)}</span>
          </div>
          ${shorts.length
            ? shorts.map((v, vIdx) => drawVideoPillRow(v, vIdx, shorts.length, { collectionId: null, groupId: null, bucket: 'SHORT' })).join('')
            : `<div class="drop-empty-hint">No Shorts yet.</div>`}
        </div>
      </div>
    `;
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
                  <span class="pill">${v.checklistCompleted}/${v.checklistTotal}</span>
                  ${v.uploadFailed ? `<span class="pill pill-err">Upload failed</span>` : ''}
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
        <button class="btn btn-secondary btn-sm" id="tbl-apply">Filter</button>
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
            ${videos.length ? videos.map((v) => {
              const st = stageMeta(v.stage);
              return `
                <tr class="clickable" data-video-id="${v.id}">
                  <td>
                    <strong>${escapeHtml(v.title)}</strong>
                    ${v.collectionTitle ? `<div class="small muted">${escapeHtml(v.collectionTitle)}${v.groupTitle ? ` › ${escapeHtml(v.groupTitle)}` : ' › Unassigned'}</div>` : ''}
                    ${v.uploadFailed ? `<span class="pill pill-err">Upload failed</span>` : ''}
                  </td>
                  <td>${escapeHtml(formatLabel(v.format))}</td>
                  <td><span class="pill" style="border-color:${st.color}55"><span class="stage-dot" style="background:${st.color}"></span>${escapeHtml(st.label)}</span></td>
                  <td>${escapeHtml(v.effectiveLanguage || '')}</td>
                  <td><span class="pill ${v.checklistReady ? 'pill-ok' : 'pill-warn'}">${v.checklistCompleted}/${v.checklistTotal}</span></td>
                  <td class="small muted">${v.scheduledAt ? escapeHtml(formatDateTimeIN(v.scheduledAt, channel.timezone)) : '—'}</td>
                </tr>
              `;
            }).join('') : `<tr><td colspan="6" class="muted" style="text-align:center;padding:24px;">No videos match your filter.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const bindTreeInteractions = () => {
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

    // Video ↑ / ↓ buttons
    container.querySelectorAll('[data-move-video]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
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

    // Drag Courses / Shows to reorder
    container.querySelectorAll('[data-drag-coll]').forEach((header) => {
      header.addEventListener('dragstart', (e) => {
        if (e.target.closest('button')) { e.preventDefault(); return; }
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
          // Dropping a video onto a collapsed Course/Show places it in that course's unassigned list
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
        if (e.target.closest('button')) { e.preventDefault(); return; }
        e.stopPropagation();
        const id = Number(header.dataset.dragGroup);
        const collectionId = Number(header.dataset.collId);
        dragState = { kind: 'group', id, collectionId };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `group:${id}`);
        header.closest('.group-box')?.classList.add('is-dragging');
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

    // Drag Videos to reorder or move across modules/courses/standalone
    container.querySelectorAll('.video-row[draggable="true"]').forEach((row) => {
      row.addEventListener('dragstart', (e) => {
        if (e.target.closest('button')) { e.preventDefault(); return; }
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

    // Drop video into an empty module, unassigned box, or one-off/short card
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

  const render = () => {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2 class="page-title">Plan</h2>
          <p class="page-subtitle">${escapeHtml(channel.name)} · ${escapeHtml(channel.language)} · IST (${escapeHtml(channel.usualUploadTime)} usual slot)</p>
        </div>
        <div class="seg-tabs">
          <button class="seg-tab ${viewMode === 'tree' ? 'active' : ''}" data-view="tree">Tree</button>
          <button class="seg-tab ${viewMode === 'board' ? 'active' : ''}" data-view="board">Board</button>
          <button class="seg-tab ${viewMode === 'table' ? 'active' : ''}" data-view="table">Table</button>
        </div>
      </div>

      <form class="quick-add" id="quick-add-form">
        <input id="qa-title" type="text" placeholder="Save a new idea (title only + format)…" required>
        <select id="qa-format">
          ${FORMATS.map((f) => `<option value="${f.key}">${escapeHtml(f.label)}</option>`).join('')}
        </select>
        <button class="btn" type="submit">+ Save idea</button>
      </form>

      <div id="plan-body">
        ${viewMode === 'tree' ? drawTree() : (viewMode === 'board' ? drawBoard() : drawTable())}
      </div>
    `;

    // View mode switch
    container.querySelectorAll('.seg-tab').forEach((btn) => {
      btn.addEventListener('click', async () => {
        viewMode = btn.dataset.view;
        ctx.planViewMode = viewMode;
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

    // Open video
    container.querySelectorAll('[data-video-id]').forEach((el) => {
      if (el.tagName === 'BUTTON') return;
      el.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('.drag-handle')) return;
        onOpenVideo(Number(el.dataset.videoId));
      });
    });

    // Tree actions
    container.querySelector('#btn-new-course')?.addEventListener('click', async () => {
      const title = prompt('Course title:');
      if (!title?.trim()) return;
      try {
        await api.createCollection({ channelId: channel.id, type: 'COURSE', title: title.trim() });
        toast('Course added', 'ok');
        await loadData();
        render();
      } catch (err) { toast(err.message, 'err'); }
    });
    container.querySelector('#btn-new-show')?.addEventListener('click', async () => {
      const title = prompt('Show title:');
      if (!title?.trim()) return;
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
      btn.addEventListener('click', async () => {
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
      btn.addEventListener('click', async () => {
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
