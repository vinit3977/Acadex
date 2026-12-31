import { apiGet, apiSend, esc, fmtPct, statusBadge, avatarHtml, openDrawer, closeDrawer, openModal, closeModal, toast, downloadExport, debounce } from '../api.js';

const viewState = { search: '', department: '', subject_id: '' };

export async function renderTeachersView(container, ctx) {
  const meta = ctx.state.meta;
  const filters = ctx.getGlobalFilters();
  const teachers = await apiGet('/api/teachers', { ...filters, ...viewState });

  const depts = ['Mathematics', 'Languages', 'Sciences', 'Social Sciences', 'Computer Science', 'Creative Arts'];
  const avgExp = teachers.length ? (teachers.reduce((s, t) => s + Number(t.experience_years || 0), 0) / teachers.length).toFixed(1) : '0';
  const avgAtt = teachers.length ? (teachers.reduce((s, t) => s + Number(t.attendance_pct || 0), 0) / teachers.length).toFixed(1) : '0';
  const hodCount = teachers.filter((t) => t.designation === 'HOD').length;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Teacher Directory &amp; Faculty Records</h1>
        <p class="page-subtitle">Profiles, qualifications, assigned subjects, class workloads, and attendance</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="tcExportBtn">Export CSV</button>
        <button class="btn btn-primary" id="tcAddBtn">+ Add Teacher</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Active Teachers</div><div class="kpi-value">${teachers.length}</div><div class="kpi-foot">${hodCount} Heads of Department</div></div>
      <div class="kpi-card"><div class="kpi-label">Avg Experience</div><div class="kpi-value">${avgExp} yrs</div><div class="kpi-foot">Across all departments</div></div>
      <div class="kpi-card"><div class="kpi-label">Avg Attendance</div><div class="kpi-value">${avgAtt}%</div><div class="kpi-foot">Recent 30 school days</div></div>
    </div>

    <div class="filter-bar">
      <div class="field grow">
        <label>Search</label>
        <input type="text" id="tcSearch" placeholder="Name, Emp ID, qualification, subject…" value="${esc(viewState.search)}" />
      </div>
      <div class="field">
        <label>Department</label>
        <select id="tcDept">
          <option value="">All Departments</option>
          ${depts.map((d) => `<option value="${d}" ${viewState.department === d ? 'selected' : ''}>${d}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>Subject</label>
        <select id="tcSubj">
          <option value="">All Subjects</option>
          ${meta.subjects.map((s) => `<option value="${s.id}" ${String(viewState.subject_id) === String(s.id) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Teacher</th><th>Emp ID</th><th>School</th><th>Department</th><th>Qualification</th><th>Subjects</th><th class="num">Exp</th><th class="num">Classes</th><th class="num">Periods/Wk</th><th class="num">Att. %</th>
          </tr></thead>
          <tbody>
            ${teachers.length ? teachers.map((t) => `
              <tr class="clickable" data-tid="${t.id}">
                <td><div class="person-cell">${avatarHtml(t.full_name)}<div><div class="cell-primary">${esc(t.full_name)}</div><div class="cell-sub">${esc(t.designation)}</div></div></div></td>
                <td class="num">${esc(t.employee_id)}</td>
                <td>${esc(t.school_name)}</td>
                <td><span class="badge badge-neutral">${esc(t.department)}</span></td>
                <td>${esc(t.qualification)}</td>
                <td>${esc(t.subjects || '—')}</td>
                <td class="num">${t.experience_years}y</td>
                <td class="num">${t.classes_count}</td>
                <td class="num">${t.weekly_periods}</td>
                <td class="num"><strong>${t.attendance_pct != null ? fmtPct(t.attendance_pct) : '—'}</strong></td>
              </tr>`).join('') : '<tr><td colspan="10" class="center" style="padding:24px;">No teachers match filters.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const tcSearchInput = container.querySelector('#tcSearch');
  tcSearchInput.addEventListener('input', debounce(async () => {
    viewState.search = tcSearchInput.value;
    const cursorPos = tcSearchInput.selectionStart;
    await renderTeachersView(container, ctx);
    const nextInp = container.querySelector('#tcSearch');
    if (nextInp) {
      nextInp.focus();
      nextInp.setSelectionRange(cursorPos, cursorPos);
    }
  }, 260));
  container.querySelector('#tcDept').addEventListener('change', (e) => { viewState.department = e.target.value; renderTeachersView(container, ctx); });
  container.querySelector('#tcSubj').addEventListener('change', (e) => { viewState.subject_id = e.target.value; renderTeachersView(container, ctx); });
  container.querySelector('#tcExportBtn').addEventListener('click', () => downloadExport('teachers', { ...filters, ...viewState }));
  container.querySelectorAll('tr[data-tid]').forEach((r) => r.addEventListener('click', () => openTeacherProfile(Number(r.dataset.tid), ctx)));

  container.querySelector('#tcAddBtn').addEventListener('click', () => {
    openModal('Add New Teacher', `
      <form id="addTcForm">
        <div class="form-grid">
          <div class="field"><label>First Name *</label><input name="first_name" required /></div>
          <div class="field"><label>Last Name *</label><input name="last_name" required /></div>
          <div class="field"><label>School *</label><select name="school_id">${meta.schools.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Department *</label><select name="department">${depts.map((d) => `<option>${d}</option>`).join('')}</select></div>
          <div class="field"><label>Designation</label><select name="designation"><option>Teacher</option><option>Senior Teacher</option><option>HOD</option></select></div>
          <div class="field"><label>Qualification *</label><input name="qualification" required placeholder="e.g. M.Sc, B.Ed" /></div>
          <div class="field"><label>Specialization</label><input name="specialization" placeholder="e.g. Algebra" /></div>
          <div class="field"><label>Experience (Years)</label><input type="number" name="experience_years" step="0.5" value="4" /></div>
          <div class="field"><label>Phone</label><input name="phone" placeholder="+91 98XXXXXXXX" /></div>
          <div class="field"><label>Email</label><input type="email" name="email" placeholder="teacher@school.edu.in" /></div>
          <div class="field full"><label>Primary Subject</label><select name="primary_subject_id">${meta.subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="cTcBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Add Teacher</button>
        </div>
      </form>
    `);
    document.getElementById('cTcBtn')?.addEventListener('click', closeModal);
    document.getElementById('addTcForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = Object.fromEntries(new FormData(e.target).entries());
      raw.subject_ids = raw.primary_subject_id ? [Number(raw.primary_subject_id)] : [];
      try {
        const res = await apiSend('POST', '/api/teachers', raw);
        closeModal();
        toast(`Teacher added (${res.employee_id})`, 'success');
        renderTeachersView(container, ctx);
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

export async function openTeacherProfile(teacherId, ctx) {
  openDrawer('Loading teacher profile…', '', '<div class="loading-state"><div class="spinner"></div></div>');
  try {
    const d = await apiGet(`/api/teachers/${teacherId}`, ctx.getGlobalFilters());
    const t = d.teacher;
    document.getElementById('drawerTitle').textContent = t.full_name;
    document.getElementById('drawerSubtitle').textContent = `${t.employee_id} · ${t.designation} · ${t.school_name}`;
    const body = document.getElementById('drawerBody');
    body.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;">
        <div style="display:flex;align-items:center;gap:14px;">
          ${avatarHtml(t.full_name, true)}
          <div>
            <div style="font-size:17px;font-weight:700;">${esc(t.full_name)} ${statusBadge(t.status)}</div>
            <div class="cell-sub">${esc(t.qualification)} · ${esc(t.department)} · ${t.experience_years} yrs exp</div>
          </div>
        </div>
        <button class="btn btn-danger-ghost btn-sm" id="delTcBtn">Delete</button>
      </div>

      <div class="profile-kv-grid">
        <div class="profile-kv"><div class="k">Email</div><div class="v" style="font-size:12px;">${esc(t.email || '—')}</div></div>
        <div class="profile-kv"><div class="k">Phone</div><div class="v">${esc(t.phone || '—')}</div></div>
        <div class="profile-kv"><div class="k">Attendance</div><div class="v" style="color:var(--success)">${fmtPct(d.attendance_pct)}</div></div>
        <div class="profile-kv"><div class="k">Specialization</div><div class="v">${esc(t.specialization || '—')}</div></div>
        <div class="profile-kv"><div class="k">Joined</div><div class="v">${esc(t.join_date)}</div></div>
        <div class="profile-kv"><div class="k">Assigned Classes</div><div class="v">${d.assigned_classes.length}</div></div>
      </div>

      <div style="margin-bottom:14px;display:flex;gap:6px;flex-wrap:wrap;">
        ${d.subjects.map((s) => `<span class="badge badge-primary">${esc(s.name)} ${s.is_primary ? '★' : ''}</span>`).join('')}
      </div>

      <div class="card mb-16">
        <div class="card-header"><h4 class="card-title">Assigned Classes &amp; Subject Performance</h4></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Class</th><th>Subject</th><th>Role</th><th class="num">Periods/Wk</th><th class="num">Students</th><th class="num">Class Avg %</th></tr></thead>
          <tbody>${d.assigned_classes.length ? d.assigned_classes.map((ac) => `
            <tr class="clickable" data-cid="${ac.class_id}">
              <td><strong>Std ${ac.standard}-${esc(ac.division)}</strong></td>
              <td>${esc(ac.subject_name)}</td>
              <td>${ac.is_class_teacher ? '<span class="badge badge-success">Class Teacher</span>' : 'Subject'}</td>
              <td class="num">${ac.periods_per_week}</td>
              <td class="num">${ac.student_count}</td>
              <td class="num"><strong>${ac.class_subject_avg != null ? fmtPct(ac.class_subject_avg) : '—'}</strong></td>
            </tr>`).join('') : '<tr><td colspan="6" class="center">No classes assigned.</td></tr>'}</tbody>
        </table></div>
      </div>

      <div class="card">
        <div class="card-header"><h4 class="card-title">Assignments Created (${d.assignments.length})</h4></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Title</th><th>Class</th><th>Subject</th><th>Due</th><th>Status</th></tr></thead>
          <tbody>${d.assignments.length ? d.assignments.map((a) => `
            <tr><td class="cell-primary">${esc(a.title)}</td><td>Std ${a.standard}-${esc(a.division)}</td><td>${esc(a.subject_name)}</td><td class="num">${esc(a.due_date)}</td><td>${statusBadge(a.status)}</td></tr>`).join('') : '<tr><td colspan="5" class="center">No assignments yet.</td></tr>'}</tbody>
        </table></div>
      </div>
    `;
    body.querySelectorAll('tr[data-cid]').forEach((r) => r.addEventListener('click', () => ctx.openClassDetail(Number(r.dataset.cid), ctx)));
    body.querySelector('#delTcBtn')?.addEventListener('click', async () => {
      if (!confirm(`Delete teacher ${t.full_name}?`)) return;
      try {
        await apiSend('DELETE', `/api/teachers/${t.id}`);
        closeDrawer();
        toast('Teacher deleted', 'success');
        ctx.refresh();
      } catch (err) { toast(err.message, 'error'); }
    });
  } catch (err) {
    document.getElementById('drawerBody').innerHTML = `<div style="color:var(--danger)">${esc(err.message)}</div>`;
  }
}
