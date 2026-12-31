import { apiGet, apiSend, esc, fmtPct, gradeBadge, statusBadge, openModal, closeModal, toast } from '../api.js';

let activeTab = 'marks';

export async function renderAcademicsView(container, ctx, opts = {}) {
  if (opts.embedded && opts.forcedTab) {
    if (opts.forcedTab === 'marks') return renderMarksTab(container, ctx);
    if (opts.forcedTab === 'assignments') return renderAssignmentsTab(container, ctx);
    return renderReportCardTab(container, ctx);
  }

  if (ctx.state.reportCardStudentId) {
    activeTab = 'report-card';
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Academics &amp; Grades</h1>
        <p class="page-subtitle">Subject-wise gradebooks, printable official report cards, and coursework grading</p>
      </div>
    </div>

    <div class="tabs no-print">
      <button class="tab-btn ${activeTab === 'marks' ? 'active' : ''}" data-ac-tab="marks">Gradebook &amp; Marks</button>
      <button class="tab-btn ${activeTab === 'report-card' ? 'active' : ''}" data-ac-tab="report-card">Report Cards</button>
      <button class="tab-btn ${activeTab === 'assignments' ? 'active' : ''}" data-ac-tab="assignments">Assignments</button>
    </div>

    <div id="acBody"></div>
  `;

  container.querySelectorAll('[data-ac-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTab = b.dataset.acTab;
      if (activeTab !== 'report-card') ctx.state.reportCardStudentId = null;
      renderAcademicsView(container, ctx);
    });
  });

  const body = container.querySelector('#acBody');
  if (activeTab === 'marks') await renderMarksTab(body, ctx);
  else if (activeTab === 'report-card') await renderReportCardTab(body, ctx);
  else await renderAssignmentsTab(body, ctx);
}

function calcGradeClient(pct) {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
}

async function renderMarksTab(body, ctx) {
  const filters = ctx.getGlobalFilters();
  const meta = ctx.state.meta;
  const exams = await apiGet('/api/academics/exams', filters);
  const selectedExam = exams[exams.length - 1]?.id || '';

  body.innerHTML = `
    <div class="filter-bar">
      <div class="field grow">
        <label>Examination</label>
        <select id="mkExam">${exams.map((e) => `<option value="${e.id}" ${e.id === selectedExam ? 'selected' : ''}>${esc(e.name)} (${esc(e.session_name)}) — Max ${e.max_marks}</option>`).join('')}</select>
      </div>
      <div class="field">
        <label>Standard</label>
        <select id="mkStd">${meta.standards.map((n) => `<option value="${n}" ${n === 10 ? 'selected' : ''}>Standard ${n}</option>`).join('')}</select>
      </div>
      <div class="field">
        <label>Division</label>
        <select id="mkDiv">${meta.divisions.map((d) => `<option value="${d}">${d}</option>`).join('')}</select>
      </div>
      <div class="field">
        <label>Subject</label>
        <select id="mkSubj"><option value="">All Subjects</option>${meta.subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
      </div>
      <span id="mkUnsavedPill" class="unsaved-pill hidden">Unsaved edits</span>
      <button class="btn btn-primary" id="mkSaveAllBtn" style="height:35px;">Save Marks</button>
    </div>
    <div class="card"><div id="mkTable"><div class="loading-state"><div class="spinner"></div></div></div></div>
  `;

  let currentRows = [];
  const unsavedPill = body.querySelector('#mkUnsavedPill');

  async function loadResults() {
    unsavedPill.classList.add('hidden');
    const params = {
      ...filters,
      exam_id: body.querySelector('#mkExam').value,
      standard: body.querySelector('#mkStd').value,
      division: body.querySelector('#mkDiv').value,
      subject_id: body.querySelector('#mkSubj').value,
    };
    currentRows = await apiGet('/api/academics/results', params);
    const wrap = body.querySelector('#mkTable');
    if (!currentRows.length) {
      wrap.innerHTML = `<div class="empty-state">No marks recorded for this selection.</div>`;
      return;
    }
    wrap.innerHTML = `
      <div class="table-wrap table-scroll"><table>
        <thead><tr><th>Roll</th><th>Student</th><th>Subject</th><th class="num">Marks Obtained</th><th class="num">Max</th><th class="num">%</th><th>Grade</th><th>Remarks</th></tr></thead>
        <tbody>
          ${currentRows.map((r, i) => `
            <tr>
              <td class="num"><strong>#${r.roll_number}</strong></td>
              <td><div class="cell-primary">${esc(r.student_name)}</div><div class="cell-sub">${esc(r.admission_no)}</div></td>
              <td>${esc(r.subject_name)}</td>
              <td class="num"><input class="mark-input" type="number" step="0.5" min="0" max="${r.max_marks}" data-idx="${i}" data-orig="${r.marks_obtained}" value="${r.marks_obtained}" /></td>
              <td class="num">${r.max_marks}</td>
              <td class="num" id="mkPct_${i}"><strong>${fmtPct(r.percentage)}</strong></td>
              <td id="mkGrd_${i}">${gradeBadge(r.grade)}</td>
              <td class="cell-sub">${esc(r.remarks || '')}</td>
            </tr>`).join('')}
        </tbody>
      </table></div>
    `;
    wrap.querySelectorAll('.mark-input').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.idx);
        const r = currentRows[idx];
        const val = Number(inp.value);
        const invalid = inp.value === '' || Number.isNaN(val) || val < 0 || val > r.max_marks;
        inp.classList.toggle('is-invalid', invalid);
        inp.classList.toggle('is-dirty', !invalid && String(val) !== inp.dataset.orig);
        if (!invalid) {
          const pct = (val / r.max_marks) * 100;
          const pctCell = body.querySelector(`#mkPct_${idx}`);
          const grdCell = body.querySelector(`#mkGrd_${idx}`);
          if (pctCell) pctCell.innerHTML = `<strong>${fmtPct(pct)}</strong>`;
          if (grdCell) grdCell.innerHTML = gradeBadge(calcGradeClient(pct));
        }
        const anyDirty = wrap.querySelector('.mark-input.is-dirty, .mark-input.is-invalid');
        unsavedPill.classList.toggle('hidden', !anyDirty);
      });
    });
  }

  ['#mkExam', '#mkStd', '#mkDiv', '#mkSubj'].forEach((s) => body.querySelector(s).addEventListener('change', loadResults));
  body.querySelector('#mkSaveAllBtn').addEventListener('click', async () => {
    const inputs = [...body.querySelectorAll('.mark-input')];
    if (inputs.some((i) => i.classList.contains('is-invalid'))) {
      toast('Fix highlighted marks (must be between 0 and max marks)', 'error');
      return;
    }
    const entries = inputs.map((inp) => {
      const r = currentRows[Number(inp.dataset.idx)];
      return {
        exam_id: r.exam_id,
        enrollment_id: r.enrollment_id,
        student_id: r.student_id,
        subject_id: r.subject_id,
        marks_obtained: Number(inp.value),
        max_marks: r.max_marks,
        pass_marks: r.pass_marks,
        remarks: r.remarks || '',
      };
    });
    if (!entries.length) return;
    try {
      const res = await apiSend('POST', '/api/academics/results', { entries });
      toast(`Saved ${res.updated} mark entries to database`, 'success');
      loadResults();
    } catch (err) { toast(err.message, 'error'); }
  });

  await loadResults();
}

