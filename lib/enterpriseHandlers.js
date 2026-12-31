import { rebuildSearchIndex } from '../db/search.js';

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

export function ensureEnterpriseTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('Superintendent', 'Principal', 'Teacher', 'Finance Officer', 'Counselor', 'Admin')),
      department TEXT,
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Invited', 'Inactive')),
      last_active TEXT DEFAULT (datetime('now')),
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM app_users').get().c;
  if (cnt === 0) {
    const ins = db.prepare(`
      INSERT INTO app_users (full_name, email, role, department, school_id, status, last_active)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const seedUsers = [
      ['Dr. Eleanor Brooks', 'e.brooks@educore.edu', 'Superintendent', 'District Leadership', null, 'Active', '2026-12-30 09:42:00'],
      ['Dr. Madhuri Gokhale', 'm.gokhale@oakridgepublic.edu.in', 'Principal', 'Administration', 1, 'Active', '2026-12-30 09:15:00'],
      ['Mr. Sanjay Kulkarni', 's.kulkarni@silverpineacademy.edu.in', 'Principal', 'Administration', 2, 'Active', '2026-12-30 08:50:00'],
      ['Rajesh Kulkarni', 'rajesh.kulkarni@oakridgepublic.edu.in', 'Teacher', 'Mathematics', 1, 'Active', '2026-12-30 10:05:00'],
      ['Kavita Nair', 'kavita.nair@oakridgepublic.edu.in', 'Teacher', 'Languages', 1, 'Active', '2026-12-29 16:40:00'],
      ['Priyanka Kapoor', 'priyanka.kapoor@oakridgepublic.edu.in', 'Teacher', 'Computer Science', 1, 'Active', '2026-12-30 07:55:00'],
      ['Meera Deshpande', 'm.deshpande@educore.edu', 'Finance Officer', 'Budget & Billing', null, 'Active', '2026-12-30 09:20:00'],
      ['Arjun Malhotra', 'a.malhotra@oakridgepublic.edu.in', 'Counselor', 'Student Success', 1, 'Active', '2026-12-29 14:10:00'],
      ['David Chen', 'd.chen@educore.edu', 'Admin', 'IT & Systems', null, 'Active', '2026-12-30 10:12:00'],
      ['Neha Joshi', 'n.joshi@silverpineacademy.edu.in', 'Counselor', 'Student Success', 2, 'Invited', '2026-12-28 11:00:00'],
    ];
    for (const u of seedUsers) ins.run(...u);
  }
}

function activeSessionId(db) {
  return db.prepare('SELECT id FROM academic_sessions WHERE is_active = 1 LIMIT 1').get()?.id || 1;
}

export function getNotifications(db, q = {}) {
  const sessId = q.session_id === 'all' ? null : (Number(q.session_id) || activeSessionId(db));
  const schoolId = q.school_id && q.school_id !== 'all' ? Number(q.school_id) : null;

  const atRisk = db.prepare(`
    SELECT st.id, st.first_name || ' ' || st.last_name AS full_name, e.standard, e.division,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct
    FROM enrollments e
    JOIN students st ON st.id = e.student_id
    JOIN exam_results er ON er.enrollment_id = e.id
    WHERE 1=1 ${sessId ? 'AND e.session_id = ' + sessId : ''} ${schoolId ? 'AND e.school_id = ' + schoolId : ''}
    GROUP BY e.id
    HAVING avg_pct < 48
    ORDER BY avg_pct ASC
    LIMIT 3
  `).all();

  const overdue = db.prepare(`
    SELECT COUNT(*) AS cnt, COALESCE(SUM(amount_due - amount_paid), 0) AS total
    FROM fee_invoices
    WHERE status = 'Overdue' ${sessId ? 'AND session_id = ' + sessId : ''} ${schoolId ? 'AND school_id = ' + schoolId : ''}
  `).get();

  const lowAtt = db.prepare(`
    SELECT COUNT(*) AS cnt FROM (
      SELECT e.id, SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) AS pct
      FROM attendance_students att
      JOIN enrollments e ON e.id = att.enrollment_id
      WHERE 1=1 ${sessId ? 'AND e.session_id = ' + sessId : ''} ${schoolId ? 'AND e.school_id = ' + schoolId : ''}
      GROUP BY e.id
      HAVING pct < 75
    )
  `).get().cnt;

  const upcomingAssign = db.prepare(`
    SELECT COUNT(*) AS cnt FROM assignments a
    JOIN classes c ON c.id = a.class_id
    WHERE a.status = 'Active' ${sessId ? 'AND a.session_id = ' + sessId : ''} ${schoolId ? 'AND c.school_id = ' + schoolId : ''}
  `).get().cnt;

  const items = [];
  if (overdue.cnt > 0) {
    items.push({
      id: 'notif-overdue',
      severity: 'danger',
      title: `${overdue.cnt} Overdue Fee Invoices`,
      detail: `₹${Math.round(overdue.total).toLocaleString('en-IN')} past due date. Review billing queue.`,
      route: 'fees',
      time: 'Today',
    });
  }
  if (lowAtt > 0) {
    items.push({
      id: 'notif-lowatt',
      severity: 'warning',
      title: `${lowAtt} Students Below 75% Attendance`,
      detail: 'Chronic absenteeism threshold flagged for counselor outreach.',
      route: 'attendance',
      time: '2h ago',
    });
  }
  atRisk.forEach((s) => {
    items.push({
      id: `notif-risk-${s.id}`,
      severity: 'warning',
      title: `Academic Alert: ${s.full_name}`,
      detail: `Std ${s.standard}-${s.division} averaging ${s.avg_pct}% across exams.`,
      route: 'students',
      student_id: s.id,
      time: 'Today',
    });
  });
  if (upcomingAssign > 0) {
    items.push({
      id: 'notif-assign',
      severity: 'info',
      title: `${upcomingAssign} Active Assignments Open`,
      detail: 'Review pending submissions and finalize grading before deadline.',
      route: 'assessments',
      time: 'This week',
    });
  }

  return { count: items.length, items };
}

export function listUsers(db, q = {}) {
  const conds = ['1=1'];
  const args = [];
  if (q.role) { conds.push('u.role = ?'); args.push(q.role); }
  if (q.status) { conds.push('u.status = ?'); args.push(q.status); }
  if (q.search) {
    const like = `%${q.search.trim()}%`;
    conds.push('(u.full_name LIKE ? OR u.email LIKE ? OR u.department LIKE ?)');
    args.push(like, like, like);
  }
  return db.prepare(`
    SELECT u.*, s.name AS school_name
    FROM app_users u
    LEFT JOIN schools s ON s.id = u.school_id
    WHERE ${conds.join(' AND ')}
    ORDER BY CASE u.role WHEN 'Superintendent' THEN 1 WHEN 'Admin' THEN 2 WHEN 'Principal' THEN 3 WHEN 'Finance Officer' THEN 4 WHEN 'Counselor' THEN 5 ELSE 6 END, u.full_name ASC
  `).all(...args);
}

export function createUser(db, body) {
  if (!body.full_name || !body.email || !body.role) {
    throw Object.assign(new Error('Full name, email, and role are required'), { status: 400 });
  }
  const schoolId = body.school_id ? Number(body.school_id) : null;
  const id = Number(db.prepare(`
    INSERT INTO app_users (full_name, email, role, department, school_id, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    body.full_name.trim(),
    body.email.trim().toLowerCase(),
    body.role,
    body.department || 'General',
    schoolId,
    body.status || 'Invited'
  ).lastInsertRowid);
  return { id };
}

