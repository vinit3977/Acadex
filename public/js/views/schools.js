import { apiGet, apiSend, esc, fmtNum, fmtMoney, fmtPct, statusBadge, avatarHtml, openDrawer, openModal, closeModal, toast } from '../api.js';

export async function renderSchoolsView(container, ctx) {
  const filters = ctx.getGlobalFilters();
  const [schools, classes] = await Promise.all([
    apiGet('/api/schools', filters),
    apiGet('/api/classes', filters),
  ]);
  const meta = ctx.state.meta;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Schools, Sessions &amp; Classes</h1>
        <p class="page-subtitle">Manage campus profiles, academic sessions, enrollment records, and Standards 1–10 division matrix</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="addSessBtn">+ Add Session</button>
        <button class="btn btn-primary" id="addSchBtn">+ Add School</button>
      </div>
    </div>

    <div class="grid-2">
      ${schools.map((s) => {
        const feeRate = s.fee_due > 0 ? ((s.fee_paid * 100) / s.fee_due).toFixed(1) : '0.0';
        return `
        <div class="card card-pad">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;">
                <h3 style="margin:0;font-size:17px;">${esc(s.name)}</h3>
                <span class="badge badge-info">${esc(s.board)}</span>
                ${statusBadge(s.status)}
              </div>
              <div class="cell-sub" style="margin-top:3px;">${esc(s.code)} · Est. ${s.established_year || '—'} · Principal: <strong>${esc(s.principal_name || '—')}</strong></div>
              <div class="cell-sub">${esc(s.address || '')}, ${esc(s.city || '')}, ${esc(s.state || '')} · ${esc(s.phone || '')}</div>
            </div>
          </div>
          <div class="profile-kv-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:0;">
            <div class="profile-kv"><div class="k">Students</div><div class="v">${fmtNum(s.student_count)}</div></div>
            <div class="profile-kv"><div class="k">Teachers</div><div class="v">${fmtNum(s.teacher_count)}</div></div>
            <div class="profile-kv"><div class="k">Avg Score</div><div class="v" style="color:var(--primary)">${fmtPct(s.avg_pct)}</div></div>
            <div class="profile-kv"><div class="k">Fee Rate</div><div class="v" style="color:var(--success)">${feeRate}%</div></div>
          </div>
        </div>`;
      }).join('')}
    </div>

    <div class="card mb-16">
      <div class="card-header">
        <div>
          <h3 class="card-title">Academic Sessions</h3>
          <div class="card-subtitle">Active and historical school years tracked in the database</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Session Name</th><th>Start Date</th><th>End Date</th><th>Status</th></tr></thead>
          <tbody>
            ${meta.sessions.map((ac) => `
              <tr>
                <td class="cell-primary">${esc(ac.name)} ${ac.is_active ? '<span class="badge badge-primary">Current Active</span>' : ''}</td>
                <td class="num">${esc(ac.start_date)}</td>
                <td class="num">${esc(ac.end_date)}</td>
                <td>${statusBadge(ac.status)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Standards 1–10 &amp; Divisions Matrix (${classes.length} Classes)</h3>
          <div class="card-subtitle">Click any class tile to inspect enrolled students, class teacher, and subject mappings</div>
        </div>
      </div>
      <div class="card-pad">
        ${classes.length ? `
          <div class="class-grid">
            ${classes.map((c) => `
              <div class="class-tile" data-cid="${c.id}">
                <div class="class-tile-head">
                  <div class="class-tile-title">Std ${c.standard} - ${esc(c.division)}</div>
                  <span class="badge badge-neutral">${esc(c.room_number || '—')}</span>
                </div>
                <div class="cell-sub">${esc(c.school_name)} · ${esc(c.session_name)}</div>
                <div style="font-size:12px;color:var(--text-secondary);">Class Teacher: <strong>${esc(c.class_teacher_name || 'Unassigned')}</strong></div>
                <div class="class-tile-stats">
                  <div><div class="ct-stat-val">${c.student_count}/${c.capacity}</div><div class="ct-stat-lbl">Students</div></div>
                  <div><div class="ct-stat-val" style="color:var(--primary)">${fmtPct(c.avg_pct)}</div><div class="ct-stat-lbl">Avg %</div></div>
                  <div><div class="ct-stat-val" style="color:var(--success)">${fmtPct(c.attendance_pct)}</div><div class="ct-stat-lbl">Att. %</div></div>
                </div>
              </div>`).join('')}
          </div>
        ` : '<div class="empty-state">No classes found for this selection.</div>'}
      </div>
    </div>
  `;

  container.querySelectorAll('.class-tile').forEach((tile) => {
    tile.addEventListener('click', () => openClassDetail(Number(tile.dataset.cid), ctx));
  });

  container.querySelector('#addSchBtn')?.addEventListener('click', () => {
    openModal('Add New School', `
      <form id="addSchForm">
        <div class="form-grid">
          <div class="field full"><label>School Name *</label><input name="name" required placeholder="e.g. Horizon Global School" /></div>
          <div class="field"><label>School Code *</label><input name="code" required placeholder="e.g. HGS-EAST" /></div>
          <div class="field"><label>Board</label><select name="board"><option>CBSE</option><option>ICSE</option><option>State Board</option><option>IB</option></select></div>
          <div class="field"><label>Principal Name</label><input name="principal_name" placeholder="Dr. / Mr. / Ms." /></div>
          <div class="field"><label>Established Year</label><input type="number" name="established_year" value="2020" /></div>
          <div class="field"><label>City</label><input name="city" value="Pune" /></div>
          <div class="field"><label>State</label><input name="state" value="Maharashtra" /></div>
          <div class="field"><label>Phone</label><input name="phone" placeholder="+91 20 ..." /></div>
          <div class="field"><label>Email</label><input type="email" name="email" placeholder="office@school.edu.in" /></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="cSchBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Create School</button>
        </div>
      </form>
    `);
    document.getElementById('cSchBtn')?.addEventListener('click', closeModal);
    document.getElementById('addSchForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiSend('POST', '/api/schools', Object.fromEntries(new FormData(e.target).entries()));
        ctx.state.meta = await apiGet('/api/meta');
        closeModal();
        toast('School created successfully', 'success');
        renderSchoolsView(container, ctx);
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelector('#addSessBtn')?.addEventListener('click', () => {
    openModal('Add Academic Session', `
      <form id="addSessForm">
        <div class="form-grid">
          <div class="field full"><label>Session Name *</label><input name="name" required placeholder="e.g. 2027-28" /></div>
          <div class="field"><label>Start Date *</label><input type="date" name="start_date" required value="2027-06-01" /></div>
          <div class="field"><label>End Date *</label><input type="date" name="end_date" required value="2028-04-20" /></div>
          <div class="field full"><label>Status</label><select name="status"><option>Planned</option><option>Active</option><option>Completed</option></select></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="cSessBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Add Session</button>
        </div>
      </form>
    `);
    document.getElementById('cSessBtn')?.addEventListener('click', closeModal);
    document.getElementById('addSessForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiSend('POST', '/api/sessions', Object.fromEntries(new FormData(e.target).entries()));
        ctx.state.meta = await apiGet('/api/meta');
        closeModal();
        toast('Academic session added', 'success');
        renderSchoolsView(container, ctx);
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

export async function openClassDetail(classId, ctx) {
  openDrawer('Loading class details…', '', '<div class="loading-state"><div class="spinner"></div></div>');
  try {
    const d = await apiGet(`/api/classes/${classId}`);
    const c = d.class_info;
    document.getElementById('drawerTitle').textContent = `Standard ${c.standard} - Division ${c.division}`;
    document.getElementById('drawerSubtitle').textContent = `${c.school_name} · ${c.session_name} · Room ${c.room_number || '—'}`;
    const body = document.getElementById('drawerBody');
    body.innerHTML = `
      <div class="profile-kv-grid">
        <div class="profile-kv"><div class="k">Class Teacher</div><div class="v">${esc(c.class_teacher_name || '—')}</div></div>
        <div class="profile-kv"><div class="k">Enrolled</div><div class="v">${d.students.length} / ${c.capacity}</div></div>
        <div class="profile-kv"><div class="k">Subjects</div><div class="v">${d.subjects.length}</div></div>
      </div>

      <div class="card mb-16">
        <div class="card-header"><h4 class="card-title">Curriculum &amp; Subject Teachers</h4></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Subject</th><th>Teacher</th><th class="num">Periods/Wk</th><th class="num">Class Avg %</th></tr></thead>
          <tbody>${d.subjects.map((sub) => `
            <tr>
              <td><span style="display:inline-flex;align-items:center;gap:7px;"><span style="width:8px;height:8px;border-radius:3px;background:${sub.color};"></span><strong>${esc(sub.subject_name)}</strong></span></td>
              <td>${esc(sub.teacher_name || 'Unassigned')}</td>
              <td class="num">${sub.periods_per_week}</td>
              <td class="num"><strong>${sub.avg_pct != null ? fmtPct(sub.avg_pct) : '—'}</strong></td>
            </tr>`).join('')}</tbody>
        </table></div>
      </div>

      <div class="card">
        <div class="card-header"><h4 class="card-title">Student Roster (${d.students.length})</h4></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Roll</th><th>Student</th><th>Admission No</th><th>House</th><th class="num">Avg %</th><th class="num">Att. %</th></tr></thead>
          <tbody>${d.students.map((st) => `
            <tr class="clickable" data-sid="${st.id}">
              <td class="num"><strong>#${st.roll_number}</strong></td>
              <td><div class="person-cell">${avatarHtml(st.full_name)}<span>${esc(st.full_name)}</span></div></td>
              <td class="num">${esc(st.admission_no)}</td>
              <td>${esc(st.house || '—')}</td>
              <td class="num"><strong>${st.avg_pct != null ? fmtPct(st.avg_pct) : '—'}</strong></td>
              <td class="num">${st.attendance_pct != null ? fmtPct(st.attendance_pct) : '—'}</td>
            </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
    body.querySelectorAll('tr[data-sid]').forEach((r) => {
      r.addEventListener('click', () => ctx.openStudentProfile(Number(r.dataset.sid), ctx));
    });
  } catch (err) {
    document.getElementById('drawerBody').innerHTML = `<div style="color:var(--danger)">${esc(err.message)}</div>`;
  }
}
