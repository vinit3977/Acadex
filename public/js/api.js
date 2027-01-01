// Shared API client, formatting helpers, UI modal/drawer/toast utilities
import { demoRequest } from './demo-api.js';

const API_BASE = String(window.EDUCORE_API_BASE || '').replace(/\/+$/, '');
let useDemoMode = false;

function buildUrl(path, params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, v);
  }
  const rel = qs.toString() ? `${path}?${qs}` : path;
  return API_BASE ? `${API_BASE}${rel}` : rel;
}

export async function apiGet(path, params = {}) {
  if (useDemoMode) return demoRequest('GET', path, params);
  try {
    const res = await fetch(buildUrl(path, params));
    const ct = res.headers.get('content-type') || '';
    // Static hosts (GitHub Pages / Netlify / Vercel) return 404 or index.html for /api/*
    if (!res.ok || !ct.includes('application/json')) {
      if (!API_BASE && (res.status === 404 || res.status === 405 || ct.includes('text/html'))) {
        useDemoMode = true;
        return demoRequest('GET', path, params);
      }
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || `Request failed (${res.status})`);
    }
    return res.json();
  } catch (err) {
    if (!API_BASE && err.name === 'TypeError') {
      useDemoMode = true;
      return demoRequest('GET', path, params);
    }
    throw err;
  }
}

export async function apiSend(method, path, body = {}) {
  if (useDemoMode) return demoRequest(method, path, {}, body);
  const res = await fetch(buildUrl(path), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-IN');
}

export function fmtMoney(n) {
  const v = Number(n || 0);
  if (Math.abs(v) >= 10000000) return `₹${(v / 10000000).toFixed(2)} Cr`;
  if (Math.abs(v) >= 100000) return `₹${(v / 100000).toFixed(2)} L`;
  return `₹${Math.round(v).toLocaleString('en-IN')}`;
}

export function fmtMoneyFull(n) {
  return `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
}

export function fmtPct(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return `${Number(n).toFixed(1)}%`;
}

export function gradeBadge(grade) {
  const g = String(grade || '').toUpperCase();
  if (g === 'A+' || g === 'A') return `<span class="badge badge-success">${esc(g)}</span>`;
  if (g === 'B+' || g === 'B') return `<span class="badge badge-info">${esc(g)}</span>`;
  if (g === 'C' || g === 'D') return `<span class="badge badge-warning">${esc(g)}</span>`;
  return `<span class="badge badge-danger">${esc(g || '—')}</span>`;
}

export function statusBadge(status) {
  const s = String(status || '');
  if (['Paid', 'Present', 'Active', 'Graded', 'Completed', 'PASS'].includes(s)) {
    return `<span class="badge badge-success">${esc(s)}</span>`;
  }
  if (['Partial', 'Late', 'Submitted', 'Half Day', 'Planned'].includes(s)) {
    return `<span class="badge badge-warning">${esc(s)}</span>`;
  }
  if (['Overdue', 'Absent', 'F', 'NEEDS IMPROVEMENT'].includes(s)) {
    return `<span class="badge badge-danger">${esc(s)}</span>`;
  }
  if (['Excused', 'On Leave', 'Pending'].includes(s)) {
    return `<span class="badge badge-info">${esc(s)}</span>`;
  }
  return `<span class="badge badge-neutral">${esc(s)}</span>`;
}

export function pctColor(pct) {
  const v = Number(pct || 0);
  if (v >= 80) return '#059669';
  if (v >= 65) return '#0284c7';
  if (v >= 50) return '#d97706';
  return '#e11d48';
}

const AVATAR_COLORS = ['#4f46e5', '#0284c7', '#059669', '#7c3aed', '#d97706', '#0d9488', '#e11d48', '#2563eb'];
export function avatarHtml(name, large = false) {
  const clean = String(name || '?').trim();
  const parts = clean.split(/\s+/);
  const initials = (parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '');
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) | 0;
  const bg = AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  return `<span class="avatar ${large ? 'avatar-lg' : ''}" style="background:${bg}">${esc(initials.toUpperCase())}</span>`;
}

export function toast(msg, type = 'info') {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function syncOverlayLock() {
  const dOpen = !document.getElementById('drawerBackdrop')?.classList.contains('hidden');
  const mOpen = !document.getElementById('modalBackdrop')?.classList.contains('hidden');
  document.body.classList.toggle('overlay-open', dOpen || mOpen);
}

export function openDrawer(title, subtitle, html) {
  document.getElementById('chartTooltip')?.classList.add('hidden');
  document.getElementById('drawerTitle').textContent = title;
  document.getElementById('drawerSubtitle').textContent = subtitle || '';
  document.getElementById('drawerBody').innerHTML = html;
  document.getElementById('drawerBackdrop').classList.remove('hidden');
  syncOverlayLock();
}

export function closeDrawer() {
  document.getElementById('drawerBackdrop').classList.add('hidden');
  syncOverlayLock();
}

export function openModal(title, html, width) {
  document.getElementById('chartTooltip')?.classList.add('hidden');
  const card = document.getElementById('modalCard');
  card.style.width = width || '';
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = html;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  syncOverlayLock();
}

export function closeModal() {
  document.getElementById('modalBackdrop').classList.add('hidden');
  syncOverlayLock();
}

export function downloadExport(type, params = {}) {
  if (useDemoMode) {
    toast('CSV export requires a live backend server (set window.EDUCORE_API_BASE in js/config.js).', 'info');
    return;
  }
  window.location.href = buildUrl(`/api/export/${type}`, params);
}

export function debounce(fn, ms = 220) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
