import { api } from '../api.js';
import { stageMeta, formatDateIN, formatTimeIN, escapeHtml, istLocalToIso } from '../format.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

function pad2(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }

export async function renderCalendarView(container, ctx) {
  const { channel, onOpenVideo, toast } = ctx;
  let calMode = 'month'; // day | week | month | year
  let cursor = new Date(2027, 0, 1); // Start on Jan 2027 so 2027 festivals are immediately visible, user can click Today
  let calData = { slots: [], festivals: [], busyCounts: {}, festivalNote: '' };

  const getRange = () => {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const d = cursor.getDate();
    if (calMode === 'day') return { from: ymd(cursor), to: ymd(cursor) };
    if (calMode === 'week') {
      const start = new Date(y, m, d - cursor.getDay());
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      return { from: ymd(start), to: ymd(end) };
    }
    if (calMode === 'year') {
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    }
    // month (include surrounding week padding)
    const first = new Date(y, m, 1);
    const start = new Date(y, m, 1 - first.getDay());
    const last = new Date(y, m + 1, 0);
    const end = new Date(y, m + 1, 6 - last.getDay());
    return { from: ymd(start), to: ymd(end) };
  };

  const load = async () => {
    const { from, to } = getRange();
    calData = await api.getCalendar(channel.id, from, to);
  };

  const shift = (dir) => {
    if (calMode === 'day') cursor.setDate(cursor.getDate() + dir);
    else if (calMode === 'week') cursor.setDate(cursor.getDate() + dir * 7);
    else if (calMode === 'year') cursor.setFullYear(cursor.getFullYear() + dir);
    else cursor.setMonth(cursor.getMonth() + dir);
  };

  const groupByDate = () => {
    const slotsBy = {};
    const festsBy = {};
    for (const s of (calData.slots || [])) {
      (slotsBy[s.localDate] ||= []).push(s);
    }
    for (const f of (calData.festivals || [])) {
      (festsBy[f.date] ||= []).push(f);
    }
    return { slotsBy, festsBy };
  };

  const renderSlotChip = (s) => {
    const st = stageMeta(s.stage);
    return `
      <div class="cal-chip" draggable="true" data-video-id="${s.videoId}"
           style="background:${st.color}"
           title="${escapeHtml(s.title)} · ${escapeHtml(st.label)}${s.uploadFailed ? ' · Upload failed' : ''}">
        ${escapeHtml(formatTimeIN(s.scheduledAt, channel.timezone))} · ${escapeHtml(s.title)}
        ${s.uploadFailed ? ' ⚠' : ''}
      </div>
    `;
  };

  const renderFestChip = (f) => `
    <div class="cal-fest" title="${escapeHtml(f.note || f.sourceLabel || '')}">
      ${escapeHtml(f.name)}${f.dateMayChange ? ' <em>(date may change)</em>' : ''}
    </div>
  `;

  const drawBody = () => {
    const { slotsBy, festsBy } = groupByDate();
    const todayKey = ymd(new Date());

    if (calMode === 'day') {
      const key = ymd(cursor);
      const daySlots = slotsBy[key] || [];
      const dayFests = festsBy[key] || [];
      return `
        <div class="card">
          <div class="between mb-2">
            <h3 class="card-title" style="margin:0;">${escapeHtml(formatDateIN(key, channel.timezone))}</h3>
            <span class="pill">${daySlots.length} upload slot${daySlots.length === 1 ? '' : 's'}</span>
          </div>
          ${dayFests.length ? `<div class="row-wrap mb-2">${dayFests.map(renderFestChip).join('')}</div>` : ''}
          ${daySlots.length ? `<div class="stack">${daySlots.map((s) => {
            const st = stageMeta(s.stage);
            return `
              <div class="video-row" style="border-color:var(--border);" data-video-id="${s.videoId}">
                <div class="row">
                  <span class="stage-dot" style="background:${st.color}"></span>
                  <strong>${escapeHtml(s.title)}</strong>
                  <span class="pill">${escapeHtml(st.label)}</span>
                  ${s.uploadFailed ? `<span class="pill pill-err">Upload failed</span>` : ''}
                </div>
                <div class="muted small">${escapeHtml(formatTimeIN(s.scheduledAt, channel.timezone))} IST</div>
              </div>
            `;
          }).join('')}</div>` : `<div class="empty-state">No upload slots on this day. Schedule one from a video page.</div>`}
        </div>
      `;
    }

    if (calMode === 'week') {
      const start = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - cursor.getDay());
      const days = Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      return `
        <div class="cal-grid-month">
          ${days.map((d) => {
            const key = ymd(d);
            return `
              <div class="cal-cell ${key === todayKey ? 'today' : ''}" data-drop-date="${key}">
                <div class="cal-date-num">
                  <span style="cursor:pointer;" data-open-day="${key}">${DOW[d.getDay()]} ${d.getDate()}</span>
                </div>
                ${(festsBy[key] || []).map(renderFestChip).join('')}
                ${(slotsBy[key] || []).map(renderSlotChip).join('')}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    if (calMode === 'year') {
      const y = cursor.getFullYear();
      return `
        <div class="year-grid">
          ${MONTHS.map((mName, mIdx) => {
            const first = new Date(y, mIdx, 1);
            const daysInMonth = new Date(y, mIdx + 1, 0).getDate();
            const blanks = first.getDay();
            let cells = '';
            for (let b = 0; b < blanks; b++) cells += `<div></div>`;
            for (let day = 1; day <= daysInMonth; day++) {
              const key = `${y}-${pad2(mIdx + 1)}-${pad2(day)}`;
              const cnt = calData.busyCounts?.[key] || 0;
              const cls = cnt >= 3 ? 'b3' : cnt === 2 ? 'b2' : cnt === 1 ? 'b1' : '';
              const hasFest = Boolean(festsBy[key]?.length);
              cells += `<div class="mini-day ${cls} ${hasFest ? 'fest' : ''}" data-open-day="${key}" title="${key}: ${cnt} video(s)${hasFest ? ' · ' + festsBy[key].map((f) => f.name).join(', ') : ''}">${day}</div>`;
            }
            return `
              <div class="card" style="padding:12px;">
                <div class="between">
                  <strong style="font-size:13px;">${mName}</strong>
                  <span class="small muted">${y}</span>
                </div>
                <div class="mini-month-grid">${cells}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    // Month
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(cursor.getFullYear(), cursor.getMonth(), 1 - first.getDay());
    const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    const totalDays = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
    const days = Array.from({ length: totalDays }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    return `
      <div class="cal-grid-month">
        ${DOW.map((d) => `<div class="cal-dow">${d}</div>`).join('')}
        ${days.map((d) => {
          const key = ymd(d);
          const other = d.getMonth() !== cursor.getMonth();
          return `
            <div class="cal-cell ${other ? 'other-month' : ''} ${key === todayKey ? 'today' : ''}" data-drop-date="${key}">
              <div class="cal-date-num">
                <span style="cursor:pointer;" data-open-day="${key}">${d.getDate()}</span>
              </div>
              ${(festsBy[key] || []).map(renderFestChip).join('')}
              ${(slotsBy[key] || []).map(renderSlotChip).join('')}
            </div>
          `;
        }).join('')}
      </div>
    `;
  };

  const render = () => {
    const heading = calMode === 'year'
      ? String(cursor.getFullYear())
      : calMode === 'day'
        ? formatDateIN(ymd(cursor), channel.timezone)
        : `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2 class="page-title">Calendar · ${escapeHtml(heading)}</h2>
          <p class="page-subtitle">Upload slots in IST (${escapeHtml(channel.timezone)}). Drag a video to another day to reschedule it.</p>
        </div>
        <div class="row-wrap">
          <div class="row">
            <button class="btn btn-secondary btn-sm" id="cal-prev">←</button>
            <button class="btn btn-secondary btn-sm" id="cal-today">Today</button>
            <button class="btn btn-secondary btn-sm" id="cal-2027">2027</button>
            <button class="btn btn-secondary btn-sm" id="cal-next">→</button>
          </div>
          <div class="seg-tabs">
            ${['day', 'week', 'month', 'year'].map((m) => `
              <button class="seg-tab ${calMode === m ? 'active' : ''}" data-mode="${m}">${m[0].toUpperCase() + m.slice(1)}</button>
            `).join('')}
          </div>
        </div>
      </div>

      ${calData.festivalNote ? `<div class="alert alert-warn">${escapeHtml(calData.festivalNote)}</div>` : ''}

      ${drawBody()}
    `;

    container.querySelector('#cal-prev').addEventListener('click', async () => { shift(-1); await load(); render(); });
    container.querySelector('#cal-next').addEventListener('click', async () => { shift(1); await load(); render(); });
    container.querySelector('#cal-today').addEventListener('click', async () => { cursor = new Date(); await load(); render(); });
    container.querySelector('#cal-2027').addEventListener('click', async () => { cursor = new Date(2027, 0, 1); await load(); render(); });

    container.querySelectorAll('.seg-tab').forEach((btn) => {
      btn.addEventListener('click', async () => {
        calMode = btn.dataset.mode;
        await load();
        render();
      });
    });

    container.querySelectorAll('[data-open-day]').forEach((el) => {
      el.addEventListener('click', async () => {
        const [y, m, d] = el.dataset.openDay.split('-').map(Number);
        cursor = new Date(y, m - 1, d);
        calMode = 'day';
        await load();
        render();
      });
    });

    container.querySelectorAll('[data-video-id]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onOpenVideo(Number(el.dataset.videoId));
      });
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', el.dataset.videoId);
      });
    });

    container.querySelectorAll('[data-drop-date]').forEach((cell) => {
      cell.addEventListener('dragover', (e) => { e.preventDefault(); cell.classList.add('drag-over'); });
      cell.addEventListener('dragleave', () => cell.classList.remove('drag-over'));
      cell.addEventListener('drop', async (e) => {
        e.preventDefault();
        cell.classList.remove('drag-over');
        const videoId = Number(e.dataTransfer.getData('text/plain'));
        if (!videoId) return;
        const time = channel.usualUploadTime || '18:00';
        const iso = istLocalToIso(`${cell.dataset.dropDate}T${time}`);
        try {
          await api.updateSlot(videoId, iso);
          toast(`Moved upload slot to ${formatDateIN(cell.dataset.dropDate)}`, 'ok');
          await load();
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
  };

  await load();
  render();
}
