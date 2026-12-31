import { apiGet, esc, fmtNum, fmtMoneyFull, fmtPct, statusBadge, avatarHtml } from '../api.js';

export async function renderSearchView(container, ctx) {
  const meta = ctx.state.meta;
  const sp = ctx.state.searchParams;
  const activeSess = sp.session_id || ctx.state.session_id || String(meta.active_session_id);

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Global Search &amp; Data Explorer</h1>
        <p class="page-subtitle">Search across students, teachers, schools, standards, divisions, subjects, assignments, and fee invoices simultaneously</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="gsResetBtn">Reset Filters</button>
      </div>
    </div>

    <div class="card card-pad mb-16">
      <div style="display:grid;grid-template-columns:2fr repeat(4, 1fr);gap:10px;margin-bottom:10px;" class="gs-grid-top">
        <div class="field">
          <label>Keyword (FTS Global Search)</label>
          <input type="text" id="gsQ" placeholder="Name, admission no, std 10-A, subject, receipt, guardian…" value="${esc(sp.q || '')}" />
        </div>
        <div class="field">
          <label>Academic Year</label>
          <select id="gsSession">
            <option value="all" ${activeSess === 'all' ? 'selected' : ''}>All Sessions</option>
            ${meta.sessions.map((s) => `<option value="${s.id}" ${String(s.id) === String(activeSess) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Standard</label>
          <select id="gsStd">
            <option value="">All (1–10)</option>
            ${meta.standards.map((n) => `<option value="${n}" ${String(sp.standard) === String(n) ? 'selected' : ''}>Standard ${n}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Division</label>
          <select id="gsDiv">
            <option value="">All Divisions</option>
            ${meta.divisions.map((d) => `<option value="${d}" ${sp.division === d ? 'selected' : ''}>Division ${d}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Subject</label>
          <select id="gsSubj">
            <option value="">All Subjects</option>
            ${meta.subjects.map((s) => `<option value="${s.id}" ${String(sp.subject_id) === String(s.id) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(4, 1fr) auto;gap:10px;align-items:end;" class="gs-grid-bot">
        <div class="field">
          <label>Student Name / Adm No</label>
          <input type="text" id="gsStuName" placeholder="e.g. Aarav or OPS-2026" value="${esc(sp.student_name || '')}" />
        </div>
        <div class="field">
          <label>Roll Number</label>
          <input type="number" id="gsRoll" min="1" placeholder="e.g. 5" value="${esc(sp.roll_number || '')}" />
        </div>
        <div class="field">
          <label>Teacher Name</label>
          <input type="text" id="gsTchName" placeholder="e.g. Kulkarni" value="${esc(sp.teacher_name || '')}" />
        </div>
        <div class="field">
          <label>Record Type</label>
          <select id="gsEntity">
            <option value="all" ${sp.entity === 'all' ? 'selected' : ''}>All Records</option>
            <option value="students" ${sp.entity === 'students' ? 'selected' : ''}>Students</option>
            <option value="teachers" ${sp.entity === 'teachers' ? 'selected' : ''}>Teachers</option>
            <option value="classes" ${sp.entity === 'classes' ? 'selected' : ''}>Classes / Standards</option>
            <option value="subjects" ${sp.entity === 'subjects' ? 'selected' : ''}>Subjects</option>
            <option value="schools" ${sp.entity === 'schools' ? 'selected' : ''}>Schools</option>
            <option value="assignments" ${sp.entity === 'assignments' ? 'selected' : ''}>Assignments</option>
            <option value="fees" ${sp.entity === 'fees' ? 'selected' : ''}>Fee Invoices</option>
          </select>
        </div>
        <button class="btn btn-primary" id="gsRunBtn" style="height:35px;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          Search
        </button>
      </div>
      <div class="chip-row">
        <span class="chip-label">Try quick search:</span>
        <button type="button" class="quick-chip" data-chip-q="10-A">Std 10-A</button>
        <button type="button" class="quick-chip" data-chip-q="Mathematics">Mathematics</button>
        <button type="button" class="quick-chip" data-chip-teacher="Kulkarni">Teacher: Kulkarni</button>
        <button type="button" class="quick-chip" data-chip-roll="1" data-chip-std="10">Std 10 · Roll #1</button>
        <button type="button" class="quick-chip" data-chip-q="Overdue">Overdue Fees</button>
      </div>
    </div>

    <div id="gsResults"></div>
  `;

  // Make inner grids responsive inline
  const stEl = document.createElement('style');
  stEl.textContent = `@media(max-width:960px){.gs-grid-top,.gs-grid-bot{grid-template-columns:1fr 1fr !important;}}`;
  container.appendChild(stEl);

  const runSearch = async () => {
    const params = {
      q: container.querySelector('#gsQ').value.trim(),
      session_id: container.querySelector('#gsSession').value,
      school_id: ctx.state.school_id || '',
      standard: container.querySelector('#gsStd').value,
      division: container.querySelector('#gsDiv').value,
      subject_id: container.querySelector('#gsSubj').value,
      student_name: container.querySelector('#gsStuName').value.trim(),
      roll_number: container.querySelector('#gsRoll').value.trim(),
      teacher_name: container.querySelector('#gsTchName').value.trim(),
      entity: container.querySelector('#gsEntity').value,
      limit: 50,
    };
    ctx.state.searchParams = { ...params };
    const out = container.querySelector('#gsResults');
    out.innerHTML = `<div class="loading-state"><div class="spinner"></div><div>Searching centralized database…</div></div>`;

    const res = await apiGet('/api/search', params);
    const c = res.counts;

    const tabsHtml = `
      <div class="tabs">
        ${[
          ['all', 'All Results', c.total],
          ['students', 'Students', c.students],
          ['teachers', 'Teachers', c.teachers],
          ['classes', 'Classes', c.classes],
          ['subjects', 'Subjects', c.subjects],
          ['schools', 'Schools', c.schools],
          ['assignments', 'Assignments', c.assignments],
          ['fees', 'Fee Invoices', c.fees],
        ].map(([k, lbl, cnt]) => `<button class="tab-btn ${params.entity === k ? 'active' : ''}" data-gs-tab="${k}">${lbl} <span class="tab-count">${fmtNum(cnt)}</span></button>`).join('')}
      </div>
    `;

    if (c.total === 0) {
      out.innerHTML = `${tabsHtml}<div class="card card-pad"><div class="empty-state"><strong>No matching records found</strong><span>Try relaxing a filter or searching by name, standard (e.g. "10-A"), subject, or admission number.</span></div></div>`;
      bindTabClicks(out);
      return;
    }

    let html = tabsHtml;

    if (res.students.length) {
      html += `
        <div class="search-group card">
          <div class="card-header"><h3 class="card-title">Students (${fmtNum(c.students)} matched)</h3></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Student</th><th>Admission No</th><th>Class &amp; Roll</th><th>School</th><th>Guardian</th><th class="num">Avg %</th><th class="num">Att. %</th><th class="num">Pending Fees</th></tr></thead>
            <tbody>${res.students.map((s) => `
              <tr class="clickable" data-open-student="${s.id}">
                <td><div class="person-cell">${avatarHtml(s.full_name)}<div><div class="cell-primary">${esc(s.full_name)}</div><div class="cell-sub">${esc(s.gender)} · ${esc(s.house || '')}</div></div></div></td>
                <td class="num">${esc(s.admission_no)}</td>
                <td><span class="badge badge-primary">Std ${s.standard || '—'}-${esc(s.division || '')}</span> <span class="cell-sub">#${s.roll_number || '—'}</span></td>
                <td>${esc(s.school_name)}</td>
                <td><div>${esc(s.guardian_name)}</div><div class="cell-sub">${esc(s.guardian_phone)}</div></td>
                <td class="num"><strong>${s.avg_percentage != null ? fmtPct(s.avg_percentage) : '—'}</strong></td>
                <td class="num">${s.attendance_pct != null ? fmtPct(s.attendance_pct) : '—'}</td>
                <td class="num">${s.pending_fees > 0 ? `<span style="color:var(--danger);font-weight:600;">${fmtMoneyFull(s.pending_fees)}</span>` : '<span style="color:var(--success)">Cleared</span>'}</td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    }

    if (res.teachers.length) {
      html += `
        <div class="search-group card">
          <div class="card-header"><h3 class="card-title">Teachers (${fmtNum(c.teachers)} matched)</h3></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Teacher</th><th>Emp ID</th><th>School</th><th>Department</th><th>Qualification</th><th>Subjects</th><th class="num">Classes</th><th class="num">Att. %</th></tr></thead>
            <tbody>${res.teachers.map((t) => `
              <tr class="clickable" data-open-teacher="${t.id}">
                <td><div class="person-cell">${avatarHtml(t.full_name)}<div><div class="cell-primary">${esc(t.full_name)}</div><div class="cell-sub">${esc(t.designation)}</div></div></div></td>
                <td class="num">${esc(t.employee_id)}</td>
                <td>${esc(t.school_name)}</td>
                <td>${esc(t.department)}</td>
                <td>${esc(t.qualification)}</td>
                <td>${esc(t.subjects || '—')}</td>
                <td class="num">${t.assigned_classes_count}</td>
                <td class="num">${t.attendance_pct != null ? fmtPct(t.attendance_pct) : '—'}</td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    }

    if (res.classes.length) {
      html += `
        <div class="search-group card">
          <div class="card-header"><h3 class="card-title">Classes &amp; Standards (${fmtNum(c.classes)} matched)</h3></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Class</th><th>School</th><th>Session</th><th>Class Teacher</th><th>Room</th><th class="num">Students</th><th class="num">Avg %</th><th class="num">Att. %</th></tr></thead>
            <tbody>${res.classes.map((cl) => `
              <tr class="clickable" data-open-class="${cl.id}">
                <td><span class="badge badge-primary">Standard ${cl.standard}-${esc(cl.division)}</span></td>
                <td>${esc(cl.school_name)}</td>
                <td>${esc(cl.session_name)}</td>
                <td>${esc(cl.class_teacher_name || '—')}</td>
                <td>${esc(cl.room_number || '—')}</td>
                <td class="num">${cl.student_count} / ${cl.capacity}</td>
                <td class="num"><strong>${cl.avg_percentage != null ? fmtPct(cl.avg_percentage) : '—'}</strong></td>
                <td class="num">${cl.attendance_pct != null ? fmtPct(cl.attendance_pct) : '—'}</td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    }

    if (res.subjects.length) {
      html += `
        <div class="search-group card">
          <div class="card-header"><h3 class="card-title">Subjects (${fmtNum(c.subjects)} matched)</h3></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Subject</th><th>Code</th><th>Department</th><th>Standards</th><th class="num">Teachers</th><th class="num">Assignments</th><th class="num">Avg %</th></tr></thead>
            <tbody>${res.subjects.map((sub) => `
              <tr>
                <td><span style="display:inline-flex;align-items:center;gap:8px;"><span style="width:9px;height:9px;border-radius:3px;background:${sub.color};"></span><strong>${esc(sub.name)}</strong></span></td>
                <td class="num">${esc(sub.code)}</td>
                <td>${esc(sub.department)}</td>
                <td>Std ${sub.min_standard}–${sub.max_standard}</td>
                <td class="num">${sub.teacher_count}</td>
                <td class="num">${sub.assignment_count}</td>
                <td class="num"><strong>${sub.avg_percentage != null ? fmtPct(sub.avg_percentage) : '—'}</strong></td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    }

    if (res.schools.length) {
      html += `
        <div class="search-group card">
          <div class="card-header"><h3 class="card-title">Schools (${fmtNum(c.schools)} matched)</h3></div>
          <div class="table-wrap"><table>
            <thead><tr><th>School</th><th>Code</th><th>Board</th><th>Principal</th><th class="num">Students</th><th class="num">Teachers</th><th class="num">Avg %</th></tr></thead>
            <tbody>${res.schools.map((s) => `
              <tr class="clickable" data-goto-schools="1">
                <td><div class="cell-primary">${esc(s.name)}</div><div class="cell-sub">${esc(s.city || '')}, ${esc(s.state || '')}</div></td>
                <td class="num">${esc(s.code)}</td>
                <td><span class="badge badge-info">${esc(s.board)}</span></td>
                <td>${esc(s.principal_name || '—')}</td>
                <td class="num">${fmtNum(s.student_count)}</td>
                <td class="num">${fmtNum(s.teacher_count)}</td>
                <td class="num"><strong>${s.avg_percentage != null ? fmtPct(s.avg_percentage) : '—'}</strong></td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    }

    if (res.assignments.length) {
      html += `
        <div class="search-group card">
          <div class="card-header"><h3 class="card-title">Assignments (${fmtNum(c.assignments)} matched)</h3></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Title</th><th>Subject</th><th>Class</th><th>Teacher</th><th>Due Date</th><th class="num">Submitted</th></tr></thead>
            <tbody>${res.assignments.map((a) => `
              <tr>
                <td class="cell-primary">${esc(a.title)}</td>
                <td>${esc(a.subject_name)}</td>
                <td>Std ${a.standard}-${esc(a.division)}</td>
                <td>${esc(a.teacher_name || '—')}</td>
                <td class="num">${esc(a.due_date)}</td>
                <td class="num">${a.submitted_count}/${a.total_count}</td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    }

    if (res.fees.length) {
      html += `
        <div class="search-group card">
          <div class="card-header"><h3 class="card-title">Fee Invoices (${fmtNum(c.fees)} matched)</h3></div>
          <div class="table-wrap"><table>
            <thead><tr><th>Invoice</th><th>Student</th><th>Class</th><th>Term</th><th class="num">Due</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th></tr></thead>
            <tbody>${res.fees.map((f) => `
              <tr class="clickable" data-open-student="${f.student_id}">
                <td class="num cell-primary">${esc(f.invoice_no)}</td>
                <td>${esc(f.student_name)}</td>
                <td>Std ${f.standard}-${esc(f.division)}</td>
                <td>${esc(f.term)}</td>
                <td class="num">${fmtMoneyFull(f.amount_due)}</td>
                <td class="num">${fmtMoneyFull(f.amount_paid)}</td>
                <td class="num"><strong>${fmtMoneyFull(f.balance)}</strong></td>
                <td>${statusBadge(f.status)}</td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    }

    out.innerHTML = html;
    bindTabClicks(out);
    out.querySelectorAll('[data-open-student]').forEach((r) => r.addEventListener('click', () => ctx.openStudentProfile(Number(r.dataset.openStudent), ctx)));
    out.querySelectorAll('[data-open-teacher]').forEach((r) => r.addEventListener('click', () => ctx.openTeacherProfile(Number(r.dataset.openTeacher), ctx)));
    out.querySelectorAll('[data-open-class]').forEach((r) => r.addEventListener('click', () => ctx.openClassDetail(Number(r.dataset.openClass), ctx)));
    out.querySelectorAll('[data-goto-schools]').forEach((r) => r.addEventListener('click', () => ctx.navigate('schools')));
  };

  function bindTabClicks(root) {
    root.querySelectorAll('[data-gs-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        container.querySelector('#gsEntity').value = btn.dataset.gsTab;
        runSearch();
      });
    });
  }

  container.querySelector('#gsRunBtn').addEventListener('click', runSearch);
  ['#gsQ', '#gsStuName', '#gsRoll', '#gsTchName'].forEach((sel) => {
    container.querySelector(sel).addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });
  });
  ['#gsSession', '#gsStd', '#gsDiv', '#gsSubj', '#gsEntity'].forEach((sel) => {
    container.querySelector(sel).addEventListener('change', runSearch);
  });
  container.querySelector('#gsResetBtn').addEventListener('click', () => {
    ctx.state.searchParams = { q: '', entity: 'all', standard: '', division: '', roll_number: '', subject_id: '', student_name: '', teacher_name: '', status: '' };
    renderSearchView(container, ctx);
  });
  container.querySelectorAll('.quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      container.querySelector('#gsQ').value = chip.dataset.chipQ || '';
      container.querySelector('#gsTchName').value = chip.dataset.chipTeacher || '';
      container.querySelector('#gsRoll').value = chip.dataset.chipRoll || '';
      container.querySelector('#gsStd').value = chip.dataset.chipStd || '';
      container.querySelector('#gsDiv').value = '';
      container.querySelector('#gsSubj').value = '';
      container.querySelector('#gsStuName').value = '';
      container.querySelector('#gsEntity').value = 'all';
      runSearch();
    });
  });

  await runSearch();
}
