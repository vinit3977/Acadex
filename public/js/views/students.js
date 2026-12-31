import { apiGet, apiSend, esc, fmtNum, fmtMoneyFull, fmtPct, gradeBadge, statusBadge, avatarHtml, openDrawer, closeDrawer, openModal, closeModal, toast, downloadExport, debounce } from '../api.js';
import { renderLineChart } from '../charts.js';

const viewState = { page: 1, search: '', standard: '', division: '', gender: '', house: '', sort: 'standard', order: 'asc' };

export async function renderStudentsView(container, ctx) {
  const meta = ctx.state.meta;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Student Directory</h1>
        <p class="page-subtitle">Manage student profiles, admissions, enrollments, grades, attendance, and fee status (Standards 1–10)</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="stExportBtn">Export CSV</button>
        <button class="btn btn-primary" id="stAddBtn">+ Admit Student</button>
      </div>
    </div>

    <div class="filter-bar">
      <div class="field grow">
        <label>Search</label>
        <input type="text" id="stSearch" placeholder="Name, admission no, guardian, roll no…" value="${esc(viewState.search)}" />
      </div>
      <div class="field">
        <label>Standard</label>
        <select id="stStd">
          <option value="">All (1–10)</option>
          ${meta.standards.map((n) => `<option value="${n}" ${String(viewState.standard) === String(n) ? 'selected' : ''}>Standard ${n}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>Division</label>
        <select id="stDiv">
          <option value="">All</option>
          ${meta.divisions.map((d) => `<option value="${d}" ${viewState.division === d ? 'selected' : ''}>${d}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>Gender</label>
        <select id="stGender">
          <option value="">All</option>
          <option value="Female" ${viewState.gender === 'Female' ? 'selected' : ''}>Female</option>
          <option value="Male" ${viewState.gender === 'Male' ? 'selected' : ''}>Male</option>
        </select>
      </div>
      <div class="field">
        <label>House</label>
        <select id="stHouse">
          <option value="">All Houses</option>
          ${['Emerald', 'Sapphire', 'Crimson', 'Amber'].map((h) => `<option value="${h}" ${viewState.house === h ? 'selected' : ''}>${h}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>Sort By</label>
        <select id="stSort">
          <option value="standard" ${viewState.sort === 'standard' ? 'selected' : ''}>Class &amp; Roll</option>
          <option value="name" ${viewState.sort === 'name' ? 'selected' : ''}>Name</option>
          <option value="avg_pct" ${viewState.sort === 'avg_pct' ? 'selected' : ''}>Avg Score</option>
          <option value="attendance_pct" ${viewState.sort === 'attendance_pct' ? 'selected' : ''}>Attendance</option>
          <option value="pending_fees" ${viewState.sort === 'pending_fees' ? 'selected' : ''}>Pending Fees</option>
        </select>
      </div>
      <button class="btn btn-secondary" id="stOrderBtn" style="height:35px;" title="Toggle sort order">${viewState.order === 'asc' ? '↑ Asc' : '↓ Desc'}</button>
      <button class="btn btn-secondary" id="stResetBtn" style="height:35px;" title="Clear all filters">Reset</button>
    </div>

    <div class="card">
      <div id="stTableWrap"><div class="loading-state"><div class="spinner"></div></div></div>
    </div>
  `;

  let reqSeq = 0;
  async function loadTable() {
    const seq = ++reqSeq;
    const filters = ctx.getGlobalFilters();
    const res = await apiGet('/api/students', {
      ...filters,
      search: viewState.search,
      standard: viewState.standard,
      division: viewState.division,
      gender: viewState.gender,
      house: viewState.house,
      sort: viewState.sort,
      order: viewState.order,
      page: viewState.page,
      page_size: 20,
    });
    if (seq !== reqSeq) return; // Ignore stale out-of-order response
    const wrap = container.querySelector('#stTableWrap');
    if (!res.data.length) {
      wrap.innerHTML = `<div class="empty-state"><strong>No students match your filters</strong><span>Try clearing one or more filters.</span></div>`;
      return;
    }
    const p = res.pagination;
    wrap.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Student</th>
            <th>Admission No</th>
            <th>Class &amp; Roll</th>
            <th>School</th>
            <th>Guardian</th>
            <th class="num">Avg %</th>
            <th class="num">Attendance</th>
            <th class="num">Pending Fees</th>
            <th>Status</th>
          </tr></thead>
          <tbody>
            ${res.data.map((s) => `
              <tr class="clickable" data-sid="${s.id}">
                <td><div class="person-cell">${avatarHtml(s.full_name)}<div><div class="cell-primary">${esc(s.full_name)}</div><div class="cell-sub">${esc(s.gender)} · ${esc(s.house || '—')}</div></div></div></td>
                <td class="num">${esc(s.admission_no)}</td>
                <td><span class="badge badge-primary">Std ${s.standard || '—'}-${esc(s.division || '')}</span> <span class="cell-sub">#${s.roll_number || '—'}</span></td>
                <td>${esc(s.school_name)}</td>
                <td><div>${esc(s.guardian_name)}</div><div class="cell-sub">${esc(s.guardian_phone)}</div></td>
                <td class="num"><strong style="color:${(s.avg_pct || 0) >= 80 ? 'var(--success)' : (s.avg_pct || 0) < 50 ? 'var(--danger)' : 'var(--text-primary)'}">${s.avg_pct != null ? fmtPct(s.avg_pct) : '—'}</strong></td>
                <td class="num"><span style="color:${(s.attendance_pct || 0) < 75 ? 'var(--danger)' : 'var(--text-primary)'}">${s.attendance_pct != null ? fmtPct(s.attendance_pct) : '—'}</span></td>
                <td class="num">${s.pending_fees > 0 ? `<strong style="color:var(--warning)">${fmtMoneyFull(s.pending_fees)}</strong>` : '<span class="badge badge-success">Cleared</span>'}</td>
                <td>${statusBadge(s.status)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="pagination">
        <span>Showing ${(p.page - 1) * p.page_size + 1}–${Math.min(p.page * p.page_size, p.total)} of <strong>${fmtNum(p.total)}</strong> students</span>
        <div style="display:flex;gap:6px;align-items:center;">
          <button class="btn btn-secondary btn-xs" id="pgPrev" ${p.page <= 1 ? 'disabled' : ''}>← Prev</button>
          <span>Page ${p.page} / ${Math.max(1, p.total_pages)}</span>
          <button class="btn btn-secondary btn-xs" id="pgNext" ${p.page >= p.total_pages ? 'disabled' : ''}>Next →</button>
        </div>
      </div>
    `;
    wrap.querySelectorAll('tr[data-sid]').forEach((tr) => {
      tr.addEventListener('click', () => openStudentProfile(Number(tr.dataset.sid), ctx));
    });
    wrap.querySelector('#pgPrev')?.addEventListener('click', () => { viewState.page--; loadTable(); });
    wrap.querySelector('#pgNext')?.addEventListener('click', () => { viewState.page++; loadTable(); });
  }

  const debouncedSearch = debounce((val) => { viewState.search = val; viewState.page = 1; loadTable(); }, 220);
  container.querySelector('#stSearch').addEventListener('input', (e) => debouncedSearch(e.target.value));
  container.querySelector('#stStd').addEventListener('change', (e) => { viewState.standard = e.target.value; viewState.page = 1; loadTable(); });
  container.querySelector('#stDiv').addEventListener('change', (e) => { viewState.division = e.target.value; viewState.page = 1; loadTable(); });
  container.querySelector('#stGender').addEventListener('change', (e) => { viewState.gender = e.target.value; viewState.page = 1; loadTable(); });
  container.querySelector('#stHouse').addEventListener('change', (e) => { viewState.house = e.target.value; viewState.page = 1; loadTable(); });
  container.querySelector('#stSort').addEventListener('change', (e) => { viewState.sort = e.target.value; viewState.page = 1; loadTable(); });
  container.querySelector('#stOrderBtn').addEventListener('click', (e) => {
    viewState.order = viewState.order === 'asc' ? 'desc' : 'asc';
    e.target.textContent = viewState.order === 'asc' ? '↑ Asc' : '↓ Desc';
    loadTable();
  });
  container.querySelector('#stResetBtn').addEventListener('click', () => {
    Object.assign(viewState, { page: 1, search: '', standard: '', division: '', gender: '', house: '', sort: 'standard', order: 'asc' });
    renderStudentsView(container, ctx);
  });
  container.querySelector('#stExportBtn').addEventListener('click', () => downloadExport('students', { ...ctx.getGlobalFilters(), ...viewState }));
  container.querySelector('#stAddBtn').addEventListener('click', () => openAddStudentModal(ctx, loadTable));

  await loadTable();
}

export function openAddStudentModal(ctx, onDone) {
  const meta = ctx.state.meta;
  const activeSess = ctx.state.session_id === 'all' ? meta.active_session_id : (ctx.state.session_id || meta.active_session_id);
  openModal('Admit New Student', `
    <form id="addStuForm">
      <div class="form-grid">
        <div class="field"><label>First Name *</label><input name="first_name" required placeholder="e.g. Aarav" /></div>
        <div class="field"><label>Last Name *</label><input name="last_name" required placeholder="e.g. Kulkarni" /></div>
        <div class="field"><label>School *</label><select name="school_id">${meta.schools.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Academic Session *</label><select name="session_id">${meta.sessions.map((s) => `<option value="${s.id}" ${String(s.id) === String(activeSess) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Standard (1–10) *</label><select name="standard">${meta.standards.map((n) => `<option value="${n}">Standard ${n}</option>`).join('')}</select></div>
        <div class="field"><label>Division *</label><select name="division">${meta.divisions.map((d) => `<option value="${d}">${d}</option>`).join('')}</select></div>
        <div class="field"><label>Gender *</label><select name="gender"><option>Female</option><option>Male</option></select></div>
        <div class="field"><label>Date of Birth *</label><input type="date" name="dob" required value="2016-05-15" /></div>
        <div class="field"><label>Blood Group</label><select name="blood_group"><option>O+</option><option>A+</option><option>B+</option><option>AB+</option><option>O-</option><option>A-</option><option>B-</option></select></div>
        <div class="field"><label>House</label><select name="house"><option>Emerald</option><option>Sapphire</option><option>Crimson</option><option>Amber</option></select></div>
        <div class="field"><label>Guardian Name *</label><input name="guardian_name" required placeholder="Parent / Guardian" /></div>
        <div class="field"><label>Guardian Phone *</label><input name="guardian_phone" required placeholder="+91 98XXXXXXXX" /></div>
        <div class="field full"><label>Guardian Email</label><input type="email" name="guardian_email" placeholder="parent@example.com" /></div>
        <div class="field full"><label>Address</label><input name="address" placeholder="Street address, area" /></div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="cancelStuModal">Cancel</button>
        <button type="submit" class="btn btn-primary">Admit Student &amp; Enroll</button>
      </div>
    </form>
  `);
  document.getElementById('cancelStuModal')?.addEventListener('click', closeModal);
  document.getElementById('addStuForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await apiSend('POST', '/api/students', payload);
      closeModal();
      toast(`Admitted successfully! Adm No: ${res.admission_no}, Roll #${res.roll_number}`, 'success');
      if (onDone) onDone();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// 360° Student Profile Drawer
export async function openStudentProfile(studentId, ctx) {
  openDrawer('Loading student profile…', '', `<div class="loading-state"><div class="spinner"></div></div>`);
  try {
    const sessParam = ctx.state.session_id && ctx.state.session_id !== 'all' ? { session_id: ctx.state.session_id } : {};
    const d = await apiGet(`/api/students/${studentId}`, sessParam);
    const st = d.student;
    const en = d.active_enrollment;
    const sum = d.summary;

    const renderBody = (tab = 'overview') => {
      const header = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:16px;">
          <div style="display:flex;align-items:center;gap:14px;">
            ${avatarHtml(st.full_name, true)}
            <div>
              <div style="font-size:17px;font-weight:700;">${esc(st.full_name)} ${statusBadge(st.status)}</div>
              <div style="font-size:12.5px;color:var(--text-muted);">${esc(st.admission_no)} · ${esc(st.school_name)} · ${en ? `Std ${en.standard}-${esc(en.division)} (Roll #${en.roll_number})` : 'Unenrolled'}</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-primary btn-sm" id="drReportCardBtn">View Report Card</button>
            <button class="btn btn-danger-ghost btn-sm" id="drDelStuBtn">Delete</button>
          </div>
        </div>

        <div class="profile-kv-grid">
          <div class="profile-kv"><div class="k">Average Score</div><div class="v" style="font-size:17px;color:var(--primary);">${fmtPct(sum.avg_percentage)} ${gradeBadge(sum.grade)}</div></div>
          <div class="profile-kv"><div class="k">Class Rank</div><div class="v" style="font-size:17px;">${sum.class_rank ? `#${sum.class_rank} <span style="font-size:12px;color:var(--text-muted);">of ${sum.class_size}</span>` : '—'}</div></div>
          <div class="profile-kv"><div class="k">Attendance</div><div class="v" style="font-size:17px;color:${sum.attendance_pct < 75 ? 'var(--danger)' : 'var(--success)'};">${fmtPct(sum.attendance_pct)}</div></div>
        </div>

        <div class="tabs" style="width:100%;">
          ${[['overview', 'Overview'], ['academics', 'Marks & History'], ['attendance', `Attendance (${d.attendance_summary.total})`], ['assignments', `Assignments (${d.assignments.length})`], ['fees', `Fees (${d.invoices.length})`]]
            .map(([k, lbl]) => `<button class="tab-btn ${tab === k ? 'active' : ''}" data-dr-tab="${k}">${lbl}</button>`).join('')}
        </div>
      `;

      let body = '';
      if (tab === 'overview') {
        body = `
          <div class="card card-pad mb-16">
            <h4 class="card-title" style="margin-bottom:12px;">Personal &amp; Admission Details</h4>
            <div class="profile-kv-grid">
              <div class="profile-kv"><div class="k">Date of Birth</div><div class="v">${esc(st.dob)}</div></div>
              <div class="profile-kv"><div class="k">Gender</div><div class="v">${esc(st.gender)}</div></div>
              <div class="profile-kv"><div class="k">Blood Group</div><div class="v">${esc(st.blood_group || '—')}</div></div>
              <div class="profile-kv"><div class="k">House</div><div class="v">${esc(st.house || '—')}</div></div>
              <div class="profile-kv"><div class="k">Admission Date</div><div class="v">${esc(st.admission_date)}</div></div>
              <div class="profile-kv"><div class="k">Class Teacher</div><div class="v">${esc(en?.class_teacher_name || '—')}</div></div>
              <div class="profile-kv"><div class="k">Guardian</div><div class="v">${esc(st.guardian_name)} (${esc(st.guardian_relation)})</div></div>
              <div class="profile-kv"><div class="k">Phone</div><div class="v">${esc(st.guardian_phone)}</div></div>
              <div class="profile-kv"><div class="k">City</div><div class="v">${esc(st.city || '—')}</div></div>
            </div>
            ${st.medical_notes ? `<div class="badge badge-warning">Medical Note: ${esc(st.medical_notes)}</div>` : ''}
          </div>

          <div class="card card-pad mb-16">
            <h4 class="card-title" style="margin-bottom:10px;">Exam Score Progression</h4>
            <div class="chart-box" id="drExamTrend"></div>
          </div>

          <div class="card">
            <div class="card-header"><h4 class="card-title">Enrollment History Across Academic Sessions</h4></div>
            <div class="table-wrap"><table>
              <thead><tr><th>Session</th><th>Class</th><th class="num">Roll</th><th>Status</th><th class="num">Avg %</th></tr></thead>
              <tbody>${d.history.map((h) => `
                <tr><td><strong>${esc(h.session_name)}</strong></td><td>Std ${h.standard}-${esc(h.division)}</td><td class="num">#${h.roll_number}</td><td>${statusBadge(h.promotion_status)}</td><td class="num"><strong>${h.avg_pct != null ? fmtPct(h.avg_pct) : '—'}</strong></td></tr>`).join('')}</tbody>
            </table></div>
          </div>
        `;
      } else if (tab === 'academics') {
        body = `
          <div class="card mb-16">
            <div class="card-header"><h4 class="card-title">Exam Summaries</h4></div>
            <div class="table-wrap"><table>
              <thead><tr><th>Exam</th><th>Term</th><th>Date</th><th class="num">Obtained</th><th class="num">%</th><th>Grade</th></tr></thead>
              <tbody>${d.exam_summaries.length ? d.exam_summaries.map((e) => `
                <tr><td class="cell-primary">${esc(e.exam_name)}</td><td>${esc(e.term)}</td><td class="num">${esc(e.exam_date)}</td><td class="num">${e.total_obtained} / ${e.total_max}</td><td class="num"><strong>${fmtPct(e.percentage)}</strong></td><td>${gradeBadge(e.grade)}</td></tr>`).join('') : '<tr><td colspan="6" class="center">No exam results yet.</td></tr>'}</tbody>
            </table></div>
          </div>
          <div class="card">
            <div class="card-header"><h4 class="card-title">Subject-wise Marks</h4></div>
            <div class="table-wrap"><table>
              <thead><tr><th>Exam</th><th>Subject</th><th class="num">Marks</th><th class="num">%</th><th>Grade</th><th>Remarks</th></tr></thead>
              <tbody>${d.results.map((r) => `
                <tr><td class="cell-sub">${esc(r.exam_name)}</td><td class="cell-primary">${esc(r.subject_name)}</td><td class="num">${r.marks_obtained} / ${r.max_marks}</td><td class="num">${fmtPct(r.percentage)}</td><td>${gradeBadge(r.grade)}</td><td class="cell-sub">${esc(r.remarks || '')}</td></tr>`).join('')}</tbody>
            </table></div>
          </div>
        `;
      } else if (tab === 'attendance') {
        const a = d.attendance_summary;
        body = `
          <div class="profile-kv-grid" style="grid-template-columns:repeat(4,1fr);">
            <div class="profile-kv"><div class="k">Present</div><div class="v" style="color:var(--success)">${a.present}</div></div>
            <div class="profile-kv"><div class="k">Absent</div><div class="v" style="color:var(--danger)">${a.absent}</div></div>
            <div class="profile-kv"><div class="k">Late</div><div class="v" style="color:var(--warning)">${a.late}</div></div>
            <div class="profile-kv"><div class="k">Excused</div><div class="v" style="color:var(--info)">${a.excused}</div></div>
          </div>
          <div class="card"><div class="table-wrap"><table>
            <thead><tr><th>Date</th><th>Status</th><th>Remarks</th></tr></thead>
            <tbody>${d.attendance_records.map((r) => `<tr><td class="num">${esc(r.date)}</td><td>${statusBadge(r.status)}</td><td class="cell-sub">${esc(r.remarks || '—')}</td></tr>`).join('')}</tbody>
          </table></div></div>
        `;
      } else if (tab === 'assignments') {
        body = `
          <div class="card"><div class="table-wrap"><table>
            <thead><tr><th>Assignment</th><th>Subject</th><th>Due</th><th>Status</th><th class="num">Score</th></tr></thead>
            <tbody>${d.assignments.length ? d.assignments.map((a) => `
              <tr><td><div class="cell-primary">${esc(a.title)}</div><div class="cell-sub">${esc(a.feedback || '')}</div></td><td>${esc(a.subject_name)}</td><td class="num">${esc(a.due_date)}</td><td>${statusBadge(a.status)}</td><td class="num">${a.score != null ? `<strong>${a.score}</strong> / ${a.max_score}` : '—'}</td></tr>`).join('') : '<tr><td colspan="5" class="center">No assignments yet.</td></tr>'}</tbody>
          </table></div></div>
        `;
      } else if (tab === 'fees') {
        body = `
          <div class="card mb-16">
            <div class="card-header"><h4 class="card-title">Fee Invoices</h4><span class="badge ${sum.pending_fees > 0 ? 'badge-warning' : 'badge-success'}">Balance: ${fmtMoneyFull(sum.pending_fees)}</span></div>
            <div class="table-wrap"><table>
              <thead><tr><th>Invoice</th><th>Term</th><th>Due Date</th><th class="num">Amount Due</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th></tr></thead>
              <tbody>${d.invoices.map((i) => `
                <tr><td class="num cell-primary">${esc(i.invoice_no)}</td><td>${esc(i.term)}</td><td class="num">${esc(i.due_date)}</td><td class="num">${fmtMoneyFull(i.amount_due)}</td><td class="num">${fmtMoneyFull(i.amount_paid)}</td><td class="num"><strong>${fmtMoneyFull(i.balance)}</strong></td><td>${statusBadge(i.status)}</td></tr>`).join('')}</tbody>
            </table></div>
          </div>
          <div class="card">
            <div class="card-header"><h4 class="card-title">Payment Transaction History</h4></div>
            <div class="table-wrap"><table>
              <thead><tr><th>Receipt</th><th>Term</th><th>Date</th><th>Method</th><th class="num">Amount</th></tr></thead>
              <tbody>${d.payments.length ? d.payments.map((p) => `
                <tr><td class="num cell-primary">${esc(p.receipt_no)}</td><td>${esc(p.term)}</td><td class="num">${esc(p.payment_date)}</td><td>${esc(p.method)}</td><td class="num"><strong style="color:var(--success)">${fmtMoneyFull(p.amount)}</strong></td></tr>`).join('') : '<tr><td colspan="5" class="center">No payments recorded yet.</td></tr>'}</tbody>
            </table></div>
          </div>
        `;
      }

      document.getElementById('drawerTitle').textContent = st.full_name;
      document.getElementById('drawerSubtitle').textContent = `${st.admission_no} · Student 360° Record`;
      const db = document.getElementById('drawerBody');
      db.innerHTML = header + body;

      if (tab === 'overview' && d.exam_summaries.length) {
        renderLineChart(db.querySelector('#drExamTrend'), {
          labels: d.exam_summaries.map((e) => e.exam_name.replace(' Examination', '').replace(' Assessment', '')),
          series: [{ name: 'Score %', color: '#4f46e5', values: d.exam_summaries.map((e) => e.percentage) }],
          height: 185,
          yMin: 0,
          yMax: 100,
          unit: '%',
        });
      }

      db.querySelectorAll('[data-dr-tab]').forEach((b) => b.addEventListener('click', () => renderBody(b.dataset.drTab)));
      db.querySelector('#drReportCardBtn')?.addEventListener('click', () => {
        closeDrawer();
        ctx.navigate('academics', { reportCardStudentId: studentId });
      });
      db.querySelector('#drDelStuBtn')?.addEventListener('click', async () => {
        if (!confirm(`Delete student ${st.full_name} and all linked records?`)) return;
        try {
          await apiSend('DELETE', `/api/students/${st.id}`);
          closeDrawer();
          toast('Student deleted', 'success');
          ctx.refresh();
        } catch (err) { toast(err.message, 'error'); }
      });
    };

    renderBody('overview');
  } catch (err) {
    document.getElementById('drawerBody').innerHTML = `<div style="color:var(--danger)">${esc(err.message)}</div>`;
  }
}
