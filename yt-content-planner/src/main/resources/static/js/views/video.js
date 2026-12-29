import { api } from '../api.js';
import {
  STAGES, FORMATS, LANGUAGES, stageMeta, formatDateTimeIN, toIstDatetimeLocal, istLocalToIso, escapeHtml,
} from '../format.js';

const AI_JOBS = [
  { key: 'HOOKS', label: 'Hooks' },
  { key: 'TITLES', label: 'Titles' },
  { key: 'OUTLINE', label: 'Outline' },
  { key: 'CHAPTERS', label: 'Chapters' },
  { key: 'DESCRIPTION', label: 'Description' },
  { key: 'TAGS', label: 'Tags' },
  { key: 'REVIEW', label: 'Review' },
];

export async function renderVideoView(container, ctx) {
  const { videoId, channels, onBack, onRefreshChannels, toast } = ctx;
  let [video, suggestions] = await Promise.all([
    api.getVideo(videoId),
    api.listAiSuggestions(videoId),
  ]);
  let tree = await api.getTree(video.channelId);
  let modalKit = null;

  const reload = async () => {
    [video, suggestions, tree] = await Promise.all([
      api.getVideo(videoId),
      api.listAiSuggestions(videoId),
      api.getTree(video.channelId),
    ]);
    render();
  };

  const renderChecklist = () => {
    const cl = video.checklist;
    const asci = cl.asci;
    return `
      <div class="card stack">
        <div class="between">
          <h3 class="card-title" style="margin:0;">Upload checklist</h3>
          <span class="pill ${cl.ready ? 'pill-ok' : 'pill-warn'}">${cl.completed}/${cl.total} ${cl.ready ? 'Ready' : 'Incomplete'}</span>
        </div>
        ${cl.items.map((item) => `
          <div class="checklist-item ${item.passed ? 'pass' : 'fail'}">
            <span>${item.passed ? '✅' : '⚠️'}</span>
            <div style="min-width:0;">
              <div style="font-weight:600;font-size:12.5px;">${escapeHtml(item.label)}${item.required ? '' : ' <span class="muted">(reminder)</span>'}</div>
              <div class="small muted">${escapeHtml(item.detail)}</div>
            </div>
          </div>
        `).join('')}
        ${asci.paidPromotion ? `
          <div class="alert alert-warn" style="margin:0;">
            <strong>ASCI label time:</strong> ${escapeHtml(asci.labelRuleSummary)}
          </div>
        ` : ''}
        <button class="btn btn-indigo btn-block" id="btn-open-kit">Open Upload kit</button>
      </div>
    `;
  };

  const renderAiCard = () => `
    <div class="card stack mt-2">
      <div class="between">
        <h3 class="card-title" style="margin:0;">AI help (${escapeHtml(video.effectiveLanguage)})</h3>
      </div>
      <div class="row-wrap">
        ${AI_JOBS.map((j) => `<button class="btn btn-secondary btn-sm" data-ai-job="${j.key}">${j.label}</button>`).join('')}
      </div>
      ${suggestions.length ? suggestions.map((s) => `
        <div class="group-box" data-sugg-id="${s.id}">
          <div class="between mb-1">
            <span class="row">
              <span class="pill pill-info">${escapeHtml(s.jobType)}</span>
              <span class="pill">${escapeHtml(s.language)}</span>
              <span class="pill ${s.status === 'ACCEPTED' || s.status === 'EDITED' ? 'pill-ok' : (s.status === 'REJECTED' ? 'pill-err' : '')}">${escapeHtml(s.status)}</span>
              ${s.pinnedToVideo ? `<span class="pill pill-warn">Pinned</span>` : ''}
            </span>
          </div>
          <textarea class="sugg-text" rows="5">${escapeHtml(s.suggestedText)}</textarea>
          <div class="row-wrap mt-1">
            ${s.jobType === 'TITLES' ? `<button type="button" class="btn btn-indigo btn-sm" data-apply-best-title="${s.id}">Use best title</button>` : ''}
            <button type="button" class="btn btn-sm" data-sugg-act="ACCEPTED">Accept</button>
            <button type="button" class="btn btn-secondary btn-sm" data-sugg-act="EDITED">Save edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-sugg-act="REJECTED">Reject</button>
            <button type="button" class="btn btn-ghost btn-sm" data-sugg-pin="1">Pin to video</button>
            <button type="button" class="btn btn-ghost btn-sm" data-sugg-rule="1">Save as channel rule</button>
          </div>
        </div>
      `).join('') : `<div class="muted small">Click any button above for suggestions in ${escapeHtml(video.effectiveLanguage)}.</div>`}
    </div>
  `;

  const renderKitModal = () => {
    if (!modalKit) return '';
    return `
      <div class="modal-backdrop" id="kit-backdrop">
        <div class="modal-card stack">
          <div class="between">
            <h3 style="margin:0;">Upload kit — YouTube Studio</h3>
            <button class="btn btn-ghost btn-sm" id="kit-close">✕ Close</button>
          </div>
          <p class="small muted" style="margin:0;">Always available as the manual route. Paste each field straight into YouTube Studio.</p>
          <div class="field">
            <div class="between mb-1"><label style="margin:0;">Title</label><button class="btn btn-secondary btn-sm" data-copy="kit-title">Copy</button></div>
            <pre class="code-block" id="kit-title">${escapeHtml(modalKit.title)}</pre>
          </div>
          <div class="field">
            <div class="between mb-1"><label style="margin:0;">Description (with chapters + channel footer)</label><button class="btn btn-secondary btn-sm" data-copy="kit-desc">Copy</button></div>
            <pre class="code-block" id="kit-desc">${escapeHtml(modalKit.descriptionWithChapters || '')}</pre>
          </div>
          <div class="field">
            <div class="between mb-1"><label style="margin:0;">Tags</label><button class="btn btn-secondary btn-sm" data-copy="kit-tags">Copy</button></div>
            <pre class="code-block" id="kit-tags">${escapeHtml((modalKit.tags || []).join(', '))}</pre>
          </div>
          <div class="grid-3">
            <div class="group-box"><div class="small muted">Privacy</div><strong>${escapeHtml(modalKit.privacy)}</strong></div>
            <div class="group-box"><div class="small muted">Paid promotion</div><strong>${modalKit.paidPromotion === null ? 'Not answered!' : (modalKit.paidPromotion ? 'Yes' : 'No')}</strong></div>
            <div class="group-box"><div class="small muted">Synthetic / AI content</div><strong>${modalKit.syntheticContent === null ? 'Not answered!' : (modalKit.syntheticContent ? 'Yes' : 'No')}</strong></div>
          </div>
          <div class="alert alert-warn" style="margin:0;">
            ${(modalKit.notesForStudio || []).map((n) => `<div>• ${escapeHtml(n)}</div>`).join('')}
          </div>
        </div>
      </div>
    `;
  };

  const render = () => {
    const st = stageMeta(video.stage);
    const otherChannels = (channels || []).filter((c) => c.id !== video.channelId && !c.archived);
    const collections = tree?.collections || [];
    const selectedColl = collections.find((c) => c.id === video.collectionId) || null;
    const selectedGroups = selectedColl?.groups || [];
    const groupLabel = selectedColl?.type === 'SHOW' ? 'Season' : 'Module';

    container.innerHTML = `
      <div class="page-header">
        <div>
          <button class="btn btn-ghost btn-sm mb-1" id="btn-back">← Back</button>
          <h2 class="page-title">${escapeHtml(video.title)}</h2>
          <p class="page-subtitle">
            <span class="stage-dot" style="background:${st.color};margin-right:4px;"></span>${escapeHtml(st.label)}
            · ${video.scheduledAt ? escapeHtml(formatDateTimeIN(video.scheduledAt)) : 'No upload slot yet'}
            ${video.uploadFailed ? ` · <span class="pill pill-err">Upload failed: ${escapeHtml(video.lastUploadError || 'check logs')}</span>` : ''}
          </p>
        </div>
        <div class="row-wrap">
          <button class="btn btn-secondary btn-sm" id="btn-kit-top">Upload kit</button>
          <button class="btn btn-danger btn-sm" id="btn-delete-video">Delete</button>
        </div>
      </div>

      <div class="video-layout">
        <div class="stack">
          <form class="card stack" id="video-meta-form">
            <div class="between">
              <h3 class="card-title" style="margin:0;">Video details</h3>
              <button class="btn btn-sm" type="submit">Save details</button>
            </div>
            <div class="field">
              <div class="between mb-1">
                <label style="margin:0;">Title</label>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-refine-title" title="Act as a YouTube content strategist using channel details, rules, and top-performing videos">✨ Refine title</button>
              </div>
              <input id="video-title-input" name="title" value="${escapeHtml(video.title)}" required>
            </div>
            <div class="grid-3">
              <div class="field">
                <label>Format</label>
                <select name="format">
                  ${FORMATS.map((f) => `<option value="${f.key}" ${video.format === f.key ? 'selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>Stage</label>
                <select name="stage">
                  ${STAGES.map((s) => `<option value="${s.key}" ${video.stage === s.key ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>Language <span class="muted">(${escapeHtml(video.languageSource)})</span></label>
                <select name="language">
                  <option value="">Inherit (${escapeHtml(video.effectiveLanguage)})</option>
                  ${LANGUAGES.map((l) => `<option value="${l}" ${video.language === l ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="grid-2">
              <div class="field">
                <label>Course / Show</label>
                <select name="collectionId" id="video-collection-select">
                  <option value="">None (standalone video)</option>
                  ${collections.map((c) => `<option value="${c.id}" ${video.collectionId === c.id ? 'selected' : ''}>${c.type === 'COURSE' ? 'Course' : 'Show'}: ${escapeHtml(c.title)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label id="video-group-label">${groupLabel}</label>
                <select name="groupId" id="video-group-select" ${selectedColl ? '' : 'disabled'}>
                  <option value="">Unassigned</option>
                  ${selectedGroups.map((g) => `<option value="${g.id}" ${video.groupId === g.id ? 'selected' : ''}>${escapeHtml(g.title)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="grid-3">
              <div class="field">
                <label>Upload slot (IST)</label>
                <input name="scheduledAt" type="datetime-local" value="${escapeHtml(toIstDatetimeLocal(video.scheduledAt))}">
              </div>
              <div class="field">
                <label>Duration (seconds)</label>
                <input name="durationSec" type="number" min="0" value="${video.durationSec ?? ''}" placeholder="e.g. 540">
              </div>
              <div class="field">
                <label>Aspect ratio</label>
                <select name="aspectRatio">
                  ${['16:9', '9:16', '1:1'].map((r) => `<option value="${r}" ${video.aspectRatio === r ? 'selected' : ''}>${r}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="field">
              <label>Title options (one per line)</label>
              <textarea name="titleOptions" rows="2">${escapeHtml((video.titleOptions || []).join('\n'))}</textarea>
            </div>
            <div class="field">
              <label>Description</label>
              <textarea name="description" rows="4" placeholder="Write the main video description (chapters & standard channel footer are added in the Upload kit).">${escapeHtml(video.description || '')}</textarea>
            </div>
            <div class="grid-2">
              <div class="field">
                <label>Tags (comma-separated)</label>
                <input name="tags" value="${escapeHtml((video.tags || []).join(', '))}">
              </div>
              <div class="field">
                <label>Category <span class="muted">(${escapeHtml(video.categorySource)})</span></label>
                <input name="category" value="${escapeHtml(video.category || '')}" placeholder="Inherit (${escapeHtml(video.effectiveCategory)})">
              </div>
            </div>
            <div class="field">
              <label>Links (one per line)</label>
              <textarea name="links" rows="2">${escapeHtml((video.links || []).join('\n'))}</textarea>
            </div>
            <div class="field">
              <label>Notes</label>
              <textarea name="notes" rows="2">${escapeHtml(video.notes || '')}</textarea>
            </div>

            <div class="group-box">
              <div class="small muted mb-1"><strong>Compliance & Upload settings</strong> (required before upload)</div>
              <div class="grid-3">
                <div class="field">
                  <label>Privacy (Nov 2026 rule)</label>
                  <select name="privacy">
                    <option value="PRIVATE" ${video.privacy === 'PRIVATE' ? 'selected' : ''}>Private (default)</option>
                    <option value="UNLISTED" ${video.privacy === 'UNLISTED' ? 'selected' : ''}>Unlisted</option>
                    <option value="PUBLIC" ${video.privacy === 'PUBLIC' ? 'selected' : ''}>Public</option>
                  </select>
                </div>
                <div class="field">
                  <label>Paid promotion label (Nov 2026)</label>
                  <select name="paidPromotion">
                    <option value="" ${video.paidPromotion === null ? 'selected' : ''}>— Ask every time —</option>
                    <option value="false" ${video.paidPromotion === false ? 'selected' : ''}>No</option>
                    <option value="true" ${video.paidPromotion === true ? 'selected' : ''}>Yes (paid promotion)</option>
                  </select>
                </div>
                <div class="field">
                  <label>Synthetic / AI content (IT Rules 2026)</label>
                  <select name="syntheticContent">
                    <option value="" ${video.syntheticContent === null ? 'selected' : ''}>— Ask every time —</option>
                    <option value="false" ${video.syntheticContent === false ? 'selected' : ''}>No (routine editing excluded)</option>
                    <option value="true" ${video.syntheticContent === true ? 'selected' : ''}>Yes (synthetic content)</option>
                  </select>
                </div>
              </div>
              <div class="grid-2 mt-1">
                <div class="field">
                  <label>Brand section length (seconds, for 2+ min videos)</label>
                  <input name="brandSectionSec" type="number" min="0" value="${video.brandSectionSec ?? ''}" placeholder="e.g. 60">
                </div>
                <div class="field">
                  <label>Advice topic (ASCI reminder)</label>
                  <select name="adviceType">
                    <option value="NONE" ${video.adviceType === 'NONE' ? 'selected' : ''}>General content</option>
                    <option value="FINANCE_SEBI" ${video.adviceType === 'FINANCE_SEBI' ? 'selected' : ''}>Investment advice (SEBI reg no.)</option>
                    <option value="HEALTH_QUALIFICATIONS" ${video.adviceType === 'HEALTH_QUALIFICATIONS' ? 'selected' : ''}>Health advice (qualifications)</option>
                  </select>
                </div>
              </div>
            </div>
          </form>

          <!-- Script Editor -->
          <div class="card stack">
            <div class="between">
              <h3 class="card-title" style="margin:0;">Script & chapters</h3>
              <div class="seg-tabs">
                <button type="button" class="seg-tab ${video.scriptMode === 'NOTES' ? 'active' : ''}" data-script-mode="NOTES">Free notes</button>
                <button type="button" class="seg-tab ${video.scriptMode === 'BLOCKS' ? 'active' : ''}" data-script-mode="BLOCKS">Script blocks</button>
              </div>
            </div>

            ${video.scriptMode === 'NOTES' ? `
              <textarea id="free-script-notes" rows="7" placeholder="Write your script in any Indian language or Hinglish…">${escapeHtml(video.freeScriptNotes || '')}</textarea>
              <div class="row">
                <button class="btn btn-sm" id="btn-save-free-script">Save script notes</button>
                <button class="btn btn-secondary btn-sm" id="btn-save-version">Save version snapshot</button>
              </div>
            ` : `
              <div id="blocks-container" class="stack">
                ${(video.scriptBlocks || []).map((b, i) => `
                  <div class="script-block" data-block-row="${i}">
                    <div class="grid-4">
                      <div class="field" style="margin:0;"><label>Start (sec)</label><input class="b-start" type="number" min="0" value="${b.startSec}"></div>
                      <div class="field" style="margin:0;"><label>End (sec)</label><input class="b-end" type="number" min="0" value="${b.endSec}"></div>
                      <div class="field" style="margin:0;grid-column:span 2;"><label>Beat (chapter name)</label><input class="b-beat" value="${escapeHtml(b.beat || '')}" placeholder="Hook / Intro"></div>
                    </div>
                    <div class="grid-2">
                      <div class="field" style="margin:0;"><label>Visual or B-roll</label><input class="b-visual" value="${escapeHtml(b.visual || '')}" placeholder="Close-up + screen recording"></div>
                      <div class="field" style="margin:0;"><label>Words</label><input class="b-words" value="${escapeHtml(b.words || '')}" placeholder="What you say on camera"></div>
                    </div>
                    <div style="text-align:right;"><button type="button" class="btn btn-ghost btn-sm" data-remove-block="${i}">Remove block</button></div>
                  </div>
                `).join('')}
              </div>
              <div class="row-wrap">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-add-block">+ Add script block</button>
                <button type="button" class="btn btn-sm" id="btn-save-blocks">Save blocks</button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-save-blocks-ver">Save & keep version</button>
              </div>
              <div class="group-box">
                <div class="between mb-1">
                  <strong class="small">Auto-generated chapters</strong>
                  <span class="pill ${video.checklist.chaptersValid ? 'pill-ok' : 'pill-warn'}">${escapeHtml(video.checklist.chaptersMessage)}</span>
                </div>
                <pre class="code-block">${escapeHtml(video.generatedChapters || 'Add script blocks to generate YouTube chapters.')}</pre>
              </div>
            `}

            ${(video.scriptVersions || []).length ? `
              <div class="group-box">
                <strong class="small">Old script versions</strong>
                <div class="stack mt-1">
                  ${video.scriptVersions.map((ver) => `
                    <div class="between small">
                      <span>v${ver.versionNumber} · ${escapeHtml(ver.label)} · ${escapeHtml(formatDateTimeIN(ver.createdAt))}</span>
                      <button type="button" class="btn btn-ghost btn-sm" data-restore-ver="${ver.id}">Restore</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>

          ${!video.scheduledAt && otherChannels.length ? `
            <div class="card">
              <h3 class="card-title">Move or copy idea to another channel</h3>
              <div class="row-wrap">
                <select id="transfer-target" style="max-width:260px;">
                  ${otherChannels.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
                </select>
                <button class="btn btn-secondary btn-sm" id="btn-move-idea">Move</button>
                <button class="btn btn-secondary btn-sm" id="btn-copy-idea">Copy</button>
              </div>
            </div>
          ` : ''}
        </div>

        <div>
          ${renderChecklist()}
          ${renderAiCard()}
        </div>
      </div>

      ${renderKitModal()}
    `;

    container.querySelector('#btn-back').addEventListener('click', onBack);

    const openKit = async () => {
      modalKit = await api.getUploadKit(videoId);
      render();
    };
    container.querySelector('#btn-open-kit').addEventListener('click', openKit);
    container.querySelector('#btn-kit-top').addEventListener('click', openKit);
    container.querySelector('#kit-close')?.addEventListener('click', () => { modalKit = null; render(); });
    container.querySelector('#kit-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'kit-backdrop') { modalKit = null; render(); }
    });
    container.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const text = container.querySelector(`#${btn.dataset.copy}`).textContent;
        await navigator.clipboard.writeText(text);
        toast('Copied to clipboard', 'ok');
      });
    });

    // Delete video
    container.querySelector('#btn-delete-video').addEventListener('click', async () => {
      if (!confirm(`Delete "${video.title}"?`)) return;
      await api.deleteVideo(videoId);
      toast('Video deleted', 'ok');
      onBack();
    });

    // Dynamically populate Module / Season dropdown when Course / Show changes
    const collSel = container.querySelector('#video-collection-select');
    const grpSel = container.querySelector('#video-group-select');
    const grpLabelEl = container.querySelector('#video-group-label');
    collSel?.addEventListener('change', () => {
      const nextCollId = collSel.value ? Number(collSel.value) : null;
      const nextColl = collections.find((c) => c.id === nextCollId) || null;
      grpLabelEl.textContent = nextColl?.type === 'SHOW' ? 'Season' : 'Module';
      if (!nextColl) {
        grpSel.innerHTML = '<option value="">Unassigned</option>';
        grpSel.disabled = true;
        return;
      }
      grpSel.disabled = false;
      grpSel.innerHTML = '<option value="">Unassigned</option>' + (nextColl.groups || [])
        .map((g) => `<option value="${g.id}">${escapeHtml(g.title)}</option>`)
        .join('');
    });

    // Save metadata
    container.querySelector('#video-meta-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const slotRaw = String(fd.get('scheduledAt') || '').trim();
      const paidRaw = String(fd.get('paidPromotion') || '');
      const synthRaw = String(fd.get('syntheticContent') || '');
      const durRaw = String(fd.get('durationSec') || '').trim();
      const brandRaw = String(fd.get('brandSectionSec') || '').trim();
      const collRaw = String(fd.get('collectionId') || '').trim();
      const grpRaw = String(fd.get('groupId') || '').trim();
      const payload = {
        title: String(fd.get('title') || '').trim(),
        format: String(fd.get('format')),
        stage: String(fd.get('stage')),
        collectionId: collRaw ? Number(collRaw) : null,
        clearCollection: !collRaw,
        groupId: collRaw && grpRaw ? Number(grpRaw) : null,
        clearGroup: !collRaw || !grpRaw,
        language: String(fd.get('language') || ''),
        category: String(fd.get('category') || ''),
        scheduledAt: slotRaw ? istLocalToIso(slotRaw) : null,
        clearSlot: !slotRaw,
        durationSec: durRaw ? Number(durRaw) : null,
        aspectRatio: String(fd.get('aspectRatio')),
        titleOptions: String(fd.get('titleOptions') || '').split('\n').map((s) => s.trim()).filter(Boolean),
        description: String(fd.get('description') || ''),
        tags: String(fd.get('tags') || '').split(',').map((s) => s.trim()).filter(Boolean),
        links: String(fd.get('links') || '').split('\n').map((s) => s.trim()).filter(Boolean),
        notes: String(fd.get('notes') || ''),
        privacy: String(fd.get('privacy')),
        paidPromotion: paidRaw === '' ? null : paidRaw === 'true',
        clearPaidPromotion: paidRaw === '',
        syntheticContent: synthRaw === '' ? null : synthRaw === 'true',
        clearSyntheticContent: synthRaw === '',
        brandSectionSec: brandRaw ? Number(brandRaw) : null,
        adviceType: String(fd.get('adviceType')),
      };
      try {
        video = await api.updateVideo(videoId, payload);
        toast('Video saved', 'ok');
        render();
      } catch (err) { toast(err.message, 'err'); }
    });

    // Switch script mode
    container.querySelectorAll('[data-script-mode]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        video = await api.updateVideo(videoId, { scriptMode: btn.dataset.scriptMode });
        render();
      });
    });

    // Free notes
    container.querySelector('#btn-save-free-script')?.addEventListener('click', async () => {
      const notes = container.querySelector('#free-script-notes').value;
      video = await api.updateVideo(videoId, { freeScriptNotes: notes, scriptMode: 'NOTES' });
      toast('Script notes saved', 'ok');
      render();
    });
    container.querySelector('#btn-save-version')?.addEventListener('click', async () => {
      const label = prompt('Version label (optional):') || '';
      video = await api.saveScriptVersion(videoId, label);
      toast('Script version saved', 'ok');
      render();
    });

    // Script blocks helpers
    const readBlocks = () => Array.from(container.querySelectorAll('[data-block-row]')).map((el, idx) => ({
      startSec: Number(el.querySelector('.b-start').value) || 0,
      endSec: Number(el.querySelector('.b-end').value) || 0,
      beat: el.querySelector('.b-beat').value.trim(),
      visual: el.querySelector('.b-visual').value.trim(),
      words: el.querySelector('.b-words').value.trim(),
      sortOrder: idx,
    }));

    container.querySelector('#btn-add-block')?.addEventListener('click', () => {
      const current = readBlocks();
      const lastEnd = current.length ? current[current.length - 1].endSec : 0;
      video.scriptBlocks = [...current, { startSec: lastEnd, endSec: lastEnd + 30, beat: '', visual: '', words: '', sortOrder: current.length }];
      render();
    });
    container.querySelectorAll('[data-remove-block]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const current = readBlocks();
        current.splice(Number(btn.dataset.removeBlock), 1);
        video.scriptBlocks = current;
        render();
      });
    });
    container.querySelector('#btn-save-blocks')?.addEventListener('click', async () => {
      video = await api.saveScriptBlocks(videoId, readBlocks(), false, null);
      toast('Script blocks saved & chapters updated', 'ok');
      render();
    });
    container.querySelector('#btn-save-blocks-ver')?.addEventListener('click', async () => {
      const label = prompt('Version label (optional):') || '';
      video = await api.saveScriptBlocks(videoId, readBlocks(), true, label);
      toast('Saved blocks and kept old version', 'ok');
      render();
    });
    container.querySelectorAll('[data-restore-ver]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        video = await api.restoreScriptVersion(videoId, Number(btn.dataset.restoreVer));
        toast('Script version restored', 'ok');
        render();
      });
    });

    // Move / Copy idea
    container.querySelector('#btn-move-idea')?.addEventListener('click', async () => {
      const targetId = Number(container.querySelector('#transfer-target').value);
      await api.transferVideo(videoId, targetId, false);
      toast('Idea moved to selected channel', 'ok');
      await onRefreshChannels();
      onBack();
    });
    container.querySelector('#btn-copy-idea')?.addEventListener('click', async () => {
      const targetId = Number(container.querySelector('#transfer-target').value);
      await api.transferVideo(videoId, targetId, true);
      toast('Idea copied to selected channel', 'ok');
      await onRefreshChannels();
    });

    // One-click Content Strategist title refinement (uses live title input + channel context)
    container.querySelector('#btn-refine-title')?.addEventListener('click', async () => {
      const btn = container.querySelector('#btn-refine-title');
      const liveTitle = container.querySelector('#video-title-input')?.value.trim() || video.title;
      btn.disabled = true;
      btn.textContent = 'Refining…';
      try {
        const res = await api.generateAi(videoId, 'TITLES', liveTitle);
        toast(res.liveAi ? 'Strategist title options ready!' : res.message, 'ok');
        await reload();
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = '✨ Refine title';
      }
    });

    // Apply BEST title straight from a TITLES suggestion card
    container.querySelectorAll('[data-apply-best-title]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const card = btn.closest('[data-sugg-id]');
        const text = card?.querySelector('.sugg-text')?.value || '';
        const bestMatch = text.match(/^BEST:\s*(.+)$/m);
        const firstLine = bestMatch
          ? bestMatch[1].trim()
          : (text.split('\n').map((l) => l.replace(/^\d+\.\s*(?:\[[^\]]+\]\s*)?/, '').trim()).find(Boolean) || '');
        if (!firstLine) { toast('Could not find a title line to apply.', 'err'); return; }
        try {
          video = await api.updateVideo(videoId, { title: firstLine });
          await api.decideAi(Number(btn.dataset.applyBestTitle), { status: 'ACCEPTED', editedText: text });
          toast('Title updated!', 'ok');
          await reload();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // AI Help
    container.querySelectorAll('[data-ai-job]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const job = btn.dataset.aiJob;
          const inputText = job === 'TITLES'
            ? (container.querySelector('#video-title-input')?.value.trim() || video.title)
            : (video.freeScriptNotes || video.description || '');
          const res = await api.generateAi(videoId, job, inputText);
          toast(res.message || 'Suggestion ready', 'ok');
          await reload();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
    container.querySelectorAll('[data-sugg-id]').forEach((card) => {
      const id = Number(card.dataset.suggId);
      const getText = () => card.querySelector('.sugg-text').value;
      card.querySelectorAll('[data-sugg-act]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api.decideAi(id, { status: btn.dataset.suggAct, editedText: getText() });
          toast('Updated suggestion', 'ok');
          await reload();
        });
      });
      card.querySelector('[data-sugg-pin]')?.addEventListener('click', async () => {
        await api.decideAi(id, { status: 'ACCEPTED', editedText: getText(), pinToVideo: true });
        toast('Pinned to video', 'ok');
        await reload();
      });
      card.querySelector('[data-sugg-rule]')?.addEventListener('click', async () => {
        await api.decideAi(id, { status: 'ACCEPTED', editedText: getText(), saveAsChannelRule: true });
        toast('Saved as channel rule', 'ok');
        await onRefreshChannels();
        await reload();
      });
    });
  };

  render();
}
