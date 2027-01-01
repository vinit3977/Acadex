import { apiGet, esc, fmtNum, fmtMoney, fmtPct, statusBadge, avatarHtml, closeDrawer, closeModal, debounce, downloadExport, toast } from './api.js';
import { renderBarChart, renderLineChart, renderDonutChart, renderHorizontalBars } from './charts.js';
import { renderSearchView } from './views/search.js';
import { renderAnalyticsView } from './views/analytics.js';
import { renderStudentsView, openStudentProfile } from './views/students.js';
import { renderSchoolsView, openClassDetail } from './views/schools.js';
import { renderTeachersView, openTeacherProfile } from './views/teachers.js';
import { renderAcademicsView } from './views/academics.js';
import { renderAssessmentsView } from './views/assessments.js';
import { renderAttendanceView } from './views/attendance.js';
import { renderFeesView } from './views/fees.js';
import { renderReportsView } from './views/reports.js';
import { renderUsersView } from './views/users.js';
import { renderSettingsView } from './views/settings.js';
import { initAssistant } from './assistant.js';

const ROLE_PERSONAS = {
  superintendent: {
    id: 'superintendent',
    name: 'Dr. Eleanor Brooks',
    initials: 'EB',
    role: 'Superintendent',
    headline: 'District Executive Overview',
    sub: 'Cross-school KPIs, GPA benchmarks, attendance health, and budget realization.',
    quickActions: [
      { label: 'GPA & Analytics', route: 'analytics', icon: 'chart' },
      { label: 'Reports & Insights', route: 'reports', icon: 'doc' },
      { label: 'Schools & Districts', route: 'schools', icon: 'school' },
      { label: 'User Management', route: 'users', icon: 'shield' },
    ],
  },
  principal: {
    id: 'principal',
    name: 'Dr. Madhuri Gokhale',
    initials: 'MG',
    role: 'Principal',
    headline: 'School Operations Dashboard',
    sub: 'Daily enrollment, attendance alerts, student watchlist, and faculty oversight.',
    quickActions: [
      { label: 'Student Directory', route: 'students', icon: 'users' },
      { label: 'Daily Attendance', route: 'attendance', icon: 'check' },
      { label: 'Teachers & Staff', route: 'teachers', icon: 'grad' },
      { label: 'Report Cards', route: 'academics', icon: 'doc' },
    ],
  },
  teacher: {
    id: 'teacher',
    name: 'Rajesh Kulkarni',
    initials: 'RK',
    role: 'Teacher',
    headline: 'Faculty Workspace',
    sub: 'Quick access to class attendance, assessments, marks entry, and gradebooks.',
    quickActions: [
      { label: 'Mark Attendance', route: 'attendance', icon: 'check' },
      { label: 'Assessments & Exams', route: 'assessments', icon: 'edit' },
      { label: 'Academics & Grades', route: 'academics', icon: 'doc' },
      { label: 'Student Profiles', route: 'students', icon: 'users' },
    ],
  },
  finance: {
    id: 'finance',
    name: 'Meera Deshpande',
    initials: 'MD',
    role: 'Finance Officer',
    headline: 'Budget & Collections Dashboard',
    sub: 'Monitor billed tuition, fee collection rate, overdue balances, and transactions.',
    quickActions: [
      { label: 'Finance & Budget', route: 'fees', icon: 'card' },
      { label: 'Reports & Exports', route: 'reports', icon: 'doc' },
      { label: 'Global Search', route: 'search', icon: 'search' },
      { label: 'Schools & Districts', route: 'schools', icon: 'school' },
    ],
  },
};

const QA_ICONS = {
  chart: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M7 16v-5M12 16V8M17 16v-3"/></svg>',
  doc: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
  school: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/></svg>',
  shield: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  users: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>',
  check: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  grad: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 14l9-5-9-5-9 5 9 5z"/></svg>',
  edit: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  card: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>',
  search: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
};

function pctToGpa4(pct) {
  const v = Number(pct || 0);
  if (v >= 93) return '4.0';
  if (v >= 90) return '3.7';
  if (v >= 87) return '3.3';
  if (v >= 83) return '3.0';
  if (v >= 80) return '2.7';
  if (v >= 77) return '2.3';
  if (v >= 73) return '2.0';
  if (v >= 70) return '1.7';
  return '1.0';
}

