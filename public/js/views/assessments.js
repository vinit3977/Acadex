import { apiGet, esc, fmtNum } from '../api.js';
import { renderAcademicsView } from './academics.js';

let activeTab = 'schedule';

export async function renderAssessmentsView(container, ctx) {
  const filters = ctx.getGlobalFilters();
  const [exams, assignments] = await Promise.all([
    apiGet('/api/academics/exams', filters),
    apiGet('/api/academics/assignments', filters),
  ]);

  const totalResults = exams.reduce((s, e) => s + Number(e.result_count || 0), 0);
  const totalAssign = assignments.length;
  const activeAssign = assignments.filter((a) => a.status === 'Active').length;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Assessments &amp; Exams</h1>
        <p class="page-subtitle">Manage examination cycles, assessment weights, marks entry, and assignment grading</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="asOpenGradesBtn">Open Report Cards</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Exam Cycles</div><div class="kpi-value">${exams.length}</div><div class="kpi-foot">Scheduled for selected session</div></div>
      <div class="kpi-card"><div class="kpi-label">Recorded Scores</div><div class="kpi-value">${fmtNum(totalResults)}</div><div class="kpi-foot">Subject-wise exam entries</div></div>
      <div class="kpi-card"><div class="kpi-label">Active Assignments</div><div class="kpi-value">${activeAssign}</div><div class="kpi-foot">${totalAssign} total published</div></div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${activeTab === 'schedule' ? 'active' : ''}" data-as-tab="schedule">Exam Schedule &amp; Weights</button>
      <button class="tab-btn ${activeTab === 'marks' ? 'active' : ''}" data-as-tab="marks">Marks Entry Editor</button>
      <button class="tab-btn ${activeTab === 'assignments' ? 'active' : ''}" data-as-tab="assignments">Assignments &amp; Grading</button>
    </div>

    <div id="asBody"></div>
  `;

  container.querySelector('#asOpenGradesBtn')?.addEventListener('click', () => ctx.navigate('academics'));
  container.querySelectorAll('[data-as-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTab = b.dataset.asTab;
      renderAssessmentsView(container, ctx);
    });
  });

  const body = container.querySelector('#asBody');
  if (activeTab === 'schedule') {
    body.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Examination Schedule</h3>
            <div class="card-subtitle">Term breakdown, passing criteria, and weightage distribution</div>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Exam Name</th><th>Code</th><th>Session</th><th>Term</th><th>Date</th><th class="num">Weightage</th><th class="num">Max / Pass</th><th class="num">Results Logged</th></tr></thead>
            <tbody>
              ${exams.map((ex) => `
                <tr>
                  <td class="cell-primary">${esc(ex.name)}</td>
                  <td class="num"><span class="badge badge-neutral">${esc(ex.code)}</span></td>
                  <td>${esc(ex.session_name)}</td>
                  <td>${esc(ex.term)}</td>
                  <td class="num">${esc(ex.exam_date)}</td>
                  <td class="num"><strong>${ex.weightage}%</strong></td>
                  <td class="num">${ex.max_marks} / ${ex.pass_marks}</td>
                  <td class="num">${fmtNum(ex.result_count)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    // Reuse the polished marks editor / assignments tabs directly inside Assessments
    await renderAcademicsView(body, ctx, { forcedTab: activeTab, embedded: true });
  }
}
