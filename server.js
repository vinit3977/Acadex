import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import * as api from './lib/apiHandlers.js';
import * as ent from './lib/enterpriseHandlers.js';
import { handleAssistantQuery } from './lib/assistantHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

const db = getDb();
const seedStatus = seedDatabase(db, { force: false });
ent.ensureEnterpriseTables(db);
if (seedStatus.seeded) {
  console.log('Seeded EduCore database:', seedStatus.stats);
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2_000_000) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function parseQuery(searchParams) {
  const obj = {};
  for (const [k, v] of searchParams.entries()) obj[k] = v;
  return obj;
}

async function handleApi(req, res, url) {
  const method = req.method;
  const pathname = url.pathname;
  const q = parseQuery(url.searchParams);

  try {
    // Meta & Dashboard
    if (method === 'GET' && pathname === '/api/meta') return sendJson(res, 200, api.getMeta(db));
    if (method === 'GET' && pathname === '/api/dashboard') return sendJson(res, 200, api.getDashboard(db, q));

    // Global Search
    if (method === 'GET' && pathname === '/api/search') return sendJson(res, 200, api.handleSearch(db, q));

    // Analytics
    if (method === 'GET' && pathname === '/api/analytics/standards') return sendJson(res, 200, api.getStandardsAnalytics(db, q));

    // Students
    if (method === 'GET' && pathname === '/api/students') return sendJson(res, 200, api.listStudents(db, q));
    if (method === 'POST' && pathname === '/api/students') return sendJson(res, 201, api.createStudent(db, await readBody(req)));
    let m = pathname.match(/^\/api\/students\/(\d+)$/);
    if (m) {
      if (method === 'GET') return sendJson(res, 200, api.getStudentDetail(db, m[1], q));
      if (method === 'PUT') return sendJson(res, 200, api.updateStudent(db, m[1], await readBody(req)));
      if (method === 'DELETE') return sendJson(res, 200, api.deleteStudent(db, m[1]));
    }

    // Schools & Sessions
    if (method === 'GET' && pathname === '/api/schools') return sendJson(res, 200, api.listSchools(db, q));
    if (method === 'POST' && pathname === '/api/schools') return sendJson(res, 201, api.createSchool(db, await readBody(req)));
    if (method === 'POST' && pathname === '/api/sessions') return sendJson(res, 201, api.createSession(db, await readBody(req)));

    // Classes
    if (method === 'GET' && pathname === '/api/classes') return sendJson(res, 200, api.listClasses(db, q));
    m = pathname.match(/^\/api\/classes\/(\d+)$/);
    if (m && method === 'GET') return sendJson(res, 200, api.getClassDetail(db, m[1]));

    // Teachers
    if (method === 'GET' && pathname === '/api/teachers') return sendJson(res, 200, api.listTeachers(db, q));
    if (method === 'POST' && pathname === '/api/teachers') return sendJson(res, 201, api.createTeacher(db, await readBody(req)));
    m = pathname.match(/^\/api\/teachers\/(\d+)$/);
    if (m) {
      if (method === 'GET') return sendJson(res, 200, api.getTeacherDetail(db, m[1], q));
      if (method === 'DELETE') return sendJson(res, 200, api.deleteTeacher(db, m[1]));
    }

    // Academics
    if (method === 'GET' && pathname === '/api/academics/exams') return sendJson(res, 200, api.listExams(db, q));
    if (method === 'GET' && pathname === '/api/academics/results') return sendJson(res, 200, api.getExamResults(db, q));
    if (method === 'POST' && pathname === '/api/academics/results') return sendJson(res, 200, api.upsertExamResults(db, await readBody(req)));
    m = pathname.match(/^\/api\/academics\/report-card\/(\d+)$/);
    if (m && method === 'GET') return sendJson(res, 200, api.getReportCard(db, m[1], q));
    if (method === 'GET' && pathname === '/api/academics/assignments') return sendJson(res, 200, api.listAssignments(db, q));
    if (method === 'POST' && pathname === '/api/academics/assignments') return sendJson(res, 201, api.createAssignment(db, await readBody(req)));
    m = pathname.match(/^\/api\/academics\/assignments\/(\d+)\/submissions$/);
    if (m && method === 'GET') return sendJson(res, 200, api.getAssignmentSubmissions(db, m[1]));
    m = pathname.match(/^\/api\/academics\/submissions\/(\d+)$/);
    if (m && method === 'PUT') return sendJson(res, 200, api.updateSubmission(db, m[1], await readBody(req)));

    // Attendance
    if (method === 'GET' && pathname === '/api/attendance/summary') return sendJson(res, 200, api.getAttendanceSummary(db, q));
    if (method === 'GET' && pathname === '/api/attendance/students') return sendJson(res, 200, api.getStudentAttendanceSheet(db, q));
    if (method === 'POST' && pathname === '/api/attendance/students') return sendJson(res, 200, api.saveStudentAttendance(db, await readBody(req)));
    if (method === 'GET' && pathname === '/api/attendance/teachers') return sendJson(res, 200, api.getTeacherAttendanceSheet(db, q));
    if (method === 'POST' && pathname === '/api/attendance/teachers') return sendJson(res, 200, api.saveTeacherAttendance(db, await readBody(req)));

    // Fees & Financials
    if (method === 'GET' && pathname === '/api/fees/summary') return sendJson(res, 200, api.getFeesSummary(db, q));
    if (method === 'GET' && pathname === '/api/fees/structures') return sendJson(res, 200, api.listFeeStructures(db, q));
    if (method === 'POST' && pathname === '/api/fees/structures') return sendJson(res, 200, api.upsertFeeStructure(db, await readBody(req)));
    if (method === 'GET' && pathname === '/api/fees/invoices') return sendJson(res, 200, api.listInvoices(db, q));
    if (method === 'GET' && pathname === '/api/fees/payments') return sendJson(res, 200, api.listPayments(db, q));
    if (method === 'POST' && pathname === '/api/fees/payments') return sendJson(res, 201, api.recordPayment(db, await readBody(req)));

    // Enterprise: Notifications, Users (RBAC), Reports/Insights, Settings
    if (method === 'GET' && pathname === '/api/notifications') return sendJson(res, 200, ent.getNotifications(db, q));
    if (method === 'GET' && pathname === '/api/reports/insights') return sendJson(res, 200, ent.getReportsInsights(db, q));
    if (method === 'POST' && pathname === '/api/settings/reindex') return sendJson(res, 200, ent.triggerReindex(db));
    if (method === 'GET' && pathname === '/api/users') return sendJson(res, 200, ent.listUsers(db, q));
    if (method === 'POST' && pathname === '/api/users') return sendJson(res, 201, ent.createUser(db, await readBody(req)));
    m = pathname.match(/^\/api\/users\/(\d+)$/);
    if (m) {
      if (method === 'PATCH') return sendJson(res, 200, ent.updateUser(db, m[1], await readBody(req)));
      if (method === 'DELETE') return sendJson(res, 200, ent.deleteUser(db, m[1]));
    }

    // AI Assistant (optional LLM Q&A when GEMINI_API_KEY is set on server)
    if (method === 'POST' && pathname === '/api/assistant') return sendJson(res, 200, await handleAssistantQuery(db, await readBody(req)));

    // Export CSV
    m = pathname.match(/^\/api\/export\/([a-z]+)$/);
    if (m && method === 'GET') {
      const { filename, csv } = api.exportCsv(db, m[1], q);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      });
      res.end(csv);
      return;
    }

    sendJson(res, 404, { error: 'Endpoint not found' });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('API Error:', err);
    sendJson(res, status, { error: err.message || 'Internal server error' });
  }
}

function serveStatic(req, res, url) {
  let reqPath;
  try {
    reqPath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  if (reqPath === '/') reqPath = '/index.html';
  // Never serve dotfiles (e.g. .env, .git) from public/
  const segments = reqPath.split(/[\\/]+/).filter(Boolean);
  if (segments.some((seg) => seg.startsWith('.'))) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  const resolved = path.normalize(path.join(PUBLIC_DIR, reqPath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      // SPA fallback to index.html for unknown non-asset paths
      if (!path.extname(reqPath)) {
        const indexPath = path.join(PUBLIC_DIR, 'index.html');
        fs.readFile(indexPath, (e2, data) => {
          if (e2) { res.writeHead(404); res.end('Not found'); return; }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(data);
        });
        return;
      }
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/healthz') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(JSON.stringify({ ok: true, status: 'healthy' }));
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    handleApi(req, res, url);
  } else {
    serveStatic(req, res, url);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`EduCore Analytics server listening on http://${HOST}:${PORT}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    try { db.close(); } catch { /* ignore */ }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