export const state = {
  meta: null,
  route: 'overview',
  session_id: '',
  school_id: '',
  roleId: localStorage.getItem('educore-role') || 'superintendent',
  readNotifs: false,
  searchParams: { q: '', entity: 'all', standard: '', division: '', roll_number: '', subject_id: '', student_name: '', teacher_name: '', status: '' },
  reportCardStudentId: null,
};

const VALID_ROUTES = new Set([
  'overview', 'search', 'analytics', 'students', 'schools', 'teachers',
  'academics', 'assessments', 'attendance', 'fees', 'reports', 'users', 'settings',
]);

function setMobileSidebar(open) {
  document.getElementById('sidebar')?.classList.toggle('open', open);
  document.getElementById('sidebarBackdrop')?.classList.toggle('hidden', !open);
}

export function applyTheme(mode) {
  try { localStorage.setItem('educore-theme', mode); } catch {}
  const resolved = mode === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : mode;
  document.documentElement.setAttribute('data-theme', resolved);
  const sun = document.getElementById('themeIconSun');
  const moon = document.getElementById('themeIconMoon');
  if (sun && moon) {
    sun.classList.toggle('hidden', resolved === 'dark');
    moon.classList.toggle('hidden', resolved !== 'dark');
  }
  // Re-render current view so SVG heatmap colors sync immediately
  if (state.meta && state.route === 'analytics') renderCurrentRoute();
}

export function navigate(route, opts = {}) {
  const safeRoute = VALID_ROUTES.has(route) ? route : 'overview';
  state.route = safeRoute;
  if (opts.searchParams) state.searchParams = { ...state.searchParams, ...opts.searchParams };
  if (opts.reportCardStudentId) state.reportCardStudentId = opts.reportCardStudentId;

  if (!opts.skipHash && window.location.hash !== `#${safeRoute}`) {
    window.history.pushState(null, '', `#${safeRoute}`);
  }
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.route === safeRoute;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  setMobileSidebar(false);
  document.getElementById('chartTooltip')?.classList.add('hidden');
  document.getElementById('notifPanel')?.classList.add('hidden');
  document.getElementById('profilePanel')?.classList.add('hidden');
  window.scrollTo({ top: 0, behavior: 'auto' });
  renderCurrentRoute();
}

export function getGlobalFilters() {
  return {
    session_id: state.session_id || state.meta?.active_session_id || '',
    school_id: state.school_id || '',
  };
}

async function renderCurrentRoute() {
  const container = document.getElementById('contentArea');
  container.innerHTML = `
    <div class="skeleton-wrap">
      <div class="skeleton-row">
        <div class="skeleton-box"></div><div class="skeleton-box"></div><div class="skeleton-box"></div><div class="skeleton-box"></div>
      </div>
      <div class="skeleton-card"></div>
    </div>`;
  try {
    const ctx = { state, navigate, refresh: renderCurrentRoute, openStudentProfile, openTeacherProfile, openClassDetail, getGlobalFilters, applyTheme };
    switch (state.route) {
      case 'overview': await renderOverview(container, ctx); break;
      case 'search': await renderSearchView(container, ctx); break;
      case 'analytics': await renderAnalyticsView(container, ctx); break;
      case 'students': await renderStudentsView(container, ctx); break;
      case 'schools': await renderSchoolsView(container, ctx); break;
      case 'teachers': await renderTeachersView(container, ctx); break;
      case 'academics': await renderAcademicsView(container, ctx); break;
      case 'assessments': await renderAssessmentsView(container, ctx); break;
      case 'attendance': await renderAttendanceView(container, ctx); break;
      case 'fees': await renderFeesView(container, ctx); break;
      case 'reports': await renderReportsView(container, ctx); break;
      case 'users': await renderUsersView(container, ctx); break;
      case 'settings': await renderSettingsView(container, ctx); break;
      default: await renderOverview(container, ctx);
    }
  } catch (err) {
    container.innerHTML = `<div class="card card-pad"><div style="color:var(--danger);font-weight:700;">Failed to load view</div><p style="color:var(--text-muted);">${esc(err.message)}</p><button class="btn btn-secondary" id="retryBtn">Retry</button></div>`;
    container.querySelector('#retryBtn')?.addEventListener('click', renderCurrentRoute);
  }
}

