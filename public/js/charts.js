// Lightweight, zero-dependency, interactive SVG Chart Library with Hover Tooltips & Plot Clipping

const tt = () => document.getElementById('chartTooltip');

function escTip(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function showTooltip(evt, html) {
  const el = tt();
  if (!el) return;
  el.innerHTML = html;
  el.classList.remove('hidden');
  const rect = el.getBoundingClientRect();
  const x = Math.min(evt.clientX + 14, window.innerWidth - (rect.width || 220) - 12);
  const y = evt.clientY - (rect.height || 52) - 12;
  el.style.left = `${Math.max(8, x)}px`;
  el.style.top = `${y < 8 ? evt.clientY + 18 : y}px`;
}

export function hideTooltip() {
  const el = tt();
  if (el) el.classList.add('hidden');
}

function attachTooltips(container) {
  container.querySelectorAll('[data-tip]').forEach((node) => {
    node.addEventListener('mouseenter', (e) => showTooltip(e, node.getAttribute('data-tip')));
    node.addEventListener('mousemove', (e) => showTooltip(e, node.getAttribute('data-tip')));
    node.addEventListener('mouseleave', hideTooltip);
    node.addEventListener('click', hideTooltip);
  });
}

// Grouped / Single Vertical Bar Chart
export function renderBarChart(container, {
  labels = [],
  series = [],
  height = 240,
  yMin = 0,
  yMax = 100,
  unit = '%',
  showValues = false,
  formatVal = null,
}) {
  if (!container) return;
  if (!labels.length) {
    container.innerHTML = '<div class="empty-state">No data available</div>';
    return;
  }
  const W = Math.max(container.clientWidth || 560, 320);
  const H = height;
  const pad = { top: 22, right: 16, bottom: 34, left: 48 };
  const pw = W - pad.left - pad.right;
  const ph = H - pad.top - pad.bottom;

  const autoMax = yMax ?? Math.max(...series.flatMap((s) => s.values), 1);
  const maxV = autoMax <= 0 ? 100 : autoMax;
  const minV = yMin || 0;
  const range = Math.max(maxV - minV, 1);

  const yPos = (v) => pad.top + ph - ((clamp(v, minV, maxV) - minV) / range) * ph;
  const fmt = formatVal || ((v) => `${Number(v || 0).toFixed(1)}${unit}`);
  const tickLbl = (tv) => unit === 'k' ? `₹${Math.round(tv)}k` : unit === '%' ? `${Math.round(tv)}%` : `${Math.round(tv)}${unit}`;

  const ticks = 4;
  let gridSvg = '';
  for (let i = 0; i <= ticks; i++) {
    const tv = minV + (range / ticks) * i;
    const ty = yPos(tv);
    gridSvg += `<line x1="${pad.left}" y1="${ty}" x2="${W - pad.right}" y2="${ty}" stroke="var(--chart-grid)" stroke-dasharray="${i === 0 ? '' : '3,3'}" />`;
    gridSvg += `<text x="${pad.left - 8}" y="${ty + 4}" text-anchor="end" font-size="11" fill="var(--chart-axis)">${tickLbl(tv)}</text>`;
  }

  const slot = pw / labels.length;
  const groupW = Math.min(slot * 0.72, series.length * 28 + 10);
  const barGap = series.length > 1 ? 3 : 0;
  const barW = Math.max(6, (groupW - barGap * (series.length - 1)) / Math.max(series.length, 1));

  let barsSvg = '';
  labels.forEach((lbl, li) => {
    const cx = pad.left + slot * li + slot / 2;
    const startX = cx - groupW / 2;
    series.forEach((ser, si) => {
      const v = Number(ser.values[li] ?? 0);
      const bx = startX + si * (barW + barGap);
      const by = yPos(v);
      const bh = Math.max(2, pad.top + ph - by);
      const tip = `<strong>${escTip(lbl)}</strong><br/><span style="color:${ser.color}">●</span> ${escTip(ser.name)}: <strong>${escTip(fmt(v))}</strong>`;
      barsSvg += `<rect x="${bx}" y="${by}" width="${barW}" height="${bh}" rx="4" fill="${ser.color}" opacity="0.92" style="cursor:pointer;transition:opacity 0.12s;" onmouseenter="this.style.opacity='1'" onmouseleave="this.style.opacity='0.92'" data-tip="${tip.replace(/"/g, '&quot;')}" />`;
      if (showValues && series.length === 1) {
        barsSvg += `<text x="${bx + barW / 2}" y="${Math.max(12, by - 5)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--chart-label)">${v.toFixed(0)}${unit}</text>`;
      }
    });
    barsSvg += `<text x="${cx}" y="${H - 12}" text-anchor="middle" font-size="11" fill="var(--chart-label)" font-weight="500">${escTip(lbl)}</text>`;
  });

  const legend = series.length > 1
    ? `<div class="chart-legend">${series.map((s) => `<span><span class="legend-dot" style="background:${s.color}"></span>${escTip(s.name)}</span>`).join('')}</div>`
    : '';

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;" preserveAspectRatio="xMidYMid meet">${gridSvg}${barsSvg}</svg>${legend}`;
  attachTooltips(container);
}

// Area / Line Chart with Safe Auto-Bounds & Plot Clipping
export function renderLineChart(container, {
  labels = [],
  series = [],
  height = 230,
  yMin = null,
  yMax = 100,
  unit = '%',
  fillArea = true,
}) {
  if (!container) return;
  if (!labels.length) {
    container.innerHTML = '<div class="empty-state">No trend data available</div>';
    return;
  }
  const W = Math.max(container.clientWidth || 540, 320);
  const H = height;
  const pad = { top: 18, right: 18, bottom: 32, left: 46 };
  const pw = W - pad.left - pad.right;
  const ph = H - pad.top - pad.bottom;

  const allVals = series.flatMap((s) => s.values.map(Number)).filter((v) => !Number.isNaN(v));
  const dataMin = allVals.length ? Math.min(...allVals) : 0;
  const dataMax = allVals.length ? Math.max(...allVals) : 100;
  // Never clip actual data below yMin or above yMax
  const minV = yMin !== null ? Math.min(yMin, Math.floor((dataMin - 4) / 5) * 5) : Math.max(0, Math.floor((dataMin - 8) / 5) * 5);
  const maxV = yMax !== null ? Math.max(yMax, Math.ceil((dataMax + 3) / 5) * 5) : Math.min(100, Math.ceil((dataMax + 5) / 5) * 5);
  const range = Math.max(maxV - minV, 1);

  const xPos = (i) => pad.left + (labels.length === 1 ? pw / 2 : (i / (labels.length - 1)) * pw);
  const yPos = (v) => pad.top + ph - ((clamp(v, minV, maxV) - minV) / range) * ph;

  const clipId = `cp_${Math.random().toString(36).slice(2, 8)}`;

  let gridSvg = '';
  for (let i = 0; i <= 4; i++) {
    const tv = minV + (range / 4) * i;
    const ty = yPos(tv);
    gridSvg += `<line x1="${pad.left}" y1="${ty}" x2="${W - pad.right}" y2="${ty}" stroke="var(--chart-grid)" stroke-dasharray="${i === 0 ? '' : '3,3'}" />`;
    gridSvg += `<text x="${pad.left - 8}" y="${ty + 4}" text-anchor="end" font-size="11" fill="var(--chart-axis)">${Math.round(tv)}${unit}</text>`;
  }

  const labelStep = Math.max(1, Math.ceil(labels.length / 8));
  let xLabelsSvg = '';
  labels.forEach((lbl, i) => {
    if (i % labelStep === 0 || i === labels.length - 1) {
      xLabelsSvg += `<text x="${xPos(i)}" y="${H - 10}" text-anchor="middle" font-size="10.5" fill="var(--chart-axis)">${escTip(lbl)}</text>`;
    }
  });

  let defsSvg = `<defs><clipPath id="${clipId}"><rect x="${pad.left - 6}" y="${pad.top - 6}" width="${pw + 12}" height="${ph + 12}" /></clipPath>`;
  let pathsSvg = '';
  let dotsSvg = '';
  series.forEach((ser, si) => {
    const gid = `lg_${si}_${Math.random().toString(36).slice(2, 7)}`;
    defsSvg += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${ser.color}" stop-opacity="0.22"/><stop offset="100%" stop-color="${ser.color}" stop-opacity="0.01"/></linearGradient>`;
    const pts = ser.values.map((v, i) => [xPos(i), yPos(Number(v))]);
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    if (fillArea && series.length === 1 && pts.length > 1) {
      const areaD = `${lineD} L${pts[pts.length - 1][0].toFixed(1)},${pad.top + ph} L${pts[0][0].toFixed(1)},${pad.top + ph} Z`;
      pathsSvg += `<path d="${areaD}" fill="url(#${gid})" />`;
    }
    pathsSvg += `<path d="${lineD}" fill="none" stroke="${ser.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />`;
    pts.forEach((p, i) => {
      const v = Number(ser.values[i]);
      const tip = `<strong>${escTip(labels[i])}</strong><br/><span style="color:${ser.color}">●</span> ${escTip(ser.name)}: <strong>${v.toFixed(1)}${unit}</strong>`;
      dotsSvg += `<circle cx="${p[0]}" cy="${p[1]}" r="3.8" fill="var(--bg-surface)" stroke="${ser.color}" stroke-width="2.1" style="cursor:pointer" data-tip="${tip.replace(/"/g, '&quot;')}" />`;
    });
  });
  defsSvg += '</defs>';

  const legend = series.length > 1
    ? `<div class="chart-legend">${series.map((s) => `<span><span class="legend-dot" style="background:${s.color}"></span>${escTip(s.name)}</span>`).join('')}</div>`
    : '';

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;">${defsSvg}${gridSvg}${xLabelsSvg}<g clip-path="url(#${clipId})">${pathsSvg}${dotsSvg}</g></svg>${legend}`;
  attachTooltips(container);
}

// Horizontal Bar Chart
export function renderHorizontalBars(container, items = [], { unit = '%', maxVal = 100 } = {}) {
  if (!container) return;
  if (!items.length) {
    container.innerHTML = '<div class="empty-state">No data available</div>';
    return;
  }
  const m = maxVal || Math.max(...items.map((i) => i.value), 1);
  container.innerHTML = `<div style="display:flex;flex-direction:column;gap:11px;">${items.map((it) => {
    const pct = clamp((Number(it.value || 0) / m) * 100, 2, 100);
    const disp = it.display || `${Number(it.value || 0).toFixed(1)}${unit}`;
    const tip = `${escTip(it.label)}: <strong>${escTip(disp)}</strong>`;
    return `
      <div style="display:grid;grid-template-columns:140px 1fr 56px;align-items:center;gap:10px;cursor:default;" data-tip="${tip.replace(/"/g, '&quot;')}">
        <div style="font-size:12.5px;font-weight:600;color:var(--chart-label);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escTip(it.label)}">${escTip(it.label)}</div>
        <div style="height:9px;background:var(--chart-track);border-radius:99px;overflow:hidden;">
          <div style="width:${pct}%;height:100%;background:${it.color || 'var(--primary)'};border-radius:99px;transition:width 0.3s ease;"></div>
        </div>
        <div class="num" style="font-size:12.5px;font-weight:700;text-align:right;color:var(--text-primary);">${escTip(disp)}</div>
      </div>`;
  }).join('')}</div>`;
  attachTooltips(container);
}

