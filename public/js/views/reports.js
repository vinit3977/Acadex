import { apiGet, esc, fmtPct, downloadExport } from '../api.js';
import { renderBarChart } from '../charts.js';

export async function renderReportsView(container, ctx) {
  const filters = ctx.getGlobalFilters();
  const data = await apiGet('/api/reports/insights', filters);

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Reports &amp; Insights</h1>
        <p class="page-subtitle">Automated executive findings, 4.0 GPA benchmarking, and one-click CSV exports</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary no-print" id="repPrintBtn">Print Summary</button>
      </div>
    </div>

    <div class="grid-2 mb-16">
      ${data.insights.map((ins) => `
        <div class="insight-card ${ins.tone}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span class="badge badge-${ins.tone === 'success' ? 'success' : ins.tone === 'warning' ? 'warning' : 'primary'}">${esc(ins.category)}</span>
          </div>
          <div style="font-size:15px;font-weight:700;color:var(--text-primary);">${esc(ins.title)}</div>
          <div style="font-size:12.75px;color:var(--text-muted);">${esc(ins.summary)}</div>
        </div>`).join('')}
    </div>

    <div class="grid-7-5 mb-16">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">GPA (4.0 Scale) by Standard</h3>
            <div class="card-subtitle">Overall district average: <strong>${data.overall_gpa_4.toFixed(1)} GPA</strong> (${fmtPct(data.overall_avg_pct)})</div>
          </div>
        </div>
        <div class="card-pad"><div class="chart-box" id="repGpaChart"></div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Export Center</h3>
            <div class="card-subtitle">Download live CSV datasets filtered by active session &amp; school</div>
          </div>
        </div>
        <div class="card-pad" style="display:flex;flex-direction:column;gap:10px;">
          ${[
            ['students', 'Student Master Roster', 'Profiles, enrollment, GPA %, attendance, pending fees'],
            ['teachers', 'Faculty & Staff Directory', 'Qualifications, subjects, workloads, attendance'],
            ['analytics', 'Std 1–10 Performance Summary', 'Averages, pass rates, attendance & fee collection'],
            ['fees', 'Fee Invoices & Balances', 'Term billing, collected amounts, overdue statuses'],
          ].map(([type, title, desc]) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 13px;border:1px solid var(--border);border-radius:10px;background:var(--bg-subtle);">
              <div style="min-width:0;">
                <div class="cell-primary">${title}</div>
                <div class="cell-sub">${desc}</div>
              </div>
              <button class="btn btn-secondary btn-sm no-print" data-exp="${type}">CSV ↓</button>
            </div>`).join('')}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Executive Standard-wise Summary (Standards 1–10)</h3>
          <div class="card-subtitle">Dual percentage and 4.0 GPA metrics for board reporting</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Standard</th><th class="num">Students</th><th class="num">Avg Score %</th><th class="num">GPA (4.0)</th><th class="num">Pass Rate %</th><th class="num">Attendance %</th></tr></thead>
          <tbody>
            ${data.by_standard.map((r) => `
              <tr>
                <td><strong>Standard ${r.standard}</strong></td>
                <td class="num">${r.students}</td>
                <td class="num">${fmtPct(r.avg_pct)}</td>
                <td class="num"><strong style="color:var(--primary)">${r.gpa_4.toFixed(1)}</strong></td>
                <td class="num">${fmtPct(r.pass_rate)}</td>
                <td class="num">${fmtPct(r.att_pct)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  renderBarChart(document.getElementById('repGpaChart'), {
    labels: data.by_standard.map((r) => `S${r.standard}`),
    series: [{ name: 'GPA (4.0)', color: '#2563eb', values: data.by_standard.map((r) => r.gpa_4) }],
    height: 235,
    yMin: 0,
    yMax: 4.0,
    unit: '',
    showValues: false,
    formatVal: (v) => `${Number(v).toFixed(2)} GPA`,
  });

  container.querySelector('#repPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelectorAll('[data-exp]').forEach((btn) => {
    btn.addEventListener('click', () => downloadExport(btn.dataset.exp, filters));
  });
}