async function renderOverview(container, ctx) {
  const filters = ctx.getGlobalFilters();
  const data = await apiGet('/api/dashboard', filters);
  const k = data.kpis;
  const persona = ROLE_PERSONAS[state.roleId] || ROLE_PERSONAS.superintendent;
  const sessionObj = state.meta.sessions.find((s) => String(s.id) === String(filters.session_id));
  const schoolObj = state.meta.schools.find((s) => String(s.id) === String(filters.school_id));

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">${esc(persona.headline)}</h1>
        <p class="page-subtitle">
          Welcome back, <strong>${esc(persona.name)}</strong> · ${esc(schoolObj ? schoolObj.name : 'All District Schools')} · Session ${esc(sessionObj ? sessionObj.name : 'All Sessions')}
        </p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="ovExportBtn">Export Summary CSV</button>
        <button class="btn btn-primary" id="ovAnalyticsBtn">GPA &amp; Analytics</button>
      </div>
    </div>

    <div class="quick-access-row">
      ${persona.quickActions.map((qa) => `
        <button type="button" class="qa-btn" data-goto="${qa.route}">
          <span class="qa-icon" aria-hidden="true">${QA_ICONS[qa.icon] || QA_ICONS.chart}</span>
          <span>${esc(qa.label)}</span>
        </button>`).join('')}
    </div>

    <div class="kpi-grid">
      <div class="kpi-card clickable" data-goto="students" title="View Students">
        <div class="kpi-top">
          <span class="kpi-label">Total Enrollment</span>
          <span class="kpi-icon indigo"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg></span>
        </div>
        <div class="kpi-value">${fmtNum(k.total_students)}</div>
        <div class="kpi-foot">${k.total_classes} sections · ${k.total_schools} school${k.total_schools > 1 ? 's' : ''}</div>
      </div>

      <div class="kpi-card clickable" data-goto="analytics" title="Open GPA & Analytics">
        <div class="kpi-top">
          <span class="kpi-label">Mean GPA &amp; Score</span>
          <span class="kpi-icon emerald"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg></span>
        </div>
        <div class="kpi-value">${pctToGpa4(k.avg_percentage)} <span style="font-size:14px;font-weight:600;color:var(--text-muted);">/ 4.0</span></div>
        <div class="kpi-foot">${fmtPct(k.avg_percentage)} avg · <strong>${fmtPct(k.pass_rate)}</strong> pass rate</div>
      </div>

      <div class="kpi-card clickable" data-goto="attendance" title="Open Attendance">
        <div class="kpi-top">
          <span class="kpi-label">Student Attendance</span>
          <span class="kpi-icon amber"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg></span>
        </div>
        <div class="kpi-value">${fmtPct(k.student_attendance_pct)}</div>
        <div class="kpi-foot">Faculty att. ${fmtPct(k.teacher_attendance_pct)} · ${k.at_risk_count} flagged</div>
      </div>

      <div class="kpi-card clickable" data-goto="teachers" title="Open Teachers & Staff">
        <div class="kpi-top">
          <span class="kpi-label">Faculty &amp; Ratio</span>
          <span class="kpi-icon sky"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 14l9-5-9-5-9 5 9 5z"/></svg></span>
        </div>
        <div class="kpi-value">${fmtNum(k.total_teachers)}</div>
        <div class="kpi-foot">${k.student_teacher_ratio}:1 student–teacher ratio</div>
      </div>

      <div class="kpi-card clickable" data-goto="fees" title="Open Finance & Budget">
        <div class="kpi-top">
          <span class="kpi-label">Budget Collection</span>
          <span class="kpi-icon rose"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg></span>
        </div>
        <div class="kpi-value">${fmtPct(k.fee_collection_rate)}</div>
        <div class="kpi-foot">${fmtMoney(k.total_fee_paid)} collected · ${k.overdue_invoices} overdue</div>
      </div>
    </div>

    <div class="grid-8-4">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Standard-wise Performance &amp; Attendance (Std 1–10)</h3>
            <div class="card-subtitle">Average exam score compared with daily attendance</div>
          </div>
        </div>
        <div class="card-pad"><div class="chart-box" id="ovStdChart"></div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Grade Distribution</h3>
            <div class="card-subtitle">Across all recorded exam papers</div>
          </div>
        </div>
        <div class="card-pad chart-center"><div class="chart-box" id="ovGradeChart"></div></div>
      </div>
    </div>

    <div class="grid-7-5">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Daily Student Attendance Trend</h3>
            <div class="card-subtitle">Last 20 recorded school days (Present + Late %)</div>
          </div>
        </div>
        <div class="card-pad"><div class="chart-box" id="ovAttChart"></div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Subject-wise Average Scores</h3>
            <div class="card-subtitle">Ranked from highest to lowest</div>
          </div>
        </div>
        <div class="card-pad"><div id="ovSubjChart"></div></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Top Performing Students</h3>
            <div class="card-subtitle">Highest average scores in current scope</div>
          </div>
          <button class="btn btn-secondary btn-xs" id="ovAllStuBtn">View All</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Student</th><th>Class</th><th class="num">Avg %</th><th class="num">Attendance</th></tr></thead>
            <tbody>
              ${data.top_students.map((s) => `
                <tr class="clickable" data-open-student="${s.id}">
                  <td><div class="person-cell">${avatarHtml(s.full_name)}<div><div class="cell-primary">${esc(s.full_name)}</div><div class="cell-sub">${esc(s.admission_no)}</div></div></div></td>
                  <td><span class="badge badge-primary">Std ${s.standard}-${esc(s.division)}</span></td>
                  <td class="num"><strong style="color:var(--success)">${fmtPct(s.avg_pct)}</strong></td>
                  <td class="num">${fmtPct(s.attendance_pct)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Early Intervention Watchlist</h3>
            <div class="card-subtitle">Students with score &lt;50% or attendance &lt;75%</div>
          </div>
          <span class="badge badge-danger">${data.at_risk_students.length} Flagged</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Student</th><th>Class</th><th class="num">Avg %</th><th class="num">Attendance</th><th class="num">Failed</th></tr></thead>
            <tbody>
              ${data.at_risk_students.length ? data.at_risk_students.map((s) => `
                <tr class="clickable" data-open-student="${s.id}">
                  <td><div class="cell-primary">${esc(s.full_name)}</div><div class="cell-sub">${esc(s.school_name)}</div></td>
                  <td>Std ${s.standard}-${esc(s.division)}</td>
                  <td class="num"><strong style="color:${s.avg_pct < 50 ? 'var(--danger)' : 'var(--warning)'}">${fmtPct(s.avg_pct)}</strong></td>
                  <td class="num"><span style="color:${s.attendance_pct < 75 ? 'var(--danger)' : 'var(--text-primary)'}">${fmtPct(s.attendance_pct)}</span></td>
                  <td class="num">${s.failed_papers > 0 ? `<span class="badge badge-danger">${s.failed_papers}</span>` : '0'}</td>
                </tr>`).join('') : '<tr><td colspan="5" class="center" style="padding:24px;color:var(--text-muted);">No students flagged.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="grid-7-5">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Recent Fee Transactions</h3>
            <div class="card-subtitle">Latest recorded receipts</div>
          </div>
          <button class="btn btn-secondary btn-xs" id="ovFeesBtn">Open Finance</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Receipt</th><th>Student</th><th>Term</th><th>Method</th><th>Date</th><th class="num">Amount</th></tr></thead>
            <tbody>
              ${data.recent_payments.map((p) => `
                <tr class="clickable" data-open-student="${p.student_id}">
                  <td><span class="num cell-primary">${esc(p.receipt_no)}</span></td>
                  <td><div class="cell-primary">${esc(p.student_name)}</div><div class="cell-sub">Std ${p.standard}-${esc(p.division)}</div></td>
                  <td>${esc(p.term)}</td>
                  <td><span class="badge badge-neutral">${esc(p.method)}</span></td>
                  <td class="num">${esc(p.payment_date)}</td>
                  <td class="num"><strong style="color:var(--success)">${fmtMoney(p.amount)}</strong></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Exam Cycle Progression</h3>
            <div class="card-subtitle">Mean score &amp; pass rate across exams</div>
          </div>
        </div>
        <div class="card-pad"><div class="chart-box" id="ovExamChart"></div></div>
      </div>
    </div>
  `;

  renderBarChart(document.getElementById('ovStdChart'), {
    labels: data.std_performance.map((s) => `Std ${s.standard}`),
    series: [
      { name: 'Avg Score', color: '#2563eb', values: data.std_performance.map((s) => s.avg_pct || 0) },
      { name: 'Attendance', color: '#0d9488', values: data.std_performance.map((s) => s.attendance_pct || 0) },
    ],
    height: 242, yMin: 0, yMax: 100, unit: '%',
  });

  const gradeColors = { 'A+': '#059669', 'A': '#10b981', 'B+': '#0284c7', 'B': '#38bdf8', 'C': '#d97706', 'D': '#f59e0b', 'F': '#e11d48' };
  renderDonutChart(
    document.getElementById('ovGradeChart'),
    data.grade_distribution.map((g) => ({ label: `Grade ${g.grade}`, value: g.count, color: gradeColors[g.grade] || '#94a3b8' })),
    { centerValue: fmtPct(k.pass_rate), centerLabel: 'Pass Rate', size: 174 }
  );

  renderLineChart(document.getElementById('ovAttChart'), {
    labels: data.attendance_trend.map((d) => d.date.slice(5)),
    series: [{ name: 'Attendance %', color: '#0d9488', values: data.attendance_trend.map((d) => d.present_pct) }],
    height: 222, yMin: 70, yMax: 100, unit: '%',
  });

  renderHorizontalBars(
    document.getElementById('ovSubjChart'),
    data.subject_performance.slice(0, 8).map((s) => ({ label: s.name, value: s.avg_pct, color: s.color || '#2563eb' })),
    { unit: '%', maxVal: 100 }
  );

  renderBarChart(document.getElementById('ovExamChart'), {
    labels: data.exam_progression.map((e) => e.code.split('-')[0]),
    series: [
      { name: 'Avg Score', color: '#2563eb', values: data.exam_progression.map((e) => e.avg_pct || 0) },
      { name: 'Pass Rate', color: '#10b981', values: data.exam_progression.map((e) => e.pass_rate || 0) },
    ],
    height: 222, yMin: 0, yMax: 100, unit: '%',
  });

  container.querySelector('#ovExportBtn')?.addEventListener('click', () => downloadExport('analytics', filters));
  container.querySelector('#ovAnalyticsBtn')?.addEventListener('click', () => navigate('analytics'));
  container.querySelector('#ovAllStuBtn')?.addEventListener('click', () => navigate('students'));
  container.querySelector('#ovFeesBtn')?.addEventListener('click', () => navigate('fees'));
  container.querySelectorAll('[data-open-student]').forEach((row) => row.addEventListener('click', () => openStudentProfile(Number(row.dataset.openStudent), ctx)));
  container.querySelectorAll('[data-goto]').forEach((el) => el.addEventListener('click', () => navigate(el.dataset.goto)));
}

// --- NOTIFICATIONS POPOVER ---
async function refreshNotifications() {
  try {
    const res = await apiGet('/api/notifications', getGlobalFilters());
    const badge = document.getElementById('notifBadge');
    const panel = document.getElementById('notifPanel');
    if (!badge || !panel) return;

    const unread = state.readNotifs ? 0 : res.count;
    badge.textContent = unread > 9 ? '9+' : String(unread);
    badge.classList.toggle('hidden', unread === 0);

    panel.innerHTML = `
      <div class="pop-head">
        <span class="pop-title">Notifications (${res.count})</span>
        <button type="button" class="btn btn-secondary btn-xs" id="notifMarkReadBtn">Mark all read</button>
      </div>
      <div class="pop-list">
        ${res.items.length ? res.items.map((it) => `
          <div class="pop-item" data-n-route="${it.route}" data-n-sid="${it.student_id || ''}">
            <span class="pop-dot ${it.severity}"></span>
            <div style="min-width:0;flex:1;">
              <div class="pop-item-title">${esc(it.title)}</div>
              <div class="pop-item-sub">${esc(it.detail)}</div>
            </div>
            <span class="cell-sub" style="white-space:nowrap;">${esc(it.time)}</span>
          </div>`).join('') : '<div style="padding:22px;text-align:center;color:var(--text-muted);font-size:12.5px;">All caught up! No active alerts.</div>'}
      </div>
    `;
    panel.querySelector('#notifMarkReadBtn')?.addEventListener('click', () => {
      state.readNotifs = true;
      badge.classList.add('hidden');
      toast('All notifications marked read', 'success');
    });
    const ctx = { state, navigate, refresh: renderCurrentRoute, openStudentProfile, openTeacherProfile, openClassDetail, getGlobalFilters, applyTheme };
    panel.querySelectorAll('.pop-item').forEach((el) => {
      el.addEventListener('click', () => {
        panel.classList.add('hidden');
        if (el.dataset.nSid) openStudentProfile(Number(el.dataset.nSid), ctx);
        else navigate(el.dataset.nRoute);
      });
    });
  } catch { /* ignore */ }
}

// --- USER PROFILE & ROLE SWITCHER ---
function renderProfileChrome() {
  const persona = ROLE_PERSONAS[state.roleId] || ROLE_PERSONAS.superintendent;
  document.getElementById('topProfileAvatar').textContent = persona.initials;
  document.getElementById('topProfileName').textContent = persona.name;
  document.getElementById('topProfileRole').textContent = persona.role;

  const panel = document.getElementById('profilePanel');
  if (!panel) return;
  panel.innerHTML = `
    <div class="pop-head">
      <div>
        <div class="pop-title">${esc(persona.name)}</div>
        <div class="cell-sub">Switch role to preview personalized dashboard</div>
      </div>
    </div>
    <div>
      ${Object.values(ROLE_PERSONAS).map((p) => `
        <button type="button" class="role-opt ${p.id === state.roleId ? 'active' : ''}" data-pick-role="${p.id}">
          <div>
            <div style="font-size:12.5px;font-weight:700;">${esc(p.role)}</div>
            <div class="cell-sub">${esc(p.name)}</div>
          </div>
          ${p.id === state.roleId ? '<span class="badge badge-primary">Active</span>' : ''}
        </button>`).join('')}
    </div>
    <div style="padding:8px 10px;background:var(--bg-subtle);border-top:1px solid var(--border-subtle);display:flex;gap:6px;">
      <button type="button" class="btn btn-secondary btn-xs" style="flex:1;" id="pfSettingsBtn">Settings</button>
      <button type="button" class="btn btn-secondary btn-xs" style="flex:1;" id="pfUsersBtn">Users</button>
    </div>
  `;
  panel.querySelectorAll('[data-pick-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.roleId = btn.dataset.pickRole;
      try { localStorage.setItem('educore-role', state.roleId); } catch {}
      renderProfileChrome();
      panel.classList.add('hidden');
      toast(`Switched view to ${ROLE_PERSONAS[state.roleId].role}`, 'success');
      if (state.route === 'overview') renderCurrentRoute();
      else navigate('overview');
    });
  });
  panel.querySelector('#pfSettingsBtn')?.addEventListener('click', () => { panel.classList.add('hidden'); navigate('settings'); });
  panel.querySelector('#pfUsersBtn')?.addEventListener('click', () => { panel.classList.add('hidden'); navigate('users'); });
}

// --- GLOBAL SEARCH TYPEAHEAD ---
function setupGlobalSearch() {
  const input = document.getElementById('globalSearchInput');
  const clearBtn = document.getElementById('globalSearchClear');
  const kbdBadge = document.getElementById('topSearchKbd');
  const dropdown = document.getElementById('searchDropdown');
  const wrap = document.getElementById('globalSearchWrap');
  let activeIdx = -1;

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  if (kbdBadge) kbdBadge.textContent = isMac ? '⌘K' : 'Ctrl K';

  const syncChrome = () => {
    const hasVal = input.value.length > 0;
    clearBtn?.classList.toggle('hidden', !hasVal);
    kbdBadge?.classList.toggle('hidden', hasVal);
  };

  const highlightActive = () => {
    const items = [...dropdown.querySelectorAll('.dd-item')];
    items.forEach((el, idx) => el.classList.toggle('is-active', idx === activeIdx));
    if (activeIdx >= 0 && items[activeIdx]) items[activeIdx].scrollIntoView({ block: 'nearest' });
  };

  const doSuggest = debounce(async () => {
    syncChrome();
    const q = input.value.trim();
    activeIdx = -1;
    if (!q) { dropdown.classList.add('hidden'); dropdown.innerHTML = ''; return; }
    try {
      const res = await apiGet('/api/search', { q, ...getGlobalFilters(), limit: 5 });
      const groups = [
        { key: 'students', label: 'Students', items: res.students.slice(0, 4).map((s) => ({ type: 'student', id: s.id, title: s.full_name, sub: `${s.admission_no} · Std ${s.standard || '—'}-${s.division || ''} · Roll #${s.roll_number || '—'}`, badge: s.avg_percentage != null ? fmtPct(s.avg_percentage) : '' })) },
        { key: 'teachers', label: 'Teachers', items: res.teachers.slice(0, 3).map((t) => ({ type: 'teacher', id: t.id, title: t.full_name, sub: `${t.designation} · ${t.subjects || t.department}`, badge: t.qualification })) },
        { key: 'classes', label: 'Classes', items: res.classes.slice(0, 3).map((c) => ({ type: 'class', id: c.id, title: `Standard ${c.standard}-${c.division}`, sub: `${c.school_name} · ${c.student_count} students`, badge: c.avg_percentage != null ? fmtPct(c.avg_percentage) : '' })) },
        { key: 'subjects', label: 'Subjects', items: res.subjects.slice(0, 3).map((s) => ({ type: 'subject', id: s.id, title: s.name, sub: `${s.code} · ${s.department}`, badge: s.avg_percentage != null ? fmtPct(s.avg_percentage) : '' })) },
        { key: 'schools', label: 'Schools', items: res.schools.slice(0, 2).map((s) => ({ type: 'school', id: s.id, title: s.name, sub: `${s.board} · ${s.student_count} students`, badge: s.code })) },
        { key: 'fees', label: 'Fee Invoices', items: res.fees.slice(0, 2).map((f) => ({ type: 'fee', id: f.student_id, title: `${f.invoice_no} — ${f.student_name}`, sub: `${f.term} · Std ${f.standard}-${f.division}`, badge: f.status })) },
      ].filter((g) => g.items.length > 0);

      dropdown.innerHTML = groups.length
        ? groups.map((g) => `<div class="dd-section-title">${esc(g.label)} (${res.counts[g.key]})</div>${g.items.map((it) => `
          <div class="dd-item" data-dd-type="${it.type}" data-dd-id="${it.id}" role="option">
            <div class="dd-item-main"><div class="dd-item-title">${esc(it.title)}</div><div class="dd-item-sub">${esc(it.sub)}</div></div>
            ${it.badge ? `<span class="badge badge-neutral">${esc(it.badge)}</span>` : ''}
          </div>`).join('')}`).join('') + `<div class="dd-footer" id="ddViewAll">View all ${res.counts.total} matching results &amp; advanced filters →</div>`
        : `<div style="padding:18px;text-align:center;color:var(--text-muted);font-size:13px;">No matching records for "<strong>${esc(q)}</strong>"</div>`;

      dropdown.classList.remove('hidden');
      const ctx = { state, navigate, refresh: renderCurrentRoute, openStudentProfile, openTeacherProfile, openClassDetail, getGlobalFilters, applyTheme };
      dropdown.querySelectorAll('.dd-item').forEach((el) => {
        el.addEventListener('click', () => {
          const { ddType: type, ddId } = el.dataset;
          dropdown.classList.add('hidden');
          if (type === 'student' || type === 'fee') openStudentProfile(Number(ddId), ctx);
          else if (type === 'teacher') openTeacherProfile(Number(ddId), ctx);
          else if (type === 'class') openClassDetail(Number(ddId), ctx);
          else if (type === 'subject') navigate('search', { searchParams: { q: '', subject_id: ddId, entity: 'all' } });
          else navigate('schools');
        });
      });
      dropdown.querySelector('#ddViewAll')?.addEventListener('click', () => {
        dropdown.classList.add('hidden');
        navigate('search', { searchParams: { q, entity: 'all' } });
      });
    } catch { dropdown.classList.add('hidden'); }
  }, 180);

  input.addEventListener('input', () => { syncChrome(); doSuggest(); });
  input.addEventListener('focus', () => { if (input.value.trim()) doSuggest(); });
  clearBtn?.addEventListener('click', () => { input.value = ''; syncChrome(); dropdown.classList.add('hidden'); input.focus(); });
  input.addEventListener('keydown', (e) => {
    const items = [...dropdown.querySelectorAll('.dd-item')];
    if (e.key === 'ArrowDown' && !dropdown.classList.contains('hidden') && items.length) {
      e.preventDefault(); activeIdx = (activeIdx + 1) % items.length; highlightActive();
    } else if (e.key === 'ArrowUp' && !dropdown.classList.contains('hidden') && items.length) {
      e.preventDefault(); activeIdx = (activeIdx - 1 + items.length) % items.length; highlightActive();
    } else if (e.key === 'Enter') {
      if (activeIdx >= 0 && items[activeIdx]) { e.preventDefault(); items[activeIdx].click(); }
      else if (input.value.trim()) { dropdown.classList.add('hidden'); navigate('search', { searchParams: { q: input.value.trim(), entity: 'all' } }); }
    }
  });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) dropdown.classList.add('hidden'); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.focus(); input.select(); }
    else if (e.key === 'Escape') {
      dropdown.classList.add('hidden');
      document.getElementById('notifPanel')?.classList.add('hidden');
      document.getElementById('profilePanel')?.classList.add('hidden');
      setMobileSidebar(false);
      closeDrawer();
      closeModal();
    }
  });
}