async function renderReportCardTab(body, ctx) {
  const filters = ctx.getGlobalFilters();
  const meta = ctx.state.meta;
  const initialTargetId = ctx.state.reportCardStudentId || null;
  ctx.state.reportCardStudentId = null;

  // Determine initial class filter if coming from a specific student profile
  let initStd = '';
  let initDiv = '';
  if (initialTargetId) {
    try {
      const detail = await apiGet(`/api/students/${initialTargetId}`, filters);
      if (detail.active_enrollment) {
        initStd = String(detail.active_enrollment.standard);
        initDiv = detail.active_enrollment.division;
      }
    } catch { /* fallback to all */ }
  }

  body.innerHTML = `
    <div class="filter-bar no-print">
      <div class="field">
        <label>Standard</label>
        <select id="rcStd">
          <option value="">All (1–10)</option>
          ${meta.standards.map((n) => `<option value="${n}" ${initStd === String(n) ? 'selected' : ''}>Std ${n}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>Division</label>
        <select id="rcDiv">
          <option value="">All</option>
          ${meta.divisions.map((d) => `<option value="${d}" ${initDiv === d ? 'selected' : ''}>${d}</option>`).join('')}
        </select>
      </div>
      <div class="field grow">
        <label>Select Student (<span id="rcStuCount">0</span>)</label>
        <select id="rcStudent"></select>
      </div>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-secondary" id="rcPrevBtn" style="height:35px;" title="Previous Student">←</button>
        <button class="btn btn-secondary" id="rcNextBtn" style="height:35px;" title="Next Student">→</button>
      </div>
      <button class="btn btn-primary" id="rcPrintBtn" style="height:35px;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
        Print Report Card
      </button>
    </div>
    <div id="rcSheet"><div class="loading-state"><div class="spinner"></div></div></div>
  `;

  let studentsList = [];

  async function populateStudents(selectId = null) {
    const res = await apiGet('/api/students', {
      ...filters,
      standard: body.querySelector('#rcStd').value,
      division: body.querySelector('#rcDiv').value,
      page: 1,
      page_size: 100,
    });
    studentsList = res.data;
    const sel = body.querySelector('#rcStudent');
    body.querySelector('#rcStuCount').textContent = `${res.pagination.total}${res.pagination.total > 100 ? ' — filter by Std' : ''}`;
    if (!studentsList.length) {
      sel.innerHTML = '<option value="">No students found</option>';
      body.querySelector('#rcSheet').innerHTML = '<div class="card card-pad"><div class="empty-state">No students match the selected class.</div></div>';
      return;
    }
    const chosen = selectId && studentsList.some((s) => Number(s.id) === Number(selectId)) ? selectId : studentsList[0].id;
    sel.innerHTML = studentsList.map((s) => `<option value="${s.id}" ${Number(s.id) === Number(chosen) ? 'selected' : ''}>Std ${s.standard}-${s.division} #${s.roll_number} — ${esc(s.full_name)} (${esc(s.admission_no)})</option>`).join('');
    await loadCard(chosen);
  }

  function stepStudent(delta) {
    const sel = body.querySelector('#rcStudent');
    const idx = studentsList.findIndex((s) => String(s.id) === sel.value);
    if (idx === -1) return;
    const next = studentsList[idx + delta];
    if (!next) return;
    sel.value = String(next.id);
    loadCard(next.id);
  }

  async function loadCard(sid) {
    if (!sid) return;
    const rc = await apiGet(`/api/academics/report-card/${sid}`, filters);
    const st = rc.student;
    const en = rc.enrollment;
    body.querySelector('#rcSheet').innerHTML = `
      <div class="report-card-sheet">
        <div class="rc-header">
          <div>
            <div class="rc-school">${esc(st.school_name)}</div>
            <div style="font-size:12.5px;color:#475569;">${esc(st.board)} Affiliated · Academic Performance Report Card · Session <strong>${esc(en.session_name)}</strong></div>
          </div>
          <div style="text-align:right;">
            <div>${statusBadge(rc.totals.result_status)}</div>
            <div style="font-size:11px;color:#64748b;margin-top:4px;">Generated 2026-12-30</div>
          </div>
        </div>

        <div class="rc-meta-grid">
          <div><div class="rc-meta-label">Student Name</div><div class="rc-meta-val">${esc(st.full_name)}</div></div>
          <div><div class="rc-meta-label">Admission No</div><div class="rc-meta-val">${esc(st.admission_no)}</div></div>
          <div><div class="rc-meta-label">Standard &amp; Division</div><div class="rc-meta-val">Std ${en.standard} - ${esc(en.division)} (Roll #${en.roll_number})</div></div>
          <div><div class="rc-meta-label">Class Teacher</div><div class="rc-meta-val">${esc(en.class_teacher_name || '—')}</div></div>
          <div><div class="rc-meta-label">Date of Birth</div><div class="rc-meta-val">${esc(st.dob)}</div></div>
          <div><div class="rc-meta-label">Guardian</div><div class="rc-meta-val">${esc(st.guardian_name)}</div></div>
          <div><div class="rc-meta-label">House</div><div class="rc-meta-val">${esc(st.house || '—')}</div></div>
          <div><div class="rc-meta-label">Attendance</div><div class="rc-meta-val">${rc.attendance.present + rc.attendance.late}/${rc.attendance.total} days (${fmtPct(rc.attendance.pct)})</div></div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Subject</th>
              ${rc.exams.map((ex) => `<th class="num">${esc(ex.code.split('-')[0])}<div style="font-size:9px;font-weight:500;">/${ex.max_marks}</div></th>`).join('')}
              <th class="num">Total</th>
              <th class="num">%</th>
              <th class="num">Class Avg</th>
              <th class="center">Grade</th>
            </tr>
          </thead>
          <tbody>
            ${rc.rows.map((r) => `
              <tr>
                <td><strong>${esc(r.subject.name)}</strong></td>
                ${rc.exams.map((ex) => {
                  const sc = r.scores[ex.id];
                  return `<td class="num">${sc ? `${sc.obtained}` : '—'}</td>`;
                }).join('')}
                <td class="num"><strong>${r.total_obtained}</strong> / ${r.total_max}</td>
                <td class="num"><strong>${fmtPct(r.percentage)}</strong></td>
                <td class="num cell-sub">${fmtPct(r.class_avg)}</td>
                <td class="center">${gradeBadge(r.grade)}</td>
              </tr>`).join('')}
          </tbody>
        </table>

        <div class="rc-summary-strip">
          <div class="rc-stat"><div class="rc-stat-val">${rc.totals.obtained} / ${rc.totals.max}</div><div class="rc-stat-lbl">Grand Total</div></div>
          <div class="rc-stat"><div class="rc-stat-val" style="color:var(--primary)">${fmtPct(rc.totals.percentage)}</div><div class="rc-stat-lbl">Aggregate %</div></div>
          <div class="rc-stat"><div class="rc-stat-val">${gradeBadge(rc.totals.grade)}</div><div class="rc-stat-lbl">Overall Grade</div></div>
          <div class="rc-stat"><div class="rc-stat-val">${rc.totals.class_rank ? `#${rc.totals.class_rank} / ${rc.totals.class_size}` : '—'}</div><div class="rc-stat-lbl">Class Rank</div></div>
        </div>

        <div style="display:flex;justify-content:space-between;margin-top:34px;padding-top:14px;font-size:12px;color:#475569;">
          <div style="border-top:1px solid #94a3b8;padding-top:4px;min-width:160px;text-align:center;">Class Teacher Signature</div>
          <div style="border-top:1px solid #94a3b8;padding-top:4px;min-width:160px;text-align:center;">Principal Signature</div>
          <div style="border-top:1px solid #94a3b8;padding-top:4px;min-width:160px;text-align:center;">Parent / Guardian</div>
        </div>
      </div>
    `;
  }

  body.querySelector('#rcStd').addEventListener('change', () => populateStudents());
  body.querySelector('#rcDiv').addEventListener('change', () => populateStudents());
  body.querySelector('#rcStudent').addEventListener('change', (e) => loadCard(e.target.value));
  body.querySelector('#rcPrevBtn').addEventListener('click', () => stepStudent(-1));
  body.querySelector('#rcNextBtn').addEventListener('click', () => stepStudent(1));
  body.querySelector('#rcPrintBtn').addEventListener('click', () => window.print());
  await populateStudents(initialTargetId);
}

async function renderAssignmentsTab(body, ctx) {
  const filters = ctx.getGlobalFilters();
  const [assignments, classes] = await Promise.all([
    apiGet('/api/academics/assignments', filters),
    apiGet('/api/classes', filters),
  ]);
  const meta = ctx.state.meta;

  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn btn-primary" id="newAssignBtn">+ Create Assignment</button>
    </div>
    <div class="card">
      <div class="table-wrap"><table>
        <thead><tr><th>Assignment Title</th><th>Class</th><th>Subject</th><th>Teacher</th><th>Due Date</th><th class="num">Submitted</th><th class="num">Avg Score</th><th>Status</th><th></th></tr></thead>
        <tbody>
          ${assignments.map((a) => `
            <tr>
              <td class="cell-primary">${esc(a.title)}</td>
              <td><span class="badge badge-primary">Std ${a.standard}-${esc(a.division)}</span></td>
              <td>${esc(a.subject_name)}</td>
              <td>${esc(a.teacher_name || '—')}</td>
              <td class="num">${esc(a.due_date)}</td>
              <td class="num">${a.submitted_count} / ${a.total_students}</td>
              <td class="num">${a.avg_score != null ? `<strong>${a.avg_score}</strong>/${a.max_score}` : '—'}</td>
              <td>${statusBadge(a.status)}</td>
              <td><button class="btn btn-secondary btn-xs" data-grade-aid="${a.id}">Grade</button></td>
            </tr>`).join('')}
        </tbody>
      </table></div>
    </div>
  `;

  body.querySelectorAll('[data-grade-aid]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const aid = Number(btn.dataset.gradeAid);
      const data = await apiGet(`/api/academics/assignments/${aid}/submissions`);
      openModal(`Grade: ${data.assignment.title}`, `
        <div class="cell-sub" style="margin-bottom:12px;">${esc(data.assignment.subject_name)} · Std ${data.assignment.standard}-${esc(data.assignment.division)} · Max ${data.assignment.max_score} pts</div>
        <div class="table-wrap" style="max-height:420px;overflow-y:auto;"><table>
          <thead><tr><th>Roll</th><th>Student</th><th>Status</th><th class="num">Score</th><th>Save</th></tr></thead>
          <tbody>${data.submissions.map((s) => `
            <tr>
              <td class="num">#${s.roll_number}</td>
              <td class="cell-primary">${esc(s.student_name)}</td>
              <td><select class="sub-status" data-id="${s.id}" style="height:28px;border:1px solid var(--border);border-radius:6px;">
                ${['Pending', 'Submitted', 'Late', 'Graded'].map((st) => `<option ${s.status === st ? 'selected' : ''}>${st}</option>`).join('')}
              </select></td>
              <td class="num"><input class="mark-input sub-score" data-id="${s.id}" type="number" min="0" max="${data.assignment.max_score}" value="${s.score ?? ''}" /></td>
              <td><button class="btn btn-primary btn-xs sub-save" data-id="${s.id}">Save</button></td>
            </tr>`).join('')}</tbody>
        </table></div>
      `, '720px');
      document.querySelectorAll('.sub-save').forEach((sb) => {
        sb.addEventListener('click', async () => {
          const sid = sb.dataset.id;
          const status = document.querySelector(`.sub-status[data-id="${sid}"]`).value;
          const score = document.querySelector(`.sub-score[data-id="${sid}"]`).value;
          try {
            await apiSend('PUT', `/api/academics/submissions/${sid}`, { status, score: score === '' ? null : Number(score) });
            toast('Submission saved', 'success');
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    });
  });

  body.querySelector('#newAssignBtn')?.addEventListener('click', () => {
    openModal('Create Assignment', `
      <form id="newAssignForm">
        <div class="form-grid">
          <div class="field full"><label>Assignment Title *</label><input name="title" required placeholder="e.g. Trigonometry Practice Sheet" /></div>
          <div class="field"><label>Class *</label><select name="class_id">${classes.map((c) => `<option value="${c.id}">Std ${c.standard}-${c.division} (${esc(c.school_name)})</option>`).join('')}</select></div>
          <div class="field"><label>Subject *</label><select name="subject_id">${meta.subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Due Date *</label><input type="date" name="due_date" required value="2027-01-12" /></div>
          <div class="field"><label>Max Score</label><input type="number" name="max_score" value="20" /></div>
          <div class="field full"><label>Description</label><textarea name="description" rows="3" placeholder="Instructions for students…"></textarea></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="cAssignBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Publish Assignment</button>
        </div>
      </form>
    `);
    document.getElementById('cAssignBtn')?.addEventListener('click', closeModal);
    document.getElementById('newAssignForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiSend('POST', '/api/academics/assignments', Object.fromEntries(new FormData(e.target).entries()));
        closeModal();
        toast('Assignment published to class', 'success');
        renderAssignmentsTab(body, ctx);
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}
