import { apiGet, apiSend, esc, fmtPct, toast } from '../api.js';
import { renderBarChart, renderLineChart } from '../charts.js';

let activeTab = 'students';

export async function renderAttendanceView(container, ctx) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Attendance Management</h1>
        <p class="page-subtitle">Daily student and teacher attendance marking with trend analytics and low-attendance alerts</p>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${activeTab === 'students' ? 'active' : ''}" data-at-tab="students">Daily Student Attendance</button>
      <button class="tab-btn ${activeTab === 'teachers' ? 'active' : ''}" data-at-tab="teachers">Daily Teacher Attendance</button>
      <button class="tab-btn ${activeTab === 'analytics' ? 'active' : ''}" data-at-tab="analytics">Attendance Analytics</button>
    </div>

    <div id="atBody"></div>
  `;

  container.querySelectorAll('[data-at-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTab = b.dataset.atTab;
      renderAttendanceView(container, ctx);
    });
  });

  const body = container.querySelector('#atBody');
  if (activeTab === 'students') await renderStudentAttTab(body, ctx);
  else if (activeTab === 'teachers') await renderTeacherAttTab(body, ctx);
  else await renderAttAnalyticsTab(body, ctx);
}

async function renderStudentAttTab(body, ctx) {
  const filters = ctx.getGlobalFilters();
  const classes = await apiGet('/api/classes', filters);
  const defaultDate = ctx.state.meta.latest_attendance_date || '2026-12-30';

  if (!classes.length) {
    body.innerHTML = '<div class="card card-pad"><div class="empty-state">No classes found for this session/school.</div></div>';
    return;
  }

  body.innerHTML = `
    <div class="filter-bar">
      <div class="field">
        <label>Date</label>
        <input type="date" id="atDate" value="${defaultDate}" />
      </div>
      <div class="field grow">
        <label>Class / Division</label>
        <select id="atClass">
          ${classes.map((c) => `<option value="${c.id}">Std ${c.standard}-${c.division} · ${esc(c.school_name)} (${c.student_count} students)</option>`).join('')}
        </select>
      </div>
      <button class="btn btn-secondary" id="atAllPresentBtn" style="height:35px;">Mark All Present</button>
      <span id="atUnsavedPill" class="unsaved-pill hidden">Unsaved</span>
      <button class="btn btn-primary" id="atSaveBtn" style="height:35px;">Save Attendance</button>
    </div>
    <div class="card"><div id="atSheet"><div class="loading-state"><div class="spinner"></div></div></div></div>
  `;

  let currentRows = [];
  const unsavedPill = body.querySelector('#atUnsavedPill');

  function updateSummaryText() {
    const el = body.querySelector('#atLiveCounts');
    if (!el) return;
    el.textContent = `${currentRows.filter((r) => r.status === 'Present').length} Present · ${currentRows.filter((r) => r.status === 'Absent').length} Absent · ${currentRows.filter((r) => r.status === 'Late').length} Late · ${currentRows.filter((r) => r.status === 'Excused').length} Excused`;
  }

  async function loadSheet() {
    unsavedPill.classList.add('hidden');
    const res = await apiGet('/api/attendance/students', {
      date: body.querySelector('#atDate').value,
      class_id: body.querySelector('#atClass').value,
    });
    currentRows = res.rows;
    const wrap = body.querySelector('#atSheet');
    wrap.innerHTML = `
      <div class="card-header">
        <div>
          <h3 class="card-title">Std ${res.class_info.standard}-${esc(res.class_info.division)} · ${esc(res.date)}</h3>
          <div class="card-subtitle" id="atLiveCounts"></div>
        </div>
      </div>
      <div class="table-wrap table-scroll"><table>
        <thead><tr><th>Roll</th><th>Student</th><th>Admission No</th><th>Status (P / A / L / E)</th><th>Remarks</th></tr></thead>
        <tbody>${currentRows.map((r, i) => `
          <tr>
            <td class="num"><strong>#${r.roll_number}</strong></td>
            <td class="cell-primary">${esc(r.full_name)}</td>
            <td class="num">${esc(r.admission_no)}</td>
            <td>
              <div class="att-toggle" data-idx="${i}">
                ${['Present', 'Absent', 'Late', 'Excused'].map((st) => `<button type="button" class="att-pill ${r.status === st ? 'active' : ''}" data-status="${st}" title="${st}">${st[0]}</button>`).join('')}
              </div>
            </td>
            <td><input type="text" class="att-remark" data-idx="${i}" value="${esc(r.remarks)}" placeholder="Optional note…" style="height:28px;border:1px solid var(--border);border-radius:6px;padding:0 8px;width:190px;font-size:12px;" /></td>
          </tr>`).join('')}</tbody>
      </table></div>
    `;
    updateSummaryText();
    wrap.querySelectorAll('.att-toggle').forEach((grp) => {
      const idx = Number(grp.dataset.idx);
      grp.querySelectorAll('.att-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          currentRows[idx].status = btn.dataset.status;
          grp.querySelectorAll('.att-pill').forEach((b) => b.classList.toggle('active', b === btn));
          updateSummaryText();
          unsavedPill.classList.remove('hidden');
        });
      });
    });
    wrap.querySelectorAll('.att-remark').forEach((inp) => {
      inp.addEventListener('input', () => {
        currentRows[Number(inp.dataset.idx)].remarks = inp.value;
        unsavedPill.classList.remove('hidden');
      });
    });
  }

  body.querySelector('#atDate').addEventListener('change', loadSheet);
  body.querySelector('#atClass').addEventListener('change', loadSheet);
  body.querySelector('#atAllPresentBtn').addEventListener('click', () => {
    currentRows.forEach((r) => { r.status = 'Present'; });
    body.querySelectorAll('.att-toggle').forEach((grp) => {
      grp.querySelectorAll('.att-pill').forEach((b) => b.classList.toggle('active', b.dataset.status === 'Present'));
    });
    updateSummaryText();
    unsavedPill.classList.remove('hidden');
  });
  body.querySelector('#atSaveBtn').addEventListener('click', async () => {
    try {
      const res = await apiSend('POST', '/api/attendance/students', {
        date: body.querySelector('#atDate').value,
        class_id: Number(body.querySelector('#atClass').value),
        records: currentRows,
      });
      toast(`Saved attendance for ${res.saved} students`, 'success');
      loadSheet();
    } catch (err) { toast(err.message, 'error'); }
  });

  await loadSheet();
}

async function renderTeacherAttTab(body, ctx) {
  const filters = ctx.getGlobalFilters();
  const defaultDate = ctx.state.meta.latest_attendance_date || '2026-12-30';

  body.innerHTML = `
    <div class="filter-bar">
      <div class="field"><label>Date</label><input type="date" id="tatDate" value="${defaultDate}" /></div>
      <button class="btn btn-secondary" id="tatAllBtn" style="height:35px;">Mark All Present</button>
      <button class="btn btn-primary" id="tatSaveBtn" style="height:35px;">Save Teacher Attendance</button>
    </div>
    <div class="card"><div id="tatSheet"><div class="loading-state"><div class="spinner"></div></div></div></div>
  `;

  let currentRows = [];

  async function loadSheet() {
    const res = await apiGet('/api/attendance/teachers', { date: body.querySelector('#tatDate').value, school_id: filters.school_id });
    currentRows = res.rows;
    const wrap = body.querySelector('#tatSheet');
    wrap.innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>Emp ID</th><th>Teacher</th><th>Department</th><th>School</th><th>Status</th><th>Remarks</th></tr></thead>
        <tbody>${currentRows.map((r, i) => `
          <tr>
            <td class="num">${esc(r.employee_id)}</td>
            <td><div class="cell-primary">${esc(r.full_name)}</div><div class="cell-sub">${esc(r.designation)}</div></td>
            <td>${esc(r.department)}</td>
            <td>${esc(r.school_name)}</td>
            <td>
              <div class="att-toggle" data-idx="${i}">
                ${['Present', 'Absent', 'On Leave', 'Half Day'].map((st) => `<button type="button" class="att-pill ${r.status === st ? 'active' : ''}" data-status="${st}" title="${st}">${st === 'On Leave' ? 'L' : st === 'Half Day' ? 'H' : st[0]}</button>`).join('')}
              </div>
            </td>
            <td><input type="text" class="tat-rem" data-idx="${i}" value="${esc(r.remarks)}" placeholder="Optional note…" style="height:28px;border:1px solid var(--border);border-radius:6px;padding:0 8px;width:180px;font-size:12px;" /></td>
          </tr>`).join('')}</tbody>
      </table></div>
    `;
    wrap.querySelectorAll('.att-toggle').forEach((grp) => {
      const idx = Number(grp.dataset.idx);
      grp.querySelectorAll('.att-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          currentRows[idx].status = btn.dataset.status;
          grp.querySelectorAll('.att-pill').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });
    });
    wrap.querySelectorAll('.tat-rem').forEach((inp) => {
      inp.addEventListener('input', () => { currentRows[Number(inp.dataset.idx)].remarks = inp.value; });
    });
  }

  body.querySelector('#tatDate').addEventListener('change', loadSheet);
  body.querySelector('#tatAllBtn').addEventListener('click', () => {
    currentRows.forEach((r) => { r.status = 'Present'; });
    body.querySelectorAll('.att-toggle').forEach((grp) => {
      grp.querySelectorAll('.att-pill').forEach((b) => b.classList.toggle('active', b.dataset.status === 'Present'));
    });
  });
  body.querySelector('#tatSaveBtn').addEventListener('click', async () => {
    try {
      const res = await apiSend('POST', '/api/attendance/teachers', { date: body.querySelector('#tatDate').value, records: currentRows });
      toast(`Saved attendance for ${res.saved} teachers`, 'success');
    } catch (err) { toast(err.message, 'error'); }
  });

  await loadSheet();
}