async function init() {
  // Sync theme icons on boot
  applyTheme(localStorage.getItem('educore-theme') || 'light');

  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // Popovers
  const notifBtn = document.getElementById('notifBtn');
  const notifPanel = document.getElementById('notifPanel');
  const profileBtn = document.getElementById('profileBtn');
  const profilePanel = document.getElementById('profilePanel');

  notifBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    profilePanel?.classList.add('hidden');
    notifPanel?.classList.toggle('hidden');
    notifBtn.setAttribute('aria-expanded', String(!notifPanel?.classList.contains('hidden')));
  });
  profileBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    notifPanel?.classList.add('hidden');
    profilePanel?.classList.toggle('hidden');
    profileBtn.setAttribute('aria-expanded', String(!profilePanel?.classList.contains('hidden')));
  });
  document.addEventListener('click', (e) => {
    if (!document.getElementById('notifWrap')?.contains(e.target)) notifPanel?.classList.add('hidden');
    if (!document.getElementById('profileWrap')?.contains(e.target)) profilePanel?.classList.add('hidden');
  });

  // Sidebar & overlays
  document.querySelectorAll('.nav-item').forEach((btn) => btn.addEventListener('click', () => navigate(btn.dataset.route)));
  document.getElementById('mobileMenuBtn')?.addEventListener('click', () => setMobileSidebar(!document.getElementById('sidebar')?.classList.contains('open')));
  document.getElementById('sidebarBackdrop')?.addEventListener('click', () => setMobileSidebar(false));
  document.getElementById('drawerCloseBtn')?.addEventListener('click', closeDrawer);
  document.getElementById('drawerBackdrop')?.addEventListener('click', (e) => { if (e.target.id === 'drawerBackdrop') closeDrawer(); });
  document.getElementById('modalCloseBtn')?.addEventListener('click', closeModal);
  document.getElementById('modalBackdrop')?.addEventListener('click', (e) => { if (e.target.id === 'modalBackdrop') closeModal(); });

  setupGlobalSearch();
  renderProfileChrome();

  state.meta = await apiGet('/api/meta');
  state.session_id = String(state.meta.active_session_id);

  const sessSel = document.getElementById('globalSessionSelect');
  sessSel.innerHTML = state.meta.sessions.map((s) => `<option value="${s.id}" ${s.is_active ? 'selected' : ''}>${esc(s.name)}${s.is_active ? ' (Active)' : ''}</option>`).join('') + `<option value="all">All Sessions</option>`;
  sessSel.addEventListener('change', () => { state.session_id = sessSel.value; refreshNotifications(); renderCurrentRoute(); });

  const schSel = document.getElementById('globalSchoolSelect');
  schSel.innerHTML = `<option value="">All Schools</option>` + state.meta.schools.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  schSel.addEventListener('change', () => { state.school_id = schSel.value; refreshNotifications(); renderCurrentRoute(); });

  const dbs = state.meta.db_stats;
  document.getElementById('sidebarDbMeta').textContent = `${fmtNum(dbs.students)} students · ${fmtNum(dbs.exam_results)} marks · ${dbs.schools} schools`;

  const initialHash = window.location.hash.replace(/^#/, '');
  if (VALID_ROUTES.has(initialHash)) state.route = initialHash;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.route === state.route;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  window.addEventListener('hashchange', () => {
    const h = window.location.hash.replace(/^#/, '');
    if (VALID_ROUTES.has(h) && h !== state.route) navigate(h, { skipHash: true });
  });

  refreshNotifications();
  renderCurrentRoute();
  initAssistant({ state, navigate, refresh: renderCurrentRoute, openStudentProfile, openTeacherProfile, openClassDetail, getGlobalFilters, applyTheme });
}

init().catch((err) => {
  document.getElementById('contentArea').innerHTML = `<div class="card card-pad"><h3>Startup Error</h3><p>${esc(err.message)}</p></div>`;
});
