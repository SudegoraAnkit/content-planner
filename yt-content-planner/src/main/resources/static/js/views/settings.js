import { api } from '../api.js';
import {
  LANGUAGES, formatNumberIN, formatCurrencyIN, formatDateTimeIN, escapeHtml,
} from '../format.js';

export async function renderPerformanceView(container, ctx) {
  const { channel, toast } = ctx;
  let checks = await api.listPerformance(channel.id);

  const render = () => {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2 class="page-title">Performance checks</h2>
          <p class="page-subtitle">Check any YouTube link. Views and money use lakh and crore grouping (e.g. 12,50,000 and ₹1,00,000).</p>
        </div>
      </div>

      <form class="card stack mb-2" id="perf-form">
        <h3 class="card-title" style="margin:0;">Log a performance check</h3>
        <div class="grid-3">
          <div class="field"><label>YouTube link</label><input name="youtubeUrl" placeholder="https://youtu.be/…" required></div>
          <div class="field">
            <label>Checkpoint</label>
            <select name="checkpoint">
              <option value="24H">24 hours</option>
              <option value="72H">72 hours</option>
              <option value="7D">7 days</option>
              <option value="MANUAL">Manual check</option>
            </select>
          </div>
          <div class="field"><label>Views</label><input name="views" type="number" min="0" required placeholder="125000"></div>
        </div>
        <div class="grid-4">
          <div class="field"><label>Likes</label><input name="likes" type="number" min="0"></div>
          <div class="field"><label>Comments</label><input name="comments" type="number" min="0"></div>
          <div class="field"><label>Watch hours</label><input name="watchHours" type="number" step="0.1" min="0"></div>
          <div class="field"><label>Revenue (₹)</label><input name="revenueInr" type="number" step="1" min="0"></div>
        </div>
        <div class="grid-3">
          <div class="field"><label>What worked</label><textarea name="whatWorked" rows="2"></textarea></div>
          <div class="field"><label>What dragged</label><textarea name="whatDragged" rows="2"></textarea></div>
          <div class="field"><label>One experiment for next video</label><textarea name="nextExperiment" rows="2"></textarea></div>
        </div>
        <div><button class="btn btn-sm" type="submit">Save check</button></div>
      </form>

      <div class="stack">
        ${checks.length ? checks.map((c) => `
          <div class="card">
            <div class="between mb-1">
              <div class="row-wrap">
                <span class="pill pill-info">${escapeHtml(c.checkpoint)}</span>
                <strong>${escapeHtml(c.youtubeUrl || 'Linked video')}</strong>
                ${c.notComparable ? `<span class="pill pill-warn">Not comparable</span>` : ''}
              </div>
              <div class="row">
                <span class="small muted">${escapeHtml(formatDateTimeIN(c.checkedAt, channel.timezone))}</span>
                <button class="btn btn-ghost btn-sm" data-del-check="${c.id}">Delete</button>
              </div>
            </div>
            ${c.notComparableReason ? `<div class="alert alert-warn" style="margin:8px 0;">${escapeHtml(c.notComparableReason)}</div>` : ''}
            <div class="grid-4 mt-1">
              <div class="group-box">
                <div class="small muted">Views</div>
                <strong style="font-size:17px;">${formatNumberIN(c.views)}</strong>
                ${c.viewsDelta !== null ? `<div class="small muted">${c.viewsDelta >= 0 ? '+' : ''}${formatNumberIN(c.viewsDelta)} since last</div>` : ''}
              </div>
              <div class="group-box"><div class="small muted">Likes</div><strong>${formatNumberIN(c.likes)}</strong></div>
              <div class="group-box"><div class="small muted">Watch hours</div><strong>${c.watchHours ?? '—'}</strong></div>
              <div class="group-box"><div class="small muted">Revenue</div><strong>${formatCurrencyIN(c.revenueInr)}</strong></div>
            </div>
            <div class="grid-3 mt-1 small">
              <div><strong class="muted">What worked:</strong> ${escapeHtml(c.whatWorked || '—')}</div>
              <div><strong class="muted">What dragged:</strong> ${escapeHtml(c.whatDragged || '—')}</div>
              <div><strong class="muted">Experiment:</strong> ${escapeHtml(c.nextExperiment || '—')}</div>
            </div>
          </div>
        `).join('') : `<div class="empty-state">No performance checks logged yet for ${escapeHtml(channel.name)}.</div>`}
      </div>
    `;

    container.querySelector('#perf-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api.createPerformance({
        channelId: channel.id,
        youtubeUrl: String(fd.get('youtubeUrl') || '').trim(),
        checkpoint: String(fd.get('checkpoint')),
        views: Number(fd.get('views') || 0),
        likes: fd.get('likes') ? Number(fd.get('likes')) : null,
        comments: fd.get('comments') ? Number(fd.get('comments')) : null,
        watchHours: fd.get('watchHours') ? Number(fd.get('watchHours')) : null,
        revenueInr: fd.get('revenueInr') ? Number(fd.get('revenueInr')) : null,
        whatWorked: String(fd.get('whatWorked') || ''),
        whatDragged: String(fd.get('whatDragged') || ''),
        nextExperiment: String(fd.get('nextExperiment') || ''),
      });
      toast('Performance check saved', 'ok');
      checks = await api.listPerformance(channel.id);
      render();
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