export function updateUser(db, id, body) {
  const ex = db.prepare('SELECT * FROM app_users WHERE id = ?').get(Number(id));
  if (!ex) throw Object.assign(new Error('User not found'), { status: 404 });
  db.prepare(`
    UPDATE app_users SET role = ?, status = ?, department = ?, school_id = ?
    WHERE id = ?
  `).run(
    body.role ?? ex.role,
    body.status ?? ex.status,
    body.department ?? ex.department,
    body.school_id === '' ? null : (body.school_id !== undefined ? Number(body.school_id) : ex.school_id),
    ex.id
  );
  return { ok: true };
}

export function deleteUser(db, id) {
  const ex = db.prepare('SELECT id FROM app_users WHERE id = ?').get(Number(id));
  if (!ex) throw Object.assign(new Error('User not found'), { status: 404 });
  db.prepare('DELETE FROM app_users WHERE id = ?').run(ex.id);
  return { ok: true };
}

export function getReportsInsights(db, q = {}) {
  const sessId = q.session_id === 'all' ? null : (Number(q.session_id) || activeSessionId(db));
  const schoolId = q.school_id && q.school_id !== 'all' ? Number(q.school_id) : null;
  const eWhere = `1=1 ${sessId ? 'AND e.session_id = ' + sessId : ''} ${schoolId ? 'AND e.school_id = ' + schoolId : ''}`;

  const stdRows = db.prepare(`
    SELECT e.standard,
           COUNT(DISTINCT e.student_id) AS students,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0)
                  FROM attendance_students att JOIN enrollments e2 ON e2.id = att.enrollment_id
                  WHERE e2.standard = e.standard ${sessId ? 'AND e2.session_id = ' + sessId : ''} ${schoolId ? 'AND e2.school_id = ' + schoolId : ''}), 1) AS att_pct
    FROM enrollments e
    LEFT JOIN exam_results er ON er.enrollment_id = e.id
    WHERE ${eWhere}
    GROUP BY e.standard
    ORDER BY e.standard ASC
  `).all().map((r) => ({ ...r, gpa_4: pctToGpa4(r.avg_pct) }));

  const overallAvg = db.prepare(`
    SELECT ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct
    FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id WHERE ${eWhere}
  `).get()?.avg_pct || 0;

  const topSubj = db.prepare(`
    SELECT sub.name, ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct
    FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id JOIN subjects sub ON sub.id = er.subject_id
    WHERE ${eWhere} GROUP BY sub.id ORDER BY avg_pct DESC LIMIT 1
  `).get();

  const lowSubj = db.prepare(`
    SELECT sub.name, ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct
    FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id JOIN subjects sub ON sub.id = er.subject_id
    WHERE ${eWhere} GROUP BY sub.id ORDER BY avg_pct ASC LIMIT 1
  `).get();

  const feeTotals = db.prepare(`
    SELECT COALESCE(SUM(amount_due), 0) AS due, COALESCE(SUM(amount_paid), 0) AS paid
    FROM fee_invoices WHERE 1=1 ${sessId ? 'AND session_id = ' + sessId : ''} ${schoolId ? 'AND school_id = ' + schoolId : ''}
  `).get();
  const feeRate = feeTotals.due > 0 ? Math.round((feeTotals.paid * 1000) / feeTotals.due) / 10 : 0;

  const bestStd = [...stdRows].sort((a, b) => (b.avg_pct || 0) - (a.avg_pct || 0))[0];
  const lowStd = [...stdRows].sort((a, b) => (a.avg_pct || 0) - (b.avg_pct || 0))[0];

  const insights = [
    {
      category: 'Academic Performance',
      tone: 'success',
      title: `District Mean Score is ${overallAvg}% (${pctToGpa4(overallAvg).toFixed(1)} GPA)`,
      summary: bestStd ? `Standard ${bestStd.standard} leads at ${bestStd.avg_pct}% (${bestStd.gpa_4.toFixed(1)} GPA) with ${bestStd.pass_rate}% pass rate.` : '',
    },
    {
      category: 'Curriculum Gap',
      tone: 'warning',
      title: lowSubj ? `${lowSubj.name} Needs Targeted Support` : 'Curriculum Balanced',
      summary: lowSubj && topSubj ? `${lowSubj.name} averages ${lowSubj.avg_pct}%, trailing ${topSubj.name} (${topSubj.avg_pct}%) by ${(topSubj.avg_pct - lowSubj.avg_pct).toFixed(1)} pts.` : '',
    },
    {
      category: 'Cohort Focus',
      tone: 'info',
      title: lowStd ? `Priority Cohort: Standard ${lowStd.standard}` : 'All Cohorts On Track',
      summary: lowStd ? `Standard ${lowStd.standard} averages ${lowStd.avg_pct}% with ${lowStd.att_pct}% daily attendance. Recommend supplemental review sessions.` : '',
    },
    {
      category: 'Financial Health',
      tone: feeRate >= 70 ? 'success' : 'warning',
      title: `Fee Collection Rate at ${feeRate}%`,
      summary: `₹${Math.round(feeTotals.paid).toLocaleString('en-IN')} collected out of ₹${Math.round(feeTotals.due).toLocaleString('en-IN')} billed for the selected scope.`,
    },
  ];

  return {
    overall_avg_pct: overallAvg,
    overall_gpa_4: pctToGpa4(overallAvg),
    by_standard: stdRows,
    insights,
  };
}

export function triggerReindex(db) {
  rebuildSearchIndex(db);
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM search_index').get().c;
  return { ok: true, indexed_records: cnt };
}
