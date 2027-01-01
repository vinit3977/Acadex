// Classic (non-module) fallback so double-clicking public/index.html (file://)
// immediately displays the EduCore Executive Home Dashboard instead of a blocking notice.
(function () {
  if (window.location.protocol !== 'file:') return;

  // If the live local server is already running, jump straight to it.
  function tryRedirectLive() {
    if (typeof fetch !== 'function') return;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 700) : null;
    fetch('http://127.0.0.1:3000/healthz', ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (r && r.ok) window.location.replace('http://localhost:3000');
      })
      .catch(function () {
        if (timer) clearTimeout(timer);
      });
  }

  function applyTheme(mode) {
    try { localStorage.setItem('educore-theme', mode); } catch (e) {}
    var resolved = mode === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : mode;
    document.documentElement.setAttribute('data-theme', resolved);
    var sun = document.getElementById('themeIconSun');
    var moon = document.getElementById('themeIconMoon');
    if (sun && moon) {
      sun.classList.toggle('hidden', resolved === 'dark');
      moon.classList.toggle('hidden', resolved !== 'dark');
    }
  }

  function barChartSvg(labels, valuesA, valuesB, colorA, colorB) {
    var W = 560, H = 225, pl = 42, pr = 14, pt = 18, pb = 32;
    var pw = W - pl - pr, ph = H - pt - pb;
    var grid = '';
    for (var i = 0; i <= 4; i++) {
      var v = i * 25, y = pt + ph - (v / 100) * ph;
      grid += '<line x1="' + pl + '" y1="' + y + '" x2="' + (W - pr) + '" y2="' + y + '" stroke="var(--chart-grid)" stroke-dasharray="' + (i === 0 ? '' : '3,3') + '" />';
      grid += '<text x="' + (pl - 7) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="var(--chart-axis)">' + v + '%</text>';
    }
    var slot = pw / labels.length;
    var bars = '';
    for (var idx = 0; idx < labels.length; idx++) {
      var cx = pl + slot * idx + slot / 2;
      var bw = Math.min(14, slot * 0.34);
      var hA = (valuesA[idx] / 100) * ph, hB = (valuesB[idx] / 100) * ph;
      bars += '<rect x="' + (cx - bw - 1.5) + '" y="' + (pt + ph - hA) + '" width="' + bw + '" height="' + hA + '" rx="3" fill="' + colorA + '" />';
      bars += '<rect x="' + (cx + 1.5) + '" y="' + (pt + ph - hB) + '" width="' + bw + '" height="' + hB + '" rx="3" fill="' + colorB + '" />';
      bars += '<text x="' + cx + '" y="' + (H - 11) + '" text-anchor="middle" font-size="11" fill="var(--chart-label)">' + labels[idx] + '</text>';
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;">' + grid + bars + '</svg>' +
      '<div class="chart-legend"><span><span class="legend-dot" style="background:' + colorA + '"></span>Avg Score</span><span><span class="legend-dot" style="background:' + colorB + '"></span>Attendance</span></div>';
  }

  function lineChartSvg(labels, values) {
    var W = 560, H = 215, pl = 42, pr = 16, pt = 18, pb = 30;
    var pw = W - pl - pr, ph = H - pt - pb, minV = 75, maxV = 100;
    var grid = '';
    for (var i = 0; i <= 5; i++) {
      var v = minV + i * 5, y = pt + ph - ((v - minV) / (maxV - minV)) * ph;
      grid += '<line x1="' + pl + '" y1="' + y + '" x2="' + (W - pr) + '" y2="' + y + '" stroke="var(--chart-grid)" stroke-dasharray="' + (i === 0 ? '' : '3,3') + '" />';
      grid += '<text x="' + (pl - 7) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="var(--chart-axis)">' + v + '%</text>';
    }
    var pts = [];
    for (var k = 0; k < values.length; k++) {
      var x = pl + (k / (values.length - 1)) * pw;
      var py = pt + ph - ((values[k] - minV) / (maxV - minV)) * ph;
      pts.push([x, py]);
    }
    var lineD = pts.map(function (p, n) { return (n === 0 ? 'M' : 'L') + p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    var areaD = lineD + ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + (pt + ph) + ' L' + pts[0][0].toFixed(1) + ',' + (pt + ph) + ' Z';
    var dots = pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" fill="var(--bg-surface)" stroke="#0d9488" stroke-width="2" />'; }).join('');
    var xl = labels.map(function (l, n) {
      return n % 2 === 0 || n === labels.length - 1
        ? '<text x="' + pts[n][0] + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10.5" fill="var(--chart-axis)">' + l + '</text>'
        : '';
    }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;">' +
      grid + '<path d="' + areaD + '" fill="rgba(13,148,136,0.14)" />' +
      '<path d="' + lineD + '" fill="none" stroke="#0d9488" stroke-width="2.4" stroke-linejoin="round" />' +
      dots + xl + '</svg>';
  }

  function donutSvg() {
    var segs = [
      { l: 'Grade A+ / A', v: 46, c: '#059669' },
      { l: 'Grade B+ / B', v: 36, c: '#0284c7' },
      { l: 'Grade C / D', v: 16, c: '#d97706' },
      { l: 'Grade F', v: 2, c: '#e11d48' },
    ];
    var r = 64, cx = 86, cy = 86, circ = 2 * Math.PI * r, off = 0;
    var arcs = segs.map(function (s) {
      var len = (s.v / 100) * circ;
      var a = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + s.c + '" stroke-width="22" stroke-dasharray="' + len.toFixed(1) + ' ' + circ.toFixed(1) + '" stroke-dashoffset="' + (-off).toFixed(1) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" />';
      off += len;
      return a;
    }).join('');
    var leg = segs.map(function (s) {
      return '<div style="display:flex;justify-content:space-between;gap:12px;font-size:12.5px;padding:3px 0;"><span style="display:flex;align-items:center;gap:7px;"><span style="width:9px;height:9px;border-radius:3px;background:' + s.c + ';"></span><span style="color:var(--chart-label);font-weight:600;">' + s.l + '</span></span><strong class="num">' + s.v + '%</strong></div>';
    }).join('');
    return '<div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;justify-content:center;">' +
      '<svg width="172" height="172" viewBox="0 0 172 172" style="width:172px;height:172px;flex-shrink:0;">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--chart-donut-bg)" stroke-width="22" />' +
      arcs +
      '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="21" font-weight="800" fill="var(--text-primary)">98.0%</text>' +
      '<text x="' + cx + '" y="' + (cy + 15) + '" text-anchor="middle" font-size="11" fill="var(--chart-axis)" font-weight="600">Pass Rate</text></svg>' +
      '<div style="flex:1;min-width:140px;">' + leg + '</div></div>';
  }

  function renderHome() {
    var content = document.getElementById('contentArea');
    if (!content) return;

    var sessSel = document.getElementById('globalSessionSelect');
    if (sessSel) sessSel.innerHTML = '<option>2026-27 (Active)</option><option>2025-26</option>';
    var schSel = document.getElementById('globalSchoolSelect');
    if (schSel) schSel.innerHTML = '<option>All Schools</option><option>Oakridge Public School</option><option>Silverpine Academy</option>';
    var meta = document.getElementById('sidebarDbMeta');
    if (meta) meta.textContent = '450 students · 16,560 marks · Preview';

    var subjBars = [
      ['Art & Craft', 81.2, '#ec4899'],
      ['Computer Basics', 79.4, '#7c3aed'],
      ['Computer Science', 77.1, '#6366f1'],
      ['English', 75.6, '#2563eb'],
      ['Environmental Studies', 75.2, '#059669'],
      ['Hindi', 74.0, '#d97706'],
      ['Social Studies', 71.8, '#b45309'],
      ['Mathematics', 69.5, '#0284c7'],
    ].map(function (it) {
      return '<div style="display:grid;grid-template-columns:145px 1fr 52px;align-items:center;gap:10px;margin-bottom:10px;">' +
        '<div style="font-size:12.5px;font-weight:600;color:var(--chart-label);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + it[0] + '</div>' +
        '<div style="height:9px;background:var(--chart-track);border-radius:99px;overflow:hidden;"><div style="width:' + it[1] + '%;height:100%;background:' + it[2] + ';border-radius:99px;"></div></div>' +
        '<div class="num" style="font-size:12.5px;font-weight:700;text-align:right;">' + it[1].toFixed(1) + '%</div></div>';
    }).join('');

    content.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">District Executive Overview</h1>' +
          '<p class="page-subtitle">Welcome back, <strong>Dr. Eleanor Brooks</strong> · All District Schools · Session 2026-27 · Standards 1 to 10</p>' +
        '</div>' +
        '<div class="header-actions">' +
          '<a class="btn btn-secondary" href="http://localhost:3000" style="text-decoration:none;">Connect Live DB</a>' +
        '</div>' +
      '</div>' +

      '<div class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Total Enrollment</span><span class="kpi-icon indigo">ST</span></div><div class="kpi-value">450</div><div class="kpi-foot">30 sections · 2 schools</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Mean GPA &amp; Score</span><span class="kpi-icon emerald">GP</span></div><div class="kpi-value">2.0 <span style="font-size:14px;font-weight:600;color:var(--text-muted);">/ 4.0</span></div><div class="kpi-foot">73.6% avg · <strong>98.0%</strong> pass rate</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Student Attendance</span><span class="kpi-icon amber">AT</span></div><div class="kpi-value">91.8%</div><div class="kpi-foot">Faculty att. 96.1% · 8 flagged</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Faculty &amp; Ratio</span><span class="kpi-icon sky">FT</span></div><div class="kpi-value">36</div><div class="kpi-foot">12.5:1 student–teacher ratio</div></div>' +
        '<div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Budget Collection</span><span class="kpi-icon rose">₹</span></div><div class="kpi-value">71.3%</div><div class="kpi-foot">₹2.30 Cr collected · 79 overdue</div></div>' +
      '</div>' +

      '<div class="grid-8-4">' +
        '<div class="card"><div class="card-header"><div><h3 class="card-title">Standard-wise Performance &amp; Attendance (Std 1–10)</h3><div class="card-subtitle">Average exam score compared with daily attendance</div></div></div>' +
          '<div class="card-pad">' + barChartSvg(['S1','S2','S3','S4','S5','S6','S7','S8','S9','S10'], [78,76.8,75.9,74.8,74.1,73.2,72.4,71.6,70.5,69.4], [93.2,92.8,92.4,92.1,91.9,91.5,91.2,90.9,90.4,89.8], '#2563eb', '#0d9488') + '</div></div>' +
        '<div class="card"><div class="card-header"><div><h3 class="card-title">Grade Distribution</h3><div class="card-subtitle">Across all recorded exam papers</div></div></div>' +
          '<div class="card-pad chart-center">' + donutSvg() + '</div></div>' +
      '</div>' +

      '<div class="grid-7-5">' +
        '<div class="card"><div class="card-header"><div><h3 class="card-title">Daily Student Attendance Trend</h3><div class="card-subtitle">Recent recorded school days (Present + Late %)</div></div></div>' +
          '<div class="card-pad">' + lineChartSvg(['12-10','12-12','12-15','12-17','12-19','12-22','12-24','12-26','12-29','12-30'], [90.8,91.6,92.4,91.1,92.0,92.8,91.5,92.3,91.9,92.6]) + '</div></div>' +
        '<div class="card"><div class="card-header"><div><h3 class="card-title">Subject-wise Average Scores</h3><div class="card-subtitle">Ranked from highest to lowest</div></div></div>' +
          '<div class="card-pad">' + subjBars + '</div></div>' +
      '</div>' +

      '<div class="card"><div class="card-header"><div><h3 class="card-title">Top Performing Students</h3><div class="card-subtitle">Snapshot from EduCore SQLite database — launch <code>start-acadex.bat</code> for full live interactivity</div></div></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Student</th><th>Class</th><th>School</th><th class="num">Avg %</th><th class="num">Attendance</th></tr></thead><tbody>' +
          '<tr><td class="cell-primary">Varun Kapoor</td><td><span class="badge badge-primary">Std 1-A</span></td><td>Oakridge Public School</td><td class="num"><strong style="color:var(--success)">92.0%</strong></td><td class="num">96.7%</td></tr>' +
          '<tr><td class="cell-primary">Ananya Joshi</td><td><span class="badge badge-primary">Std 4-A</span></td><td>Oakridge Public School</td><td class="num"><strong style="color:var(--success)">91.4%</strong></td><td class="num">96.2%</td></tr>' +
          '<tr><td class="cell-primary">Aarav Sharma</td><td><span class="badge badge-primary">Std 6-A</span></td><td>Silverpine Academy</td><td class="num"><strong style="color:var(--success)">90.8%</strong></td><td class="num">95.5%</td></tr>' +
          '<tr><td class="cell-primary">Diya Kulkarni</td><td><span class="badge badge-primary">Std 8-A</span></td><td>Oakridge Public School</td><td class="num"><strong style="color:var(--success)">89.6%</strong></td><td class="num">94.8%</td></tr>' +
        '</tbody></table></div></div>';

    // Wire theme toggle & mobile menu in fallback mode
    var themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn && !themeBtn.dataset.fbBound) {
      themeBtn.dataset.fbBound = '1';
      themeBtn.addEventListener('click', function () {
        applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
      });
    }
    var menuBtn = document.getElementById('mobileMenuBtn');
    var sidebar = document.getElementById('sidebar');
    var backdrop = document.getElementById('sidebarBackdrop');
    if (menuBtn && !menuBtn.dataset.fbBound) {
      menuBtn.dataset.fbBound = '1';
      menuBtn.addEventListener('click', function () {
        sidebar.classList.toggle('open');
        backdrop.classList.toggle('hidden', !sidebar.classList.contains('open'));
      });
    }
    if (backdrop && !backdrop.dataset.fbBound) {
      backdrop.dataset.fbBound = '1';
      backdrop.addEventListener('click', function () {
        sidebar.classList.remove('open');
        backdrop.classList.add('hidden');
      });
    }
    applyTheme(localStorage.getItem('educore-theme') || 'light');
  }

  tryRedirectLive();
  document.addEventListener('DOMContentLoaded', renderHome);
})();