async function renderAttAnalyticsTab(body, ctx) {
  const data = await apiGet('/api/attendance/summary', ctx.getGlobalFilters());
  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Teacher Attendance Avg</div><div class="kpi-value">${fmtPct(data.teacher_summary?.pct)}</div><div class="kpi-foot">${data.teacher_summary?.leaves || 0} leaves · ${data.teacher_summary?.absences || 0} absences</div></div>
      <div class="kpi-card"><div class="kpi-label">School Days Recorded</div><div class="kpi-value">${data.daily_trend.length}</div><div class="kpi-foot">Latest: ${data.daily_trend[data.daily_trend.length - 1]?.date || '—'}</div></div>
      <div class="kpi-card"><div class="kpi-label">Low Attendance (&lt;80%)</div><div class="kpi-value" style="color:var(--danger)">${data.low_attendance.length}</div><div class="kpi-foot">Students requiring outreach</div></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Daily Attendance Rate Trend</h3></div>
        <div class="card-pad"><div class="chart-box" id="aaTrendChart"></div></div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Attendance % by Standard (1–10)</h3></div>
        <div class="card-pad"><div class="chart-box" id="aaStdChart"></div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">Low Attendance Watchlist (&lt;80%)</h3></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Student</th><th>Class</th><th>School</th><th class="num">Absent Days</th><th class="num">Total Days</th><th class="num">Attendance %</th></tr></thead>
        <tbody>${data.low_attendance.length ? data.low_attendance.map((s) => `
          <tr class="clickable" data-sid="${s.id}">
            <td><div class="cell-primary">${esc(s.full_name)}</div><div class="cell-sub">${esc(s.admission_no)}</div></td>
            <td>Std ${s.standard}-${esc(s.division)}</td>
            <td>${esc(s.school_name)}</td>
            <td class="num"><span class="badge badge-danger">${s.absent_days}</span></td>
            <td class="num">${s.total_days}</td>
            <td class="num"><strong style="color:var(--danger)">${fmtPct(s.pct)}</strong></td>
          </tr>`).join('') : '<tr><td colspan="6" class="center" style="padding:20px;">All students have ≥80% attendance!</td></tr>'}</tbody>
      </table></div>
    </div>
  `;

  renderLineChart(body.querySelector('#aaTrendChart'), {
    labels: data.daily_trend.map((d) => d.date.slice(5)),
    series: [{ name: 'Attendance %', color: '#059669', values: data.daily_trend.map((d) => d.pct) }],
    height: 230,
    yMin: 70,
    yMax: 100,
    unit: '%',
  });
  renderBarChart(body.querySelector('#aaStdChart'), {
    labels: data.by_standard.map((s) => `Std ${s.standard}`),
    series: [{ name: 'Attendance %', color: '#0284c7', values: data.by_standard.map((s) => s.pct) }],
    height: 230,
    yMin: 0,
    yMax: 100,
    unit: '%',
    showValues: true,
  });
  body.querySelectorAll('tr[data-sid]').forEach((r) => r.addEventListener('click', () => ctx.openStudentProfile(Number(r.dataset.sid), ctx)));
}
