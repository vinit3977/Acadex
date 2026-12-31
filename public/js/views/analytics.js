import { apiGet, esc, fmtNum, fmtMoney, fmtPct, downloadExport } from '../api.js';
import { renderBarChart, renderLineChart, renderScatterPlot, renderHorizontalBars } from '../charts.js';

function pctToGpa4(pct) {
  const v = Number(pct || 0);
  if (v >= 93) return 4.0;
  if (v >= 90) return 3.7;
  if (v >= 87) return 3.3;
  if (v >= 83) return 3.0;
  if (v >= 80) return 2.7;
  if (v >= 77) return 2.3;
  if (v >= 73) return 2.0;
  if (v >= 70) return 1.7;
  if (v >= 60) return 1.0;
  return 0.0;
}

function heatBg(val) {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (val === null || val === undefined) return 'background:var(--bg-subtle);color:var(--text-muted);';
  if (dark) {
    if (val >= 82) return 'background:rgba(16,185,129,0.28);color:#6ee7b7;';
    if (val >= 75) return 'background:rgba(34,197,94,0.20);color:#86efac;';
    if (val >= 68) return 'background:rgba(14,165,233,0.22);color:#7dd3fc;';
    if (val >= 60) return 'background:rgba(245,158,11,0.22);color:#fcd34d;';
    return 'background:rgba(244,63,94,0.25);color:#fda4af;';
  }
  if (val >= 82) return 'background:#d1fae5;color:#065f46;';
  if (val >= 75) return 'background:#dcfce7;color:#166534;';
  if (val >= 68) return 'background:#e0f2fe;color:#075985;';
  if (val >= 60) return 'background:#fef3c7;color:#92400e;';
  return 'background:#ffe4e6;color:#9f1239;';
}

