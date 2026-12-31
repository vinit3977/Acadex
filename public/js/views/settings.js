import { apiSend, fmtNum, toast } from '../api.js';

const PERM_MATRIX = [
  ['Overview Dashboard', 'Full', 'Full', 'Full', 'Full', 'Full'],
  ['Students & Profiles', 'Full', 'Full', 'Full', 'Read', 'Read'],
  ['Teachers & Staff', 'Full', 'Full', 'Read', 'Read', '—'],
  ['Schools & Districts', 'Full', 'Read', '—', '—', '—'],
  ['Academics & Grades', 'Full', 'Full', 'Full', '—', 'Read'],
  ['Attendance Tracking', 'Full', 'Full', 'Full', '—', 'Read'],
  ['Assessments & Exams', 'Full', 'Full', 'Full', '—', '—'],
  ['GPA & Analytics', 'Full', 'Full', 'Read', 'Read', 'Full'],
  ['Finance & Budget', 'Full', 'Read', '—', 'Full', '—'],
  ['Reports & Insights', 'Full', 'Full', 'Read', 'Full', 'Read'],
  ['User Management', 'Full', '—', '—', '—', '—'],
  ['Settings & Permissions', 'Full', '—', '—', '—', '—'],
];

function permBadge(val) {
  if (val === 'Full') return '<span class="perm-yes">● Full</span>';
  if (val === 'Read') return '<span class="perm-ro">○ View</span>';
  return '<span class="perm-no">—</span>';
}

export async function renderSettingsView(container, ctx) {
  const savedTheme = localStorage.getItem('educore-theme') || 'light';
  const dbs = ctx.state.meta.db_stats;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Settings &amp; Permissions</h1>
        <p class="page-subtitle">Configure appearance preferences, role-based access controls, and centralized database utilities</p>
      </div>
    </div>

    <div class="card card-pad mb-16">
      <h3 class="card-title" style="margin-bottom:4px;">Appearance &amp; Theme</h3>
      <div class="card-subtitle" style="margin-bottom:14px;">Choose a high-contrast light or dark workspace palette (WCAG 2.2 AA verified)</div>
      <div class="theme-choice-grid">
        <button type="button" class="theme-choice ${savedTheme === 'light' ? 'active' : ''}" data-set-theme="light">
          <div class="theme-choice-title">Light Mode</div>
          <div class="theme-choice-sub">Crisp white surfaces &amp; deep navy sidebar</div>
        </button>
        <button type="button" class="theme-choice ${savedTheme === 'dark' ? 'active' : ''}" data-set-theme="dark">
          <div class="theme-choice-title">Dark Mode</div>
          <div class="theme-choice-sub">Low-glare slate surfaces for night review</div>
        </button>
        <button type="button" class="theme-choice ${savedTheme === 'system' ? 'active' : ''}" data-set-theme="system">
          <div class="theme-choice-title">System Default</div>
          <div class="theme-choice-sub">Sync automatically with OS appearance</div>
        </button>
      </div>
    </div>

    <div class="card mb-16">
      <div class="card-header">
        <div>
          <h3 class="card-title">Role-Based Access Control (RBAC) Matrix</h3>
          <div class="card-subtitle">Default module permissions across platform roles</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Module</th><th class="center">Superintendent</th><th class="center">Principal</th><th class="center">Teacher</th><th class="center">Finance Officer</th><th class="center">Counselor</th></tr></thead>
          <tbody>
            ${PERM_MATRIX.map((row) => `
              <tr>
                <td class="cell-primary">${row[0]}</td>
                <td class="center">${permBadge(row[1])}</td>
                <td class="center">${permBadge(row[2])}</td>
                <td class="center">${permBadge(row[3])}</td>
                <td class="center">${permBadge(row[4])}</td>
                <td class="center">${permBadge(row[5])}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card card-pad">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px;">
        <div>
          <h3 class="card-title">Database &amp; Search Index Health</h3>
          <div class="card-subtitle">Centralized SQLite database with FTS5 global full-text indexing</div>
        </div>
        <button class="btn btn-secondary" id="reindexBtn">Rebuild Search Index</button>
      </div>
      <div class="profile-kv-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-bottom:0;">
        <div class="profile-kv"><div class="k">Students</div><div class="v">${fmtNum(dbs.students)}</div></div>
        <div class="profile-kv"><div class="k">Teachers</div><div class="v">${fmtNum(dbs.teachers)}</div></div>
        <div class="profile-kv"><div class="k">Schools</div><div class="v">${fmtNum(dbs.schools)}</div></div>
        <div class="profile-kv"><div class="k">Classes</div><div class="v">${fmtNum(dbs.classes)}</div></div>
        <div class="profile-kv"><div class="k">Exam Marks</div><div class="v">${fmtNum(dbs.exam_results)}</div></div>
        <div class="profile-kv"><div class="k">Attendance Rows</div><div class="v">${fmtNum(dbs.attendance_records)}</div></div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.applyTheme(btn.dataset.setTheme);
      container.querySelectorAll('[data-set-theme]').forEach((b) => b.classList.toggle('active', b === btn));
      toast(`Theme set to ${btn.dataset.setTheme}`, 'success');
    });
  });

  container.querySelector('#reindexBtn')?.addEventListener('click', async () => {
    try {
      const res = await apiSend('POST', '/api/settings/reindex');
      toast(`FTS5 search index rebuilt (${fmtNum(res.indexed_records)} records)`, 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
}