// Donut Chart
export function renderDonutChart(container, segments = [], { centerValue = '', centerLabel = '', size = 180 } = {}) {
  if (!container) return;
  const total = segments.reduce((s, x) => s + Number(x.value || 0), 0);
  if (!total) {
    container.innerHTML = '<div class="empty-state">No data available</div>';
    return;
  }
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 20;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const arcs = segments.filter((s) => s.value > 0).map((s) => {
    const frac = s.value / total;
    const len = frac * circ;
    const tip = `<strong>${escTip(s.label)}</strong>: ${Number(s.value).toLocaleString('en-IN')} (${(frac * 100).toFixed(1)}%)`;
    const svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="23"
      stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"
      transform="rotate(-90 ${cx} ${cy})" style="cursor:pointer;transition:opacity 0.12s;" onmouseenter="this.style.opacity='0.8'" onmouseleave="this.style.opacity='1'" data-tip="${tip.replace(/"/g, '&quot;')}" />`;
    offset += len;
    return svg;
  }).join('');

  const legend = segments.map((s) => {
    const pct = total ? ((s.value / total) * 100).toFixed(1) : '0.0';
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12.5px;padding:3.5px 0;">
      <span style="display:flex;align-items:center;gap:7px;min-width:0;"><span style="width:9px;height:9px;border-radius:3px;background:${s.color};display:inline-block;flex-shrink:0;"></span><span style="font-weight:600;color:var(--chart-label);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escTip(s.label)}</span></span>
      <span class="num" style="color:var(--text-muted);white-space:nowrap;"><strong style="color:var(--text-primary);">${Number(s.value).toLocaleString('en-IN')}</strong> · ${pct}%</span>
    </div>`;
  }).join('');

  container.innerHTML = `
    <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;justify-content:center;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="width:${size}px;height:${size}px;flex-shrink:0;">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--chart-donut-bg)" stroke-width="23" />
        ${arcs}
        <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="21" font-weight="800" fill="var(--text-primary)">${escTip(centerValue)}</text>
        <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="11" fill="var(--chart-axis)" font-weight="600">${escTip(centerLabel)}</text>
      </svg>
      <div style="flex:1;min-width:145px;">${legend}</div>
    </div>`;
  attachTooltips(container);
}

// Scatter Plot (Attendance vs Performance with Clipped Regression Trendline)
export function renderScatterPlot(container, points = [], { height = 270, onClickPoint = null } = {}) {
  if (!container) return;
  if (!points.length) {
    container.innerHTML = '<div class="empty-state">No scatter data available</div>';
    return;
  }
  const W = Math.max(container.clientWidth || 560, 320);
  const H = height;
  const pad = { top: 20, right: 20, bottom: 40, left: 52 };
  const pw = W - pad.left - pad.right;
  const ph = H - pad.top - pad.bottom;

  const xMin = 45, xMax = 100, yMin = 20, yMax = 100;
  const xPos = (v) => pad.left + ((clamp(v, xMin, xMax) - xMin) / (xMax - xMin)) * pw;
  const yPos = (v) => pad.top + ph - ((clamp(v, yMin, yMax) - yMin) / (yMax - yMin)) * ph;

  const clipId = `scp_${Math.random().toString(36).slice(2, 8)}`;

  let gridSvg = '';
  for (let y = 20; y <= 100; y += 20) {
    const ty = yPos(y);
    gridSvg += `<line x1="${pad.left}" y1="${ty}" x2="${W - pad.right}" y2="${ty}" stroke="var(--chart-grid)" stroke-dasharray="3,3" />`;
    gridSvg += `<text x="${pad.left - 8}" y="${ty + 4}" text-anchor="end" font-size="11" fill="var(--chart-axis)">${y}%</text>`;
  }
  for (let x = 50; x <= 100; x += 10) {
    const tx = xPos(x);
    gridSvg += `<line x1="${tx}" y1="${pad.top}" x2="${tx}" y2="${pad.top + ph}" stroke="var(--chart-grid-subtle)" />`;
    gridSvg += `<text x="${tx}" y="${H - 20}" text-anchor="middle" font-size="11" fill="var(--chart-axis)">${x}%</text>`;
  }
  gridSvg += `<text x="${pad.left + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--chart-label)">Attendance %</text>`;
  gridSvg += `<text x="14" y="${pad.top + ph / 2}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--chart-label)" transform="rotate(-90 14 ${pad.top + ph / 2})">Avg Score %</text>`;

  // Unclamped regression line clipped to plot area
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.attendance_pct, 0) / n;
  const my = points.reduce((s, p) => s + p.avg_pct, 0) / n;
  let num = 0, den = 0;
  points.forEach((p) => { num += (p.attendance_pct - mx) * (p.avg_pct - my); den += (p.attendance_pct - mx) ** 2; });
  const slope = den ? num / den : 0;
  const intercept = my - slope * mx;
  const rawY = (x) => pad.top + ph - (((slope * x + intercept) - yMin) / (yMax - yMin)) * ph;
  const trendSvg = `<line x1="${xPos(xMin)}" y1="${rawY(xMin)}" x2="${xPos(xMax)}" y2="${rawY(xMax)}" stroke="#4f46e5" stroke-width="2" stroke-dasharray="6,4" opacity="0.7" />`;

  const dotsSvg = points.map((p) => {
    const color = p.avg_pct < 50 || p.attendance_pct < 75 ? '#e11d48' : p.avg_pct >= 80 ? '#059669' : '#0284c7';
    const tip = `<strong>${escTip(p.full_name)}</strong> (Std ${p.standard}-${escTip(p.division)})<br/>Attendance: <strong>${p.attendance_pct}%</strong><br/>Average Score: <strong>${p.avg_pct}%</strong>`;
    return `<circle cx="${xPos(p.attendance_pct)}" cy="${yPos(p.avg_pct)}" r="5" fill="${color}" fill-opacity="0.76" stroke="#fff" stroke-width="1.3" style="cursor:pointer" data-sid="${p.id}" data-tip="${tip.replace(/"/g, '&quot;')}" />`;
  }).join('');

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;">
    <defs><clipPath id="${clipId}"><rect x="${pad.left}" y="${pad.top}" width="${pw}" height="${ph}" /></clipPath></defs>
    ${gridSvg}
    <g clip-path="url(#${clipId})">${trendSvg}${dotsSvg}</g>
  </svg>
    <div class="chart-legend">
      <span><span class="legend-dot" style="background:#059669"></span>High Performing (≥80%)</span>
      <span><span class="legend-dot" style="background:#0284c7"></span>On Track</span>
      <span><span class="legend-dot" style="background:#e11d48"></span>At-Risk (&lt;50% score or &lt;75% att.)</span>
    </div>`;
  attachTooltips(container);
  if (onClickPoint) {
    container.querySelectorAll('circle[data-sid]').forEach((c) => {
      c.addEventListener('click', () => {
        hideTooltip();
        onClickPoint(Number(c.getAttribute('data-sid')));
      });
    });
  }
}