export async function renderAnalyticsView(container, ctx) {
  const filters = ctx.getGlobalFilters();
  const data = await apiGet('/api/analytics/standards', filters);

  // Build heatmap axes
  const subjects = [];
  const subjSet = new Set();
  for (const r of data.heatmap) {
    if (!subjSet.has(r.subject_code)) {
      subjSet.add(r.subject_code);
      subjects.push({ code: r.subject_code, name: r.subject_name });
    }
  }
  const hmMap = {};
  for (const r of data.heatmap) hmMap[`${r.standard}:${r.subject_code}`] = r.avg_pct;

  // Build YoY series
  const sessions = [...new Set(data.yoy.map((r) => r.session_name))];
  const stds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const yoyColors = ['#94a3b8', '#4f46e5', '#059669'];

  // Insights computation
  const bestStd = [...data.by_standard].sort((a, b) => (b.avg_pct || 0) - (a.avg_pct || 0))[0];
  const lowestStd = [...data.by_standard].sort((a, b) => (a.avg_pct || 0) - (b.avg_pct || 0))[0];
  const bestFee = [...data.by_standard].sort((a, b) => (b.fee_collection_pct || 0) - (a.fee_collection_pct || 0))[0];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">GPA &amp; Performance Analytics</h1>
        <p class="page-subtitle">4.0 GPA scale, academic benchmarks, attendance correlation, and financial performance across Standards 1 to 10</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="anExportBtn">Export Std 1–10 CSV</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Top Performing Standard</div>
        <div class="kpi-value">${bestStd ? `Std ${bestStd.standard}` : '—'}</div>
        <div class="kpi-foot">${bestStd ? `${fmtPct(bestStd.avg_pct)} (${pctToGpa4(bestStd.avg_pct).toFixed(1)} GPA) · ${fmtPct(bestStd.pass_rate)} pass` : ''}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Needs Attention</div>
        <div class="kpi-value">${lowestStd ? `Std ${lowestStd.standard}` : '—'}</div>
        <div class="kpi-foot">${lowestStd ? `${fmtPct(lowestStd.avg_pct)} avg · ${fmtPct(lowestStd.attendance_pct)} attendance` : ''}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Attendance–Score Correlation</div>
        <div class="kpi-value">r = ${data.attendance_marks_correlation}</div>
        <div class="kpi-foot">${data.attendance_marks_correlation >= 0.5 ? 'Strong positive relationship' : 'Moderate positive relationship'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Highest Fee Collection</div>
        <div class="kpi-value">${bestFee ? `Std ${bestFee.standard}` : '—'}</div>
        <div class="kpi-foot">${bestFee ? `${fmtPct(bestFee.fee_collection_pct)} collected (${fmtMoney(bestFee.fee_paid)})` : ''}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Average Score, Pass Rate &amp; Distinction (Std 1–10)</h3>
            <div class="card-subtitle">Side-by-side benchmark across all standards</div>
          </div>
        </div>
        <div class="card-pad"><div class="chart-box" id="anStdGrouped"></div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Year-over-Year Academic Comparison</h3>
            <div class="card-subtitle">Average exam scores across academic sessions</div>
          </div>
        </div>
        <div class="card-pad"><div class="chart-box" id="anYoyChart"></div></div>
      </div>
    </div>

    <div class="card mb-16">
      <div class="card-header">
        <div>
          <h3 class="card-title">Standard × Subject Performance Heatmap</h3>
          <div class="card-subtitle">Spot curriculum strengths and learning gaps from Standard 1 through Standard 10</div>
        </div>
        <div style="display:flex;gap:8px;font-size:11px;font-weight:600;">
          <span style="padding:2px 7px;border-radius:4px;background:#d1fae5;color:#065f46;">≥82%</span>
          <span style="padding:2px 7px;border-radius:4px;background:#dcfce7;color:#166534;">75–81%</span>
          <span style="padding:2px 7px;border-radius:4px;background:#e0f2fe;color:#075985;">68–74%</span>
          <span style="padding:2px 7px;border-radius:4px;background:#fef3c7;color:#92400e;">60–67%</span>
          <span style="padding:2px 7px;border-radius:4px;background:#ffe4e6;color:#9f1239;">&lt;60%</span>
        </div>
      </div>
      <div class="card-pad heatmap-wrap">
        <table class="heatmap-table">
          <thead>
            <tr>
              <th style="text-align:left;min-width:90px;">Standard</th>
              ${subjects.map((s) => `<th title="${esc(s.name)}">${esc(s.code)}</th>`).join('')}
              <th>Overall</th>
            </tr>
          </thead>
          <tbody>
            ${data.by_standard.map((stRow) => `
              <tr>
                <td style="text-align:left;font-weight:700;">Std ${stRow.standard}</td>
                ${subjects.map((sub) => {
                  const val = hmMap[`${stRow.standard}:${sub.code}`];
                  return `<td class="hm-cell" style="${heatBg(val)}">${val != null ? `${val.toFixed(1)}%` : '—'}</td>`;
                }).join('')}
                <td class="hm-cell" style="${heatBg(stRow.avg_pct)};border-left:2px solid var(--border-strong);">${fmtPct(stRow.avg_pct)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="grid-7-5">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Attendance % vs Academic Score Correlation</h3>
            <div class="card-subtitle">Each dot represents a student — click any dot to open their 360° profile</div>
          </div>
          <span class="badge badge-primary">Pearson r = ${data.attendance_marks_correlation}</span>
        </div>
        <div class="card-pad"><div class="chart-box" id="anScatter"></div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Cohort Breakdown</h3>
            <div class="card-subtitle">School, Gender, and House comparisons</div>
          </div>
        </div>
        <div class="card-pad" style="display:flex;flex-direction:column;gap:18px;">
          <div>
            <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;color:var(--text-muted);margin-bottom:8px;">By School</div>
            <div id="anSchoolBars"></div>
          </div>
          <div>
            <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;color:var(--text-muted);margin-bottom:8px;">By House</div>
            <div id="anHouseBars"></div>
          </div>
          <div>
            <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;color:var(--text-muted);margin-bottom:8px;">By Gender</div>
            <div id="anGenderBars"></div>
          </div>
        </div>
      </div>
    </div>

    <div class="card mb-16">
      <div class="card-header">
        <div>
          <h3 class="card-title">Standard-wise Master Summary Table</h3>
          <div class="card-subtitle">Aggregated academic, attendance, and financial metrics for Standards 1 to 10</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Standard</th><th class="num">Students</th><th class="num">Divs</th><th class="num">Avg %</th><th class="num">Min–Max</th><th class="num">Pass %</th><th class="num">Distinction %</th><th class="num">Att. %</th><th class="num">Fee Paid</th><th class="num">Collection %</th></tr></thead>
          <tbody>
            ${data.by_standard.map((r) => `
              <tr>
                <td><strong>Standard ${r.standard}</strong></td>
                <td class="num">${r.students}</td>
                <td class="num">${r.divisions}</td>
                <td class="num"><strong>${fmtPct(r.avg_pct)}</strong></td>
                <td class="num cell-sub">${r.min_pct != null ? `${r.min_pct}% – ${r.max_pct}%` : '—'}</td>
                <td class="num">${fmtPct(r.pass_rate)}</td>
                <td class="num">${fmtPct(r.distinction_rate)}</td>
                <td class="num">${fmtPct(r.attendance_pct)}</td>
                <td class="num">${fmtMoney(r.fee_paid)}</td>
                <td class="num"><strong>${fmtPct(r.fee_collection_pct)}</strong></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Division-wise Comparison</h3>
          <div class="card-subtitle">Click any class section to view its students, subjects, and teachers</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Class</th><th>School</th><th>Class Teacher</th><th class="num">Students</th><th class="num">Avg %</th><th class="num">Pass %</th><th class="num">Attendance %</th></tr></thead>
          <tbody>
            ${data.by_division.map((d) => `
              <tr class="clickable" data-open-class="${d.class_id}">
                <td><span class="badge badge-primary">Std ${d.standard}-${esc(d.division)}</span></td>
                <td>${esc(d.school_name)}</td>
                <td>${esc(d.class_teacher || '—')}</td>
                <td class="num">${d.students}</td>
                <td class="num"><strong>${fmtPct(d.avg_pct)}</strong></td>
                <td class="num">${fmtPct(d.pass_rate)}</td>
                <td class="num">${fmtPct(d.attendance_pct)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  renderBarChart(document.getElementById('anStdGrouped'), {
    labels: data.by_standard.map((s) => `S${s.standard}`),
    series: [
      { name: 'Avg Score', color: '#4f46e5', values: data.by_standard.map((s) => s.avg_pct || 0) },
      { name: 'Pass Rate', color: '#10b981', values: data.by_standard.map((s) => s.pass_rate || 0) },
      { name: 'Distinction', color: '#0ea5e9', values: data.by_standard.map((s) => s.distinction_rate || 0) },
    ],
    height: 255,
    yMin: 0,
    yMax: 100,
    unit: '%',
  });

  renderLineChart(document.getElementById('anYoyChart'), {
    labels: stds.map((n) => `Std ${n}`),
    series: sessions.map((sess, i) => ({
      name: sess,
      color: yoyColors[i % yoyColors.length],
      values: stds.map((std) => data.yoy.find((r) => r.session_name === sess && r.standard === std)?.avg_pct || 0),
    })),
    height: 255,
    yMin: 50,
    yMax: 95,
    unit: '%',
    fillArea: false,
  });

  renderScatterPlot(document.getElementById('anScatter'), data.scatter, {
    height: 280,
    onClickPoint: (studentId) => ctx.openStudentProfile(studentId, ctx),
  });

  renderHorizontalBars(document.getElementById('anSchoolBars'), data.by_school.map((s) => ({
    label: s.name,
    value: s.avg_pct || 0,
    color: '#4f46e5',
  })));
  const houseColors = { Emerald: '#059669', Sapphire: '#0284c7', Crimson: '#e11d48', Amber: '#d97706' };
  renderHorizontalBars(document.getElementById('anHouseBars'), data.by_house.map((h) => ({
    label: `${h.house} (${h.students})`,
    value: h.avg_pct || 0,
    color: houseColors[h.house] || '#64748b',
  })));
  renderHorizontalBars(document.getElementById('anGenderBars'), data.by_gender.map((g, i) => ({
    label: `${g.gender} (${g.students})`,
    value: g.avg_pct || 0,
    color: i === 0 ? '#7c3aed' : '#0ea5e9',
  })));

  container.querySelector('#anExportBtn')?.addEventListener('click', () => downloadExport('analytics', filters));
  container.querySelectorAll('[data-open-class]').forEach((row) => {
    row.addEventListener('click', () => ctx.openClassDetail(Number(row.dataset.openClass), ctx));
  });
}
