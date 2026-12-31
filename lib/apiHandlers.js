import { withTransaction, calcGrade, toCsv } from '../db/database.js';
import { globalSearch, syncStudentSearch, syncTeacherSearch, rebuildSearchIndex } from '../db/search.js';

function activeSessionId(db) {
  const row = db.prepare('SELECT id FROM academic_sessions WHERE is_active = 1 LIMIT 1').get();
  return row ? row.id : 1;
}

function resolveSessionFilter(db, param) {
  if (param === 'all') return null;
  if (param && !Number.isNaN(Number(param))) return Number(param);
  return activeSessionId(db);
}

function resolveSchoolFilter(param) {
  if (!param || param === 'all') return null;
  const n = Number(param);
  return Number.isNaN(n) ? null : n;
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// ---------- META ----------
export function getMeta(db) {
  const schools = db.prepare('SELECT id, code, name, board, city, principal_name, status FROM schools ORDER BY id').all();
  const sessions = db.prepare('SELECT * FROM academic_sessions ORDER BY start_date DESC').all();
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY department, name').all();
  const divisions = db.prepare('SELECT DISTINCT division FROM classes ORDER BY division').all().map((r) => r.division);
  const latestAttDate = db.prepare('SELECT MAX(date) AS d FROM attendance_students').get()?.d || '2026-12-30';
  const dbStats = {
    students: db.prepare('SELECT COUNT(*) AS c FROM students').get().c,
    teachers: db.prepare('SELECT COUNT(*) AS c FROM teachers').get().c,
    schools: schools.length,
    classes: db.prepare('SELECT COUNT(*) AS c FROM classes').get().c,
    exam_results: db.prepare('SELECT COUNT(*) AS c FROM exam_results').get().c,
    attendance_records: db.prepare('SELECT COUNT(*) AS c FROM attendance_students').get().c,
    fee_invoices: db.prepare('SELECT COUNT(*) AS c FROM fee_invoices').get().c,
  };
  return {
    schools,
    sessions,
    active_session_id: activeSessionId(db),
    standards: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    divisions,
    subjects,
    latest_attendance_date: latestAttDate,
    db_stats: dbStats,
  };
}

// ---------- DASHBOARD ----------
export function getDashboard(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);

  const eConds = ['1=1'];
  const eArgs = [];
  if (sessId) { eConds.push('e.session_id = ?'); eArgs.push(sessId); }
  if (schoolId) { eConds.push('e.school_id = ?'); eArgs.push(schoolId); }
  const eWhere = eConds.join(' AND ');

  const totalStudents = db.prepare(`SELECT COUNT(DISTINCT e.student_id) AS c FROM enrollments e WHERE ${eWhere}`).get(...eArgs).c;
  const totalTeachers = db.prepare(`SELECT COUNT(*) AS c FROM teachers t WHERE t.status = 'Active' ${schoolId ? 'AND t.school_id = ?' : ''}`).get(...(schoolId ? [schoolId] : [])).c;
  const totalClasses = db.prepare(`SELECT COUNT(*) AS c FROM classes c WHERE 1=1 ${sessId ? 'AND c.session_id = ' + sessId : ''} ${schoolId ? 'AND c.school_id = ' + schoolId : ''}`).get().c;
  const totalSchools = schoolId ? 1 : db.prepare('SELECT COUNT(*) AS c FROM schools').get().c;

  // Academic KPIs
  const acadKpi = db.prepare(`
    SELECT ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate,
           ROUND(SUM(CASE WHEN (er.marks_obtained * 100.0 / er.max_marks) >= 85 THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS distinction_rate,
           COUNT(*) AS total_entries
    FROM exam_results er
    JOIN enrollments e ON e.id = er.enrollment_id
    WHERE ${eWhere}
  `).get(...eArgs);

  // Attendance KPI
  const attKpi = db.prepare(`
    SELECT ROUND(SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS student_att_pct,
           SUM(CASE WHEN att.status = 'Absent' THEN 1 ELSE 0 END) AS total_absences,
           COUNT(DISTINCT att.date) AS days_recorded
    FROM attendance_students att
    JOIN enrollments e ON e.id = att.enrollment_id
    WHERE ${eWhere}
  `).get(...eArgs);

  const teacherAttPct = db.prepare(`
    SELECT ROUND(SUM(CASE WHEN status IN ('Present','Half Day') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pct
    FROM attendance_teachers
    WHERE 1=1 ${schoolId ? 'AND school_id = ?' : ''}
  `).get(...(schoolId ? [schoolId] : []))?.pct || 0;

  // Fees KPI
  const feeKpi = db.prepare(`
    SELECT COALESCE(SUM(fi.amount_due), 0) AS total_due,
           COALESCE(SUM(fi.amount_paid), 0) AS total_paid,
           COALESCE(SUM(fi.amount_due - fi.amount_paid), 0) AS total_pending,
           SUM(CASE WHEN fi.status = 'Overdue' THEN 1 ELSE 0 END) AS overdue_count
    FROM fee_invoices fi
    WHERE 1=1 ${sessId ? 'AND fi.session_id = ?' : ''} ${schoolId ? 'AND fi.school_id = ?' : ''}
  `).get(...[...(sessId ? [sessId] : []), ...(schoolId ? [schoolId] : [])]);
  const feeCollectionRate = feeKpi.total_due > 0 ? Math.round((feeKpi.total_paid * 1000) / feeKpi.total_due) / 10 : 0;

  // Standard-wise Performance (1–10)
  const stdPerformance = db.prepare(`
    SELECT e.standard,
           COUNT(DISTINCT e.student_id) AS students,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0)
                  FROM attendance_students att JOIN enrollments e2 ON e2.id = att.enrollment_id
                  WHERE e2.standard = e.standard ${sessId ? 'AND e2.session_id = ' + sessId : ''} ${schoolId ? 'AND e2.school_id = ' + schoolId : ''}), 1) AS attendance_pct
    FROM enrollments e
    LEFT JOIN exam_results er ON er.enrollment_id = e.id
    WHERE ${eWhere}
    GROUP BY e.standard
    ORDER BY e.standard ASC
  `).all(...eArgs);

  // Subject Averages
  const subjectPerformance = db.prepare(`
    SELECT sub.id, sub.name, sub.code, sub.color, sub.department,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate,
           COUNT(*) AS entries
    FROM exam_results er
    JOIN enrollments e ON e.id = er.enrollment_id
    JOIN subjects sub ON sub.id = er.subject_id
    WHERE ${eWhere}
    GROUP BY sub.id
    ORDER BY avg_pct DESC
  `).all(...eArgs);

  // Grade Distribution
  const gradeOrder = ['A+', 'A', 'B+', 'B', 'C', 'D', 'F'];
  const rawGrades = db.prepare(`
    SELECT er.grade, COUNT(*) AS cnt
    FROM exam_results er
    JOIN enrollments e ON e.id = er.enrollment_id
    WHERE ${eWhere}
    GROUP BY er.grade
  `).all(...eArgs);
  const gradeMap = Object.fromEntries(rawGrades.map((g) => [g.grade, g.cnt]));
  const gradeDistribution = gradeOrder.map((g) => ({ grade: g, count: gradeMap[g] || 0 }));

  // Attendance Trend (last 20 recorded days)
  const attTrend = db.prepare(`
    SELECT att.date,
           ROUND(SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS present_pct,
           SUM(CASE WHEN att.status = 'Present' THEN 1 ELSE 0 END) AS present,
           SUM(CASE WHEN att.status = 'Absent' THEN 1 ELSE 0 END) AS absent,
           SUM(CASE WHEN att.status = 'Late' THEN 1 ELSE 0 END) AS late
    FROM attendance_students att
    JOIN enrollments e ON e.id = att.enrollment_id
    WHERE ${eWhere}
    GROUP BY att.date
    ORDER BY att.date DESC
    LIMIT 20
  `).all(...eArgs).reverse();

  // Fee Status Breakdown
  const feeBreakdown = db.prepare(`
    SELECT status, COUNT(*) AS count, COALESCE(SUM(amount_due), 0) AS amount_due, COALESCE(SUM(amount_paid), 0) AS amount_paid
    FROM fee_invoices
    WHERE 1=1 ${sessId ? 'AND session_id = ?' : ''} ${schoolId ? 'AND school_id = ?' : ''}
    GROUP BY status
  `).all(...[...(sessId ? [sessId] : []), ...(schoolId ? [schoolId] : [])]);

  // Top Performers
  const topStudents = db.prepare(`
    SELECT st.id, st.first_name || ' ' || st.last_name AS full_name, st.admission_no,
           e.standard, e.division, e.roll_number, s.name AS school_name,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0)
                  FROM attendance_students att WHERE att.enrollment_id = e.id), 1) AS attendance_pct
    FROM enrollments e
    JOIN students st ON st.id = e.student_id
    JOIN schools s ON s.id = e.school_id
    JOIN exam_results er ON er.enrollment_id = e.id
    WHERE ${eWhere}
    GROUP BY e.id
    ORDER BY avg_pct DESC
    LIMIT 6
  `).all(...eArgs);

  // At-Risk Students (low avg < 52% OR attendance < 75%)
  const atRiskStudents = db.prepare(`
    SELECT st.id, st.first_name || ' ' || st.last_name AS full_name, st.admission_no,
           e.standard, e.division, e.roll_number, s.name AS school_name,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0)
                  FROM attendance_students att WHERE att.enrollment_id = e.id), 1) AS attendance_pct,
           SUM(CASE WHEN er.marks_obtained < er.pass_marks THEN 1 ELSE 0 END) AS failed_papers
    FROM enrollments e
    JOIN students st ON st.id = e.student_id
    JOIN schools s ON s.id = e.school_id
    JOIN exam_results er ON er.enrollment_id = e.id
    WHERE ${eWhere}
    GROUP BY e.id
    HAVING avg_pct < 50 OR attendance_pct < 75
    ORDER BY avg_pct ASC
    LIMIT 8
  `).all(...eArgs);

  // Recent Payments
  const recentPayments = db.prepare(`
    SELECT fp.receipt_no, fp.amount, fp.payment_date, fp.method,
           st.id AS student_id, st.first_name || ' ' || st.last_name AS student_name,
           fi.invoice_no, fi.term, e.standard, e.division
    FROM fee_payments fp
    JOIN fee_invoices fi ON fi.id = fp.invoice_id
    JOIN students st ON st.id = fp.student_id
    JOIN enrollments e ON e.id = fi.enrollment_id
    WHERE 1=1 ${sessId ? 'AND fi.session_id = ?' : ''} ${schoolId ? 'AND fi.school_id = ?' : ''}
    ORDER BY fp.payment_date DESC, fp.id DESC
    LIMIT 6
  `).all(...[...(sessId ? [sessId] : []), ...(schoolId ? [schoolId] : [])]);

  // Exam Progression in selected session
  const examProgression = db.prepare(`
    SELECT ex.id, ex.name, ex.code, ex.term, ex.exam_date,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate
    FROM exams ex
    JOIN exam_results er ON er.exam_id = ex.id
    JOIN enrollments e ON e.id = er.enrollment_id
    WHERE ${eWhere}
    GROUP BY ex.id
    ORDER BY ex.exam_date ASC
  `).all(...eArgs);

  return {
    kpis: {
      total_students: totalStudents,
      total_teachers: totalTeachers,
      total_classes: totalClasses,
      total_schools: totalSchools,
      student_teacher_ratio: totalTeachers > 0 ? Math.round((totalStudents / totalTeachers) * 10) / 10 : 0,
      avg_percentage: acadKpi.avg_pct || 0,
      pass_rate: acadKpi.pass_rate || 0,
      distinction_rate: acadKpi.distinction_rate || 0,
      student_attendance_pct: attKpi.student_att_pct || 0,
      teacher_attendance_pct: teacherAttPct,
      total_fee_due: feeKpi.total_due,
      total_fee_paid: feeKpi.total_paid,
      total_fee_pending: feeKpi.total_pending,
      fee_collection_rate: feeCollectionRate,
      overdue_invoices: feeKpi.overdue_count || 0,
      at_risk_count: atRiskStudents.length,
    },
    std_performance: stdPerformance,
    subject_performance: subjectPerformance,
    grade_distribution: gradeDistribution,
    attendance_trend: attTrend,
    exam_progression: examProgression,
    fee_breakdown: feeBreakdown,
    top_students: topStudents,
    at_risk_students: atRiskStudents,
    recent_payments: recentPayments,
  };
}

// ---------- GLOBAL SEARCH ----------
export function handleSearch(db, q) {
  return globalSearch(db, q);
}

// ---------- ANALYTICS (DEEP STD 1–10) ----------
export function getStandardsAnalytics(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const eConds = ['1=1'];
  const eArgs = [];
  if (sessId) { eConds.push('e.session_id = ?'); eArgs.push(sessId); }
  if (schoolId) { eConds.push('e.school_id = ?'); eArgs.push(schoolId); }
  const eWhere = eConds.join(' AND ');

  // Standard-wise full summary
  const byStandard = db.prepare(`
    SELECT e.standard,
           COUNT(DISTINCT e.student_id) AS students,
           COUNT(DISTINCT e.class_id) AS divisions,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(MIN(er.marks_obtained * 100.0 / er.max_marks), 1) AS min_pct,
           ROUND(MAX(er.marks_obtained * 100.0 / er.max_marks), 1) AS max_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate,
           ROUND(SUM(CASE WHEN (er.marks_obtained * 100.0 / er.max_marks) >= 85 THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS distinction_rate,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0)
                  FROM attendance_students att JOIN enrollments e2 ON e2.id = att.enrollment_id
                  WHERE e2.standard = e.standard ${sessId ? 'AND e2.session_id = ' + sessId : ''} ${schoolId ? 'AND e2.school_id = ' + schoolId : ''}), 1) AS attendance_pct,
           (SELECT COALESCE(SUM(fi.amount_due), 0) FROM fee_invoices fi JOIN enrollments e3 ON e3.id = fi.enrollment_id
            WHERE e3.standard = e.standard ${sessId ? 'AND fi.session_id = ' + sessId : ''} ${schoolId ? 'AND fi.school_id = ' + schoolId : ''}) AS fee_due,
           (SELECT COALESCE(SUM(fi.amount_paid), 0) FROM fee_invoices fi JOIN enrollments e3 ON e3.id = fi.enrollment_id
            WHERE e3.standard = e.standard ${sessId ? 'AND fi.session_id = ' + sessId : ''} ${schoolId ? 'AND fi.school_id = ' + schoolId : ''}) AS fee_paid
    FROM enrollments e
    LEFT JOIN exam_results er ON er.enrollment_id = e.id
    WHERE ${eWhere}
    GROUP BY e.standard
    ORDER BY e.standard ASC
  `).all(...eArgs).map((r) => ({
    ...r,
    fee_collection_pct: r.fee_due > 0 ? Math.round((r.fee_paid * 1000) / r.fee_due) / 10 : 0,
  }));

  // Division-wise breakdown
  const byDivision = db.prepare(`
    SELECT c.id AS class_id, c.standard, c.division, s.name AS school_name, s.code AS school_code,
           t.first_name || ' ' || t.last_name AS class_teacher,
           COUNT(DISTINCT e.student_id) AS students,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0)
                  FROM attendance_students att WHERE att.class_id = c.id), 1) AS attendance_pct
    FROM classes c
    JOIN schools s ON s.id = c.school_id
    LEFT JOIN teachers t ON t.id = c.class_teacher_id
    LEFT JOIN enrollments e ON e.class_id = c.id
    LEFT JOIN exam_results er ON er.enrollment_id = e.id
    WHERE 1=1 ${sessId ? 'AND c.session_id = ?' : ''} ${schoolId ? 'AND c.school_id = ?' : ''}
    GROUP BY c.id
    ORDER BY c.standard ASC, s.name ASC, c.division ASC
  `).all(...[...(sessId ? [sessId] : []), ...(schoolId ? [schoolId] : [])]);

  // Standard × Subject Heatmap Matrix
  const heatmap = db.prepare(`
    SELECT e.standard, sub.id AS subject_id, sub.code AS subject_code, sub.name AS subject_name,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           COUNT(*) AS entries
    FROM exam_results er
    JOIN enrollments e ON e.id = er.enrollment_id
    JOIN subjects sub ON sub.id = er.subject_id
    WHERE ${eWhere}
    GROUP BY e.standard, sub.id
    ORDER BY e.standard ASC, sub.name ASC
  `).all(...eArgs);

  // Year-over-Year comparison (all sessions)
  const yoy = db.prepare(`
    SELECT ac.id AS session_id, ac.name AS session_name, e.standard,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate
    FROM exam_results er
    JOIN enrollments e ON e.id = er.enrollment_id
    JOIN academic_sessions ac ON ac.id = e.session_id
    WHERE 1=1 ${schoolId ? 'AND e.school_id = ?' : ''}
    GROUP BY ac.id, e.standard
    ORDER BY ac.start_date ASC, e.standard ASC
  `).all(...(schoolId ? [schoolId] : []));

  // Attendance vs Marks Scatter Data (up to 160 sampled students so plot is clean & informative)
  const scatter = db.prepare(`
    SELECT st.id, st.first_name || ' ' || st.last_name AS full_name,
           e.standard, e.division, e.roll_number,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0)
                  FROM attendance_students att WHERE att.enrollment_id = e.id), 1) AS attendance_pct
    FROM enrollments e
    JOIN students st ON st.id = e.student_id
    JOIN exam_results er ON er.enrollment_id = e.id
    WHERE ${eWhere}
    GROUP BY e.id
    HAVING attendance_pct IS NOT NULL
    ORDER BY e.id
    LIMIT 200
  `).all(...eArgs);

  // Compute Pearson correlation between attendance and marks
  let correlation = 0;
  if (scatter.length > 2) {
    const n = scatter.length;
    const mx = scatter.reduce((s, p) => s + p.attendance_pct, 0) / n;
    const my = scatter.reduce((s, p) => s + p.avg_pct, 0) / n;
    let num = 0, dx = 0, dy = 0;
    for (const p of scatter) {
      const a = p.attendance_pct - mx;
      const b = p.avg_pct - my;
      num += a * b;
      dx += a * a;
      dy += b * b;
    }
    correlation = dx && dy ? Math.round((num / Math.sqrt(dx * dy)) * 100) / 100 : 0;
  }

  // Gender & House performance comparison
  const byGender = db.prepare(`
    SELECT st.gender,
           COUNT(DISTINCT e.student_id) AS students,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct
    FROM enrollments e
    JOIN students st ON st.id = e.student_id
    JOIN exam_results er ON er.enrollment_id = e.id
    WHERE ${eWhere}
    GROUP BY st.gender
  `).all(...eArgs);

  const byHouse = db.prepare(`
    SELECT COALESCE(st.house, 'Unassigned') AS house,
           COUNT(DISTINCT e.student_id) AS students,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct
    FROM enrollments e
    JOIN students st ON st.id = e.student_id
    JOIN exam_results er ON er.enrollment_id = e.id
    WHERE ${eWhere}
    GROUP BY st.house
    ORDER BY avg_pct DESC
  `).all(...eArgs);

  // School Comparison
  const bySchool = db.prepare(`
    SELECT s.id, s.name, s.board,
           COUNT(DISTINCT e.student_id) AS students,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct,
           ROUND(SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pass_rate,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0)
                  FROM attendance_students att JOIN enrollments e2 ON e2.id = att.enrollment_id
                  WHERE e2.school_id = s.id ${sessId ? 'AND e2.session_id = ' + sessId : ''}), 1) AS attendance_pct
    FROM schools s
    LEFT JOIN enrollments e ON e.school_id = s.id ${sessId ? 'AND e.session_id = ' + sessId : ''}
    LEFT JOIN exam_results er ON er.enrollment_id = e.id
    GROUP BY s.id
    ORDER BY avg_pct DESC
  `).all();

  return {
    by_standard: byStandard,
    by_division: byDivision,
    heatmap,
    yoy,
    scatter,
    attendance_marks_correlation: correlation,
    by_gender: byGender,
    by_house: byHouse,
    by_school: bySchool,
  };
}

// ---------- STUDENTS ----------
export function listStudents(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const page = Math.max(Number(q.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(q.page_size) || 20, 5), 100);
  const offset = (page - 1) * pageSize;

  const conds = ['1=1'];
  const args = [];
  if (schoolId) { conds.push('st.school_id = ?'); args.push(schoolId); }
  if (sessId) { conds.push('e.session_id = ?'); args.push(sessId); }
  if (q.standard) { conds.push('e.standard = ?'); args.push(Number(q.standard)); }
  if (q.division) { conds.push('UPPER(e.division) = UPPER(?)'); args.push(q.division); }
  if (q.gender) { conds.push('st.gender = ?'); args.push(q.gender); }
  if (q.house) { conds.push('st.house = ?'); args.push(q.house); }
  if (q.status) { conds.push('st.status = ?'); args.push(q.status); }
  if (q.search) {
    const like = `%${q.search.trim()}%`;
    conds.push(`(
      st.first_name || ' ' || st.last_name LIKE ?
      OR st.admission_no LIKE ?
      OR st.guardian_name LIKE ?
      OR st.guardian_phone LIKE ?
      OR CAST(e.roll_number AS TEXT) = ?
    )`);
    args.push(like, like, like, like, q.search.trim());
  }
  const where = conds.join(' AND ');

  const sortCols = {
    name: 'st.first_name',
    admission_no: 'st.admission_no',
    standard: 'e.standard, e.division, e.roll_number',
    avg_pct: 'avg_pct',
    attendance_pct: 'attendance_pct',
    pending_fees: 'pending_fees',
  };
  const sortKey = sortCols[q.sort] || 'e.standard, e.division, e.roll_number';
  const dir = q.order === 'desc' ? 'DESC' : 'ASC';
  const orderSql = sortKey.includes(',') ? sortKey : `${sortKey} ${dir}`;

  const total = db.prepare(`
    SELECT COUNT(DISTINCT st.id) AS c
    FROM students st
    LEFT JOIN enrollments e ON e.student_id = st.id ${sessId ? 'AND e.session_id = ' + sessId : ''}
    WHERE ${where}
  `).get(...args).c;

  const rows = db.prepare(`
    SELECT st.*, s.name AS school_name, s.code AS school_code,
           st.first_name || ' ' || st.last_name AS full_name,
           e.id AS enrollment_id, e.class_id, e.standard, e.division, e.roll_number, e.session_id,
           ac.name AS session_name,
           ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er WHERE er.enrollment_id = e.id), 1) AS avg_pct,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM attendance_students att WHERE att.enrollment_id = e.id), 1) AS attendance_pct,
           (SELECT COALESCE(SUM(fi.amount_due - fi.amount_paid), 0) FROM fee_invoices fi WHERE fi.enrollment_id = e.id) AS pending_fees
    FROM students st
    JOIN schools s ON s.id = st.school_id
    LEFT JOIN enrollments e ON e.id = (
      SELECT e2.id FROM enrollments e2
      JOIN academic_sessions a2 ON a2.id = e2.session_id
      WHERE e2.student_id = st.id ${sessId ? 'AND e2.session_id = ' + sessId : ''}
      ORDER BY a2.is_active DESC, a2.start_date DESC LIMIT 1
    )
    LEFT JOIN academic_sessions ac ON ac.id = e.session_id
    WHERE ${where}
    ORDER BY ${orderSql}
    LIMIT ? OFFSET ?
  `).all(...args, pageSize, offset);

  return { data: rows, pagination: { page, page_size: pageSize, total, total_pages: Math.ceil(total / pageSize) } };
}

export function getStudentDetail(db, id, q = {}) {
  const student = db.prepare(`
    SELECT st.*, st.first_name || ' ' || st.last_name AS full_name,
           s.name AS school_name, s.code AS school_code, s.board, s.city AS school_city
    FROM students st
    JOIN schools s ON s.id = st.school_id
    WHERE st.id = ?
  `).get(Number(id));
  if (!student) throw httpError(404, 'Student not found');

  const enrollments = db.prepare(`
    SELECT e.*, ac.name AS session_name, ac.is_active, c.room_number,
           t.first_name || ' ' || t.last_name AS class_teacher_name
    FROM enrollments e
    JOIN academic_sessions ac ON ac.id = e.session_id
    JOIN classes c ON c.id = e.class_id
    LEFT JOIN teachers t ON t.id = c.class_teacher_id
    WHERE e.student_id = ?
    ORDER BY ac.start_date DESC
  `).all(student.id);

  const selectedEnrollment = q.session_id
    ? enrollments.find((e) => e.session_id === Number(q.session_id)) || enrollments[0]
    : enrollments[0];

  let results = [];
  let examSummaries = [];
  let attendanceSummary = { total: 0, present: 0, absent: 0, late: 0, excused: 0, pct: 0 };
  let attendanceRecords = [];
  let assignments = [];
  let invoices = [];
  let payments = [];
  let classRank = null;
  let classSize = 0;

  if (selectedEnrollment) {
    results = db.prepare(`
      SELECT er.*, ex.name AS exam_name, ex.code AS exam_code, ex.term, ex.exam_date,
             sub.name AS subject_name, sub.code AS subject_code, sub.color AS subject_color,
             ROUND(er.marks_obtained * 100.0 / er.max_marks, 1) AS percentage
      FROM exam_results er
      JOIN exams ex ON ex.id = er.exam_id
      JOIN subjects sub ON sub.id = er.subject_id
      WHERE er.enrollment_id = ?
      ORDER BY ex.exam_date ASC, sub.name ASC
    `).all(selectedEnrollment.id);

    examSummaries = db.prepare(`
      SELECT ex.id AS exam_id, ex.name AS exam_name, ex.term, ex.exam_date,
             SUM(er.marks_obtained) AS total_obtained,
             SUM(er.max_marks) AS total_max,
             ROUND(SUM(er.marks_obtained) * 100.0 / NULLIF(SUM(er.max_marks), 0), 1) AS percentage,
             COUNT(CASE WHEN er.marks_obtained < er.pass_marks THEN 1 END) AS failed_count
      FROM exam_results er
      JOIN exams ex ON ex.id = er.exam_id
      WHERE er.enrollment_id = ?
      GROUP BY ex.id
      ORDER BY ex.exam_date ASC
    `).all(selectedEnrollment.id).map((s) => ({ ...s, grade: calcGrade(s.percentage || 0) }));

    // Class rank
    const ranks = db.prepare(`
      SELECT e.id AS enrollment_id,
             AVG(er.marks_obtained * 100.0 / er.max_marks) AS avg_pct
      FROM enrollments e
      JOIN exam_results er ON er.enrollment_id = e.id
      WHERE e.class_id = ?
      GROUP BY e.id
      ORDER BY avg_pct DESC
    `).all(selectedEnrollment.class_id);
    classSize = ranks.length;
    const idx = ranks.findIndex((r) => r.enrollment_id === selectedEnrollment.id);
    if (idx !== -1) classRank = idx + 1;

    attendanceRecords = db.prepare(`
      SELECT * FROM attendance_students
      WHERE enrollment_id = ?
      ORDER BY date DESC
    `).all(selectedEnrollment.id);
    const total = attendanceRecords.length;
    const present = attendanceRecords.filter((r) => r.status === 'Present').length;
    const late = attendanceRecords.filter((r) => r.status === 'Late').length;
    const absent = attendanceRecords.filter((r) => r.status === 'Absent').length;
    const excused = attendanceRecords.filter((r) => r.status === 'Excused').length;
    attendanceSummary = {
      total, present, late, absent, excused,
      pct: total > 0 ? Math.round(((present + late) * 1000) / total) / 10 : 0,
    };

    assignments = db.prepare(`
      SELECT asub.*, a.title, a.due_date, a.max_score, a.assigned_date,
             sub.name AS subject_name, sub.color AS subject_color
      FROM assignment_submissions asub
      JOIN assignments a ON a.id = asub.assignment_id
      JOIN subjects sub ON sub.id = a.subject_id
      WHERE asub.enrollment_id = ?
      ORDER BY a.due_date DESC
    `).all(selectedEnrollment.id);

    invoices = db.prepare(`
      SELECT fi.*, (fi.amount_due - fi.amount_paid) AS balance
      FROM fee_invoices fi
      WHERE fi.enrollment_id = ?
      ORDER BY fi.due_date ASC
    `).all(selectedEnrollment.id);
  }

  payments = db.prepare(`
    SELECT fp.*, fi.invoice_no, fi.term
    FROM fee_payments fp
    JOIN fee_invoices fi ON fi.id = fp.invoice_id
    WHERE fp.student_id = ?
    ORDER BY fp.payment_date DESC, fp.id DESC
  `).all(student.id);

  // Academic history across all sessions
  const history = db.prepare(`
    SELECT ac.name AS session_name, e.standard, e.division, e.roll_number, e.promotion_status,
           ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS avg_pct
    FROM enrollments e
    JOIN academic_sessions ac ON ac.id = e.session_id
    LEFT JOIN exam_results er ON er.enrollment_id = e.id
    WHERE e.student_id = ?
    GROUP BY e.id
    ORDER BY ac.start_date ASC
  `).all(student.id);

  const avgPct = results.length > 0
    ? Math.round((results.reduce((s, r) => s + (r.marks_obtained * 100) / r.max_marks, 0) / results.length) * 10) / 10
    : 0;

  return {
    student,
    enrollments,
    active_enrollment: selectedEnrollment,
    summary: {
      avg_percentage: avgPct,
      grade: calcGrade(avgPct),
      class_rank: classRank,
      class_size: classSize,
      attendance_pct: attendanceSummary.pct,
      pending_fees: invoices.reduce((s, i) => s + i.balance, 0),
    },
    exam_summaries: examSummaries,
    results,
    attendance_summary: attendanceSummary,
    attendance_records: attendanceRecords.slice(0, 40),
    assignments,
    invoices,
    payments,
    history,
  };
}

export function createStudent(db, body) {
  if (!body.first_name || !body.last_name || !body.guardian_name || !body.guardian_phone || !body.dob) {
    throw httpError(400, 'First name, last name, date of birth, guardian name, and phone are required');
  }
  const schoolId = Number(body.school_id) || 1;
  const sessId = Number(body.session_id) || activeSessionId(db);
  const standard = Number(body.standard) || 1;
  const division = String(body.division || 'A').toUpperCase();

  return withTransaction(db, () => {
    const cls = db.prepare('SELECT id FROM classes WHERE school_id = ? AND session_id = ? AND standard = ? AND division = ?').get(schoolId, sessId, standard, division);
    if (!cls) throw httpError(400, `Class Standard ${standard}-${division} not found for selected school/session`);

    const school = db.prepare('SELECT code FROM schools WHERE id = ?').get(schoolId);
    const seq = db.prepare('SELECT COUNT(*) AS c FROM students').get().c + 1001;
    const prefix = (school?.code || 'SCH').split('-')[0];
    const admissionNo = body.admission_no?.trim() || `${prefix}-${new Date().getFullYear()}-${seq + Math.floor(Math.random() * 90)}`;

    const studentId = Number(db.prepare(`
      INSERT INTO students (admission_no, school_id, first_name, last_name, gender, dob, blood_group, house, guardian_name, guardian_relation, guardian_phone, guardian_email, address, city, admission_date, medical_notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `).run(
      admissionNo, schoolId, body.first_name.trim(), body.last_name.trim(),
      body.gender || 'Male', body.dob, body.blood_group || '', body.house || 'Emerald',
      body.guardian_name.trim(), body.guardian_relation || 'Parent', body.guardian_phone.trim(),
      body.guardian_email || '', body.address || '', body.city || 'Pune',
      body.admission_date || '2026-12-30', body.medical_notes || ''
    ).lastInsertRowid);

    const maxRoll = db.prepare('SELECT COALESCE(MAX(roll_number), 0) AS m FROM enrollments WHERE class_id = ?').get(cls.id).m;
    const rollNo = Number(body.roll_number) || maxRoll + 1;
    const enrollmentId = Number(db.prepare(`
      INSERT INTO enrollments (student_id, school_id, session_id, class_id, standard, division, roll_number, enrollment_date, promotion_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Enrolled')
    `).run(studentId, schoolId, sessId, cls.id, standard, division, rollNo, body.admission_date || '2026-12-30').lastInsertRowid);

    // Create default fee invoices for the session
    const fsRow = db.prepare('SELECT total_annual FROM fee_structures WHERE school_id = ? AND session_id = ? AND standard = ?').get(schoolId, sessId, standard);
    if (fsRow) {
      const annual = fsRow.total_annual;
      const t1 = Math.round((annual * 0.4) / 100) * 100;
      const t2 = Math.round((annual * 0.3) / 100) * 100;
      const t3 = annual - t1 - t2;
      const terms = [
        { term: 'Term 1', amt: t1, due: '2026-07-15' },
        { term: 'Term 2', amt: t2, due: '2026-10-15' },
        { term: 'Term 3', amt: t3, due: '2027-01-20' },
      ];
      const invSeqBase = db.prepare('SELECT COUNT(*) AS c FROM fee_invoices').get().c + 5001;
      const insInv = db.prepare(`
        INSERT INTO fee_invoices (invoice_no, student_id, enrollment_id, school_id, session_id, term, amount_due, amount_paid, due_date, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'Pending')
      `);
      terms.forEach((t, i) => {
        insInv.run(`INV-26-${invSeqBase + i}`, studentId, enrollmentId, schoolId, sessId, t.term, t.amt, t.due);
      });
    }

    syncStudentSearch(db, studentId);
    return { id: studentId, enrollment_id: enrollmentId, admission_no: admissionNo, roll_number: rollNo };
  });
}

export function updateStudent(db, id, body) {
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(Number(id));
  if (!existing) throw httpError(404, 'Student not found');
  withTransaction(db, () => {
    db.prepare(`
      UPDATE students SET
        first_name = ?, last_name = ?, gender = ?, dob = ?, blood_group = ?, house = ?,
        guardian_name = ?, guardian_relation = ?, guardian_phone = ?, guardian_email = ?,
        address = ?, city = ?, medical_notes = ?, status = ?
      WHERE id = ?
    `).run(
      body.first_name ?? existing.first_name,
      body.last_name ?? existing.last_name,
      body.gender ?? existing.gender,
      body.dob ?? existing.dob,
      body.blood_group ?? existing.blood_group,
      body.house ?? existing.house,
      body.guardian_name ?? existing.guardian_name,
      body.guardian_relation ?? existing.guardian_relation,
      body.guardian_phone ?? existing.guardian_phone,
      body.guardian_email ?? existing.guardian_email,
      body.address ?? existing.address,
      body.city ?? existing.city,
      body.medical_notes ?? existing.medical_notes,
      body.status ?? existing.status,
      Number(id)
    );
    syncStudentSearch(db, Number(id));
  });
  return { ok: true, id: Number(id) };
}

export function deleteStudent(db, id) {
  const existing = db.prepare('SELECT id FROM students WHERE id = ?').get(Number(id));
  if (!existing) throw httpError(404, 'Student not found');
  withTransaction(db, () => {
    db.prepare('DELETE FROM students WHERE id = ?').run(Number(id));
    db.prepare("DELETE FROM search_index WHERE entity_type = 'student' AND entity_id = ?").run(String(id));
  });
  return { ok: true };
}

// ---------- SCHOOLS & SESSIONS ----------
export function listSchools(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  return db.prepare(`
    SELECT s.*,
           (SELECT COUNT(DISTINCT e.student_id) FROM enrollments e WHERE e.school_id = s.id ${sessId ? 'AND e.session_id = ' + sessId : ''}) AS student_count,
           (SELECT COUNT(*) FROM teachers t WHERE t.school_id = s.id AND t.status = 'Active') AS teacher_count,
           (SELECT COUNT(*) FROM classes c WHERE c.school_id = s.id ${sessId ? 'AND c.session_id = ' + sessId : ''}) AS class_count,
           ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id WHERE e.school_id = s.id ${sessId ? 'AND e.session_id = ' + sessId : ''}), 1) AS avg_pct,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM attendance_students att JOIN enrollments e ON e.id = att.enrollment_id WHERE e.school_id = s.id ${sessId ? 'AND e.session_id = ' + sessId : ''}), 1) AS attendance_pct,
           (SELECT COALESCE(SUM(fi.amount_paid), 0) FROM fee_invoices fi WHERE fi.school_id = s.id ${sessId ? 'AND fi.session_id = ' + sessId : ''}) AS fee_paid,
           (SELECT COALESCE(SUM(fi.amount_due), 0) FROM fee_invoices fi WHERE fi.school_id = s.id ${sessId ? 'AND fi.session_id = ' + sessId : ''}) AS fee_due
    FROM schools s
    ORDER BY s.id ASC
  `).all();
}

export function createSchool(db, body) {
  if (!body.name || !body.code) throw httpError(400, 'School name and code are required');
  const id = Number(db.prepare(`
    INSERT INTO schools (code, name, board, established_year, address, city, state, phone, email, principal_name, capacity, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
  `).run(
    body.code.trim().toUpperCase(), body.name.trim(), body.board || 'CBSE',
    Number(body.established_year) || 2026, body.address || '', body.city || '', body.state || '',
    body.phone || '', body.email || '', body.principal_name || '', Number(body.capacity) || 600
  ).lastInsertRowid);
  rebuildSearchIndex(db);
  return { id };
}

export function createSession(db, body) {
  if (!body.name || !body.start_date || !body.end_date) {
    throw httpError(400, 'Session name, start date, and end date are required');
  }
  const id = Number(db.prepare(`
    INSERT INTO academic_sessions (name, start_date, end_date, is_active, status)
    VALUES (?, ?, ?, 0, ?)
  `).run(body.name.trim(), body.start_date, body.end_date, body.status || 'Planned').lastInsertRowid);
  return { id };
}

// ---------- CLASSES ----------
export function listClasses(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const conds = ['1=1'];
  const args = [];
  if (sessId) { conds.push('c.session_id = ?'); args.push(sessId); }
  if (schoolId) { conds.push('c.school_id = ?'); args.push(schoolId); }
  if (q.standard) { conds.push('c.standard = ?'); args.push(Number(q.standard)); }
  if (q.division) { conds.push('UPPER(c.division) = UPPER(?)'); args.push(q.division); }
  return db.prepare(`
    SELECT c.*, s.name AS school_name, s.code AS school_code, ac.name AS session_name,
           t.first_name || ' ' || t.last_name AS class_teacher_name,
           (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id) AS student_count,
           (SELECT COUNT(*) FROM class_subjects cs WHERE cs.class_id = c.id) AS subject_count,
           ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id WHERE e.class_id = c.id), 1) AS avg_pct,
           ROUND((SELECT SUM(CASE WHEN er.marks_obtained >= er.pass_marks THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id WHERE e.class_id = c.id), 1) AS pass_rate,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM attendance_students att WHERE att.class_id = c.id), 1) AS attendance_pct
    FROM classes c
    JOIN schools s ON s.id = c.school_id
    JOIN academic_sessions ac ON ac.id = c.session_id
    LEFT JOIN teachers t ON t.id = c.class_teacher_id
    WHERE ${conds.join(' AND ')}
    ORDER BY s.name ASC, c.standard ASC, c.division ASC
  `).all(...args);
}

export function getClassDetail(db, id) {
  const cls = db.prepare(`
    SELECT c.*, s.name AS school_name, s.code AS school_code, s.board,
           ac.name AS session_name,
           t.first_name || ' ' || t.last_name AS class_teacher_name, t.email AS class_teacher_email, t.phone AS class_teacher_phone
    FROM classes c
    JOIN schools s ON s.id = c.school_id
    JOIN academic_sessions ac ON ac.id = c.session_id
    LEFT JOIN teachers t ON t.id = c.class_teacher_id
    WHERE c.id = ?
  `).get(Number(id));
  if (!cls) throw httpError(404, 'Class not found');

  const subjects = db.prepare(`
    SELECT cs.*, sub.name AS subject_name, sub.code AS subject_code, sub.color, sub.department,
           t.first_name || ' ' || t.last_name AS teacher_name,
           ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id WHERE e.class_id = cs.class_id AND er.subject_id = cs.subject_id), 1) AS avg_pct
    FROM class_subjects cs
    JOIN subjects sub ON sub.id = cs.subject_id
    LEFT JOIN teachers t ON t.id = cs.teacher_id
    WHERE cs.class_id = ?
    ORDER BY sub.name ASC
  `).all(cls.id);

  const students = db.prepare(`
    SELECT st.id, st.admission_no, st.first_name || ' ' || st.last_name AS full_name,
           st.gender, st.house, st.guardian_phone, e.id AS enrollment_id, e.roll_number,
           ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er WHERE er.enrollment_id = e.id), 1) AS avg_pct,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM attendance_students att WHERE att.enrollment_id = e.id), 1) AS attendance_pct
    FROM enrollments e
    JOIN students st ON st.id = e.student_id
    WHERE e.class_id = ?
    ORDER BY e.roll_number ASC
  `).all(cls.id);

  return { class_info: cls, subjects, students };
}

// ---------- TEACHERS ----------
export function listTeachers(db, q) {
  const schoolId = resolveSchoolFilter(q.school_id);
  const sessId = resolveSessionFilter(db, q.session_id);
  const conds = ['1=1'];
  const args = [];
  if (schoolId) { conds.push('t.school_id = ?'); args.push(schoolId); }
  if (q.department) { conds.push('t.department = ?'); args.push(q.department); }
  if (q.subject_id) {
    conds.push('EXISTS (SELECT 1 FROM teacher_subjects ts WHERE ts.teacher_id = t.id AND ts.subject_id = ?)');
    args.push(Number(q.subject_id));
  }
  if (q.status) { conds.push('t.status = ?'); args.push(q.status); }
  if (q.search) {
    const like = `%${q.search.trim()}%`;
    conds.push(`(
      t.first_name || ' ' || t.last_name LIKE ?
      OR t.employee_id LIKE ?
      OR t.qualification LIKE ?
      OR t.department LIKE ?
      OR t.specialization LIKE ?
      OR EXISTS (SELECT 1 FROM teacher_subjects ts JOIN subjects sub ON sub.id = ts.subject_id WHERE ts.teacher_id = t.id AND sub.name LIKE ?)
    )`);
    args.push(like, like, like, like, like, like);
  }
  return db.prepare(`
    SELECT t.*, t.first_name || ' ' || t.last_name AS full_name, s.name AS school_name,
           (SELECT GROUP_CONCAT(sub.name, ', ') FROM teacher_subjects ts JOIN subjects sub ON sub.id = ts.subject_id WHERE ts.teacher_id = t.id) AS subjects,
           (SELECT COUNT(DISTINCT cs.class_id) FROM class_subjects cs JOIN classes c ON c.id = cs.class_id WHERE cs.teacher_id = t.id ${sessId ? 'AND c.session_id = ' + sessId : ''}) AS classes_count,
           (SELECT COALESCE(SUM(cs.periods_per_week), 0) FROM class_subjects cs JOIN classes c ON c.id = cs.class_id WHERE cs.teacher_id = t.id ${sessId ? 'AND c.session_id = ' + sessId : ''}) AS weekly_periods,
           ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Half Day') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM attendance_teachers att WHERE att.teacher_id = t.id), 1) AS attendance_pct
    FROM teachers t
    JOIN schools s ON s.id = t.school_id
    WHERE ${conds.join(' AND ')}
    ORDER BY t.department ASC, t.first_name ASC
  `).all(...args);
}

export function getTeacherDetail(db, id, q = {}) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const teacher = db.prepare(`
    SELECT t.*, t.first_name || ' ' || t.last_name AS full_name, s.name AS school_name, s.board
    FROM teachers t JOIN schools s ON s.id = t.school_id
    WHERE t.id = ?
  `).get(Number(id));
  if (!teacher) throw httpError(404, 'Teacher not found');

  const subjects = db.prepare(`
    SELECT sub.*, ts.is_primary FROM teacher_subjects ts
    JOIN subjects sub ON sub.id = ts.subject_id
    WHERE ts.teacher_id = ?
  `).all(teacher.id);

  const assignedClasses = db.prepare(`
    SELECT c.id AS class_id, c.standard, c.division, c.room_number, ac.name AS session_name,
           sub.name AS subject_name, sub.color AS subject_color, cs.periods_per_week,
           (CASE WHEN c.class_teacher_id = ? THEN 1 ELSE 0 END) AS is_class_teacher,
           (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id) AS student_count,
           ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id WHERE e.class_id = c.id AND er.subject_id = cs.subject_id), 1) AS class_subject_avg
    FROM class_subjects cs
    JOIN classes c ON c.id = cs.class_id
    JOIN academic_sessions ac ON ac.id = c.session_id
    JOIN subjects sub ON sub.id = cs.subject_id
    WHERE cs.teacher_id = ? ${sessId ? 'AND c.session_id = ' + sessId : ''}
    ORDER BY c.standard ASC, c.division ASC
  `).all(teacher.id, teacher.id);

  const attendance = db.prepare(`
    SELECT * FROM attendance_teachers WHERE teacher_id = ? ORDER BY date DESC LIMIT 30
  `).all(teacher.id);
  const presentCnt = attendance.filter((a) => a.status === 'Present' || a.status === 'Half Day').length;

  const assignments = db.prepare(`
    SELECT a.*, c.standard, c.division, sub.name AS subject_name
    FROM assignments a
    JOIN classes c ON c.id = a.class_id
    JOIN subjects sub ON sub.id = a.subject_id
    WHERE a.teacher_id = ? ${sessId ? 'AND a.session_id = ' + sessId : ''}
    ORDER BY a.due_date DESC
  `).all(teacher.id);

  return {
    teacher,
    subjects,
    assigned_classes: assignedClasses,
    attendance_pct: attendance.length ? Math.round((presentCnt * 1000) / attendance.length) / 10 : 0,
    attendance,
    assignments,
  };
}

export function createTeacher(db, body) {
  if (!body.first_name || !body.last_name || !body.qualification || !body.department) {
    throw httpError(400, 'Name, qualification, and department are required');
  }
  const schoolId = Number(body.school_id) || 1;
  return withTransaction(db, () => {
    const school = db.prepare('SELECT code FROM schools WHERE id = ?').get(schoolId);
    const seq = db.prepare('SELECT COUNT(*) AS c FROM teachers').get().c + 1;
    const empId = body.employee_id?.trim() || `${(school?.code || 'SCH').split('-')[0]}-T${String(seq).padStart(3, '0')}`;
    const id = Number(db.prepare(`
      INSERT INTO teachers (employee_id, school_id, first_name, last_name, gender, dob, phone, email, address, qualification, specialization, department, designation, experience_years, join_date, salary_monthly, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `).run(
      empId, schoolId, body.first_name.trim(), body.last_name.trim(),
      body.gender || 'Female', body.dob || '1990-05-15', body.phone || '', body.email || '',
      body.address || '', body.qualification.trim(), body.specialization || '',
      body.department, body.designation || 'Teacher', Number(body.experience_years) || 1,
      body.join_date || '2026-12-30', Number(body.salary_monthly) || 45000
    ).lastInsertRowid);

    if (Array.isArray(body.subject_ids)) {
      const insTS = db.prepare('INSERT OR IGNORE INTO teacher_subjects (teacher_id, subject_id, is_primary) VALUES (?, ?, ?)');
      body.subject_ids.forEach((sid, idx) => insTS.run(id, Number(sid), idx === 0 ? 1 : 0));
    }
    syncTeacherSearch(db, id);
    return { id, employee_id: empId };
  });
}

export function deleteTeacher(db, id) {
  const existing = db.prepare('SELECT id FROM teachers WHERE id = ?').get(Number(id));
  if (!existing) throw httpError(404, 'Teacher not found');
  withTransaction(db, () => {
    db.prepare('DELETE FROM teachers WHERE id = ?').run(Number(id));
    db.prepare("DELETE FROM search_index WHERE entity_type = 'teacher' AND entity_id = ?").run(String(id));
  });
  return { ok: true };
}

// ---------- ACADEMICS ----------
export function listExams(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  return db.prepare(`
    SELECT ex.*, ac.name AS session_name,
           (SELECT COUNT(*) FROM exam_results er WHERE er.exam_id = ex.id) AS result_count
    FROM exams ex
    JOIN academic_sessions ac ON ac.id = ex.session_id
    WHERE 1=1 ${sessId ? 'AND ex.session_id = ?' : ''}
    ORDER BY ex.exam_date ASC
  `).all(...(sessId ? [sessId] : []));
}

export function getExamResults(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const examId = q.exam_id ? Number(q.exam_id) : null;
  const std = q.standard ? Number(q.standard) : null;
  const div = q.division || null;
  const subjectId = q.subject_id ? Number(q.subject_id) : null;

  const conds = ['1=1'];
  const args = [];
  if (sessId) { conds.push('e.session_id = ?'); args.push(sessId); }
  if (schoolId) { conds.push('e.school_id = ?'); args.push(schoolId); }
  if (examId) { conds.push('er.exam_id = ?'); args.push(examId); }
  if (std) { conds.push('e.standard = ?'); args.push(std); }
  if (div) { conds.push('UPPER(e.division) = UPPER(?)'); args.push(div); }
  if (subjectId) { conds.push('er.subject_id = ?'); args.push(subjectId); }
  if (q.search) {
    const like = `%${q.search.trim()}%`;
    conds.push("(st.first_name || ' ' || st.last_name LIKE ? OR st.admission_no LIKE ?)");
    args.push(like, like);
  }

  return db.prepare(`
    SELECT er.*, st.first_name || ' ' || st.last_name AS student_name, st.admission_no,
           e.standard, e.division, e.roll_number,
           ex.name AS exam_name, ex.term,
           sub.name AS subject_name, sub.code AS subject_code,
           ROUND(er.marks_obtained * 100.0 / er.max_marks, 1) AS percentage
    FROM exam_results er
    JOIN enrollments e ON e.id = er.enrollment_id
    JOIN students st ON st.id = er.student_id
    JOIN exams ex ON ex.id = er.exam_id
    JOIN subjects sub ON sub.id = er.subject_id
    WHERE ${conds.join(' AND ')}
    ORDER BY e.standard ASC, e.division ASC, e.roll_number ASC, sub.name ASC
    LIMIT 300
  `).all(...args);
}

export function upsertExamResults(db, body) {
  const { entries } = body;
  if (!Array.isArray(entries) || !entries.length) throw httpError(400, 'Entries array required');
  const upsert = db.prepare(`
    INSERT INTO exam_results (exam_id, enrollment_id, student_id, subject_id, marks_obtained, max_marks, pass_marks, grade, remarks)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (exam_id, enrollment_id, subject_id)
    DO UPDATE SET marks_obtained = excluded.marks_obtained, grade = excluded.grade, remarks = excluded.remarks
  `);
  withTransaction(db, () => {
    for (const item of entries) {
      const marks = Math.max(0, Math.min(Number(item.marks_obtained), Number(item.max_marks || 100)));
      const maxM = Number(item.max_marks || 100);
      const passM = Number(item.pass_marks || (maxM === 50 ? 18 : 35));
      const pct = (marks / maxM) * 100;
      const grade = calcGrade(pct);
      upsert.run(Number(item.exam_id), Number(item.enrollment_id), Number(item.student_id), Number(item.subject_id), marks, maxM, passM, grade, item.remarks || '');
    }
  });
  return { ok: true, updated: entries.length };
}

export function getReportCard(db, studentId, q = {}) {
  const detail = getStudentDetail(db, studentId, q);
  const en = detail.active_enrollment;
  if (!en) throw httpError(404, 'No enrollment found for student');
  const examId = q.exam_id ? Number(q.exam_id) : null;

  // Group results by subject across exams (or single exam)
  const exams = examId
    ? db.prepare('SELECT * FROM exams WHERE id = ?').all(examId)
    : db.prepare('SELECT * FROM exams WHERE session_id = ? ORDER BY exam_date ASC').all(en.session_id);

  const subjRows = db.prepare(`
    SELECT sub.id, sub.name, sub.code, sub.color
    FROM class_subjects cs
    JOIN subjects sub ON sub.id = cs.subject_id
    WHERE cs.class_id = ?
    ORDER BY sub.is_core DESC, sub.name ASC
  `).all(en.class_id);

  const resMap = {};
  for (const r of detail.results) {
    resMap[`${r.subject_id}:${r.exam_id}`] = r;
  }

  // Class average per subject for benchmarking
  const classAvgs = db.prepare(`
    SELECT er.subject_id, ROUND(AVG(er.marks_obtained * 100.0 / er.max_marks), 1) AS class_avg
    FROM exam_results er
    JOIN enrollments e ON e.id = er.enrollment_id
    WHERE e.class_id = ? ${examId ? 'AND er.exam_id = ' + examId : ''}
    GROUP BY er.subject_id
  `).all(en.class_id);
  const classAvgMap = Object.fromEntries(classAvgs.map((c) => [c.subject_id, c.class_avg]));

  const rows = subjRows.map((sub) => {
    const scores = {};
    let totalObt = 0, totalMax = 0;
    for (const ex of exams) {
      const r = resMap[`${sub.id}:${ex.id}`];
      if (r) {
        scores[ex.id] = { obtained: r.marks_obtained, max: r.max_marks, grade: r.grade, remarks: r.remarks };
        totalObt += r.marks_obtained;
        totalMax += r.max_marks;
      } else {
        scores[ex.id] = null;
      }
    }
    const pct = totalMax > 0 ? Math.round((totalObt * 1000) / totalMax) / 10 : 0;
    return {
      subject: sub,
      scores,
      total_obtained: totalObt,
      total_max: totalMax,
      percentage: pct,
      grade: calcGrade(pct),
      class_avg: classAvgMap[sub.id] || 0,
    };
  });

  const grandObt = rows.reduce((s, r) => s + r.total_obtained, 0);
  const grandMax = rows.reduce((s, r) => s + r.total_max, 0);
  const grandPct = grandMax > 0 ? Math.round((grandObt * 1000) / grandMax) / 10 : 0;

  return {
    student: detail.student,
    enrollment: en,
    exams,
    rows,
    totals: {
      obtained: grandObt,
      max: grandMax,
      percentage: grandPct,
      grade: calcGrade(grandPct),
      result_status: rows.every((r) => r.percentage >= 35 || r.total_max === 0) ? 'PASS' : 'NEEDS IMPROVEMENT',
      class_rank: detail.summary.class_rank,
      class_size: detail.summary.class_size,
    },
    attendance: detail.attendance_summary,
  };
}

export function listAssignments(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const conds = ['1=1'];
  const args = [];
  if (sessId) { conds.push('a.session_id = ?'); args.push(sessId); }
  if (schoolId) { conds.push('c.school_id = ?'); args.push(schoolId); }
  if (q.standard) { conds.push('c.standard = ?'); args.push(Number(q.standard)); }
  if (q.division) { conds.push('UPPER(c.division) = UPPER(?)'); args.push(q.division); }
  if (q.subject_id) { conds.push('a.subject_id = ?'); args.push(Number(q.subject_id)); }

  return db.prepare(`
    SELECT a.*, c.standard, c.division, s.name AS school_name,
           sub.name AS subject_name, sub.color AS subject_color,
           t.first_name || ' ' || t.last_name AS teacher_name,
           (SELECT COUNT(*) FROM assignment_submissions asub WHERE asub.assignment_id = a.id) AS total_students,
           (SELECT COUNT(*) FROM assignment_submissions asub WHERE asub.assignment_id = a.id AND asub.status IN ('Submitted','Graded','Late')) AS submitted_count,
           (SELECT COUNT(*) FROM assignment_submissions asub WHERE asub.assignment_id = a.id AND asub.status = 'Graded') AS graded_count,
           ROUND((SELECT AVG(asub.score) FROM assignment_submissions asub WHERE asub.assignment_id = a.id AND asub.score IS NOT NULL), 1) AS avg_score
    FROM assignments a
    JOIN classes c ON c.id = a.class_id
    JOIN schools s ON s.id = c.school_id
    JOIN subjects sub ON sub.id = a.subject_id
    LEFT JOIN teachers t ON t.id = a.teacher_id
    WHERE ${conds.join(' AND ')}
    ORDER BY a.due_date DESC, a.id DESC
  `).all(...args);
}

export function createAssignment(db, body) {
  if (!body.class_id || !body.subject_id || !body.title || !body.due_date) {
    throw httpError(400, 'Class, subject, title, and due date are required');
  }
  return withTransaction(db, () => {
    const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(Number(body.class_id));
    if (!cls) throw httpError(404, 'Class not found');
    const cs = db.prepare('SELECT teacher_id FROM class_subjects WHERE class_id = ? AND subject_id = ?').get(cls.id, Number(body.subject_id));
    const aId = Number(db.prepare(`
      INSERT INTO assignments (class_id, subject_id, teacher_id, session_id, title, description, assigned_date, due_date, max_score, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `).run(
      cls.id, Number(body.subject_id), body.teacher_id ? Number(body.teacher_id) : (cs?.teacher_id || cls.class_teacher_id),
      cls.session_id, body.title.trim(), body.description || '',
      body.assigned_date || '2026-12-30', body.due_date, Number(body.max_score) || 20
    ).lastInsertRowid);

    const students = db.prepare('SELECT id AS enrollment_id, student_id FROM enrollments WHERE class_id = ?').all(cls.id);
    const insSub = db.prepare('INSERT INTO assignment_submissions (assignment_id, student_id, enrollment_id, status) VALUES (?, ?, ?, ?)');
    for (const s of students) insSub.run(aId, s.student_id, s.enrollment_id, 'Pending');
    rebuildSearchIndex(db);
    return { id: aId };
  });
}

export function getAssignmentSubmissions(db, assignmentId) {
  const assignment = db.prepare(`
    SELECT a.*, c.standard, c.division, sub.name AS subject_name, t.first_name || ' ' || t.last_name AS teacher_name
    FROM assignments a
    JOIN classes c ON c.id = a.class_id
    JOIN subjects sub ON sub.id = a.subject_id
    LEFT JOIN teachers t ON t.id = a.teacher_id
    WHERE a.id = ?
  `).get(Number(assignmentId));
  if (!assignment) throw httpError(404, 'Assignment not found');

  const submissions = db.prepare(`
    SELECT asub.*, st.first_name || ' ' || st.last_name AS student_name, e.roll_number
    FROM assignment_submissions asub
    JOIN students st ON st.id = asub.student_id
    JOIN enrollments e ON e.id = asub.enrollment_id
    WHERE asub.assignment_id = ?
    ORDER BY e.roll_number ASC
  `).all(assignment.id);
  return { assignment, submissions };
}

export function updateSubmission(db, submissionId, body) {
  const ex = db.prepare('SELECT * FROM assignment_submissions WHERE id = ?').get(Number(submissionId));
  if (!ex) throw httpError(404, 'Submission not found');
  const status = body.status || (body.score !== null && body.score !== undefined ? 'Graded' : ex.status);
  db.prepare(`
    UPDATE assignment_submissions SET score = ?, status = ?, feedback = ?, submitted_at = COALESCE(submitted_at, ?)
    WHERE id = ?
  `).run(body.score === '' || body.score === null || body.score === undefined ? ex.score : Number(body.score), status, body.feedback ?? ex.feedback, '2026-12-30', Number(submissionId));
  return { ok: true };
}

// ---------- ATTENDANCE ----------
export function getAttendanceSummary(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const eConds = ['1=1'];
  const eArgs = [];
  if (sessId) { eConds.push('e.session_id = ?'); eArgs.push(sessId); }
  if (schoolId) { eConds.push('e.school_id = ?'); eArgs.push(schoolId); }
  const eWhere = eConds.join(' AND ');

  const dailyTrend = db.prepare(`
    SELECT att.date,
           SUM(CASE WHEN att.status = 'Present' THEN 1 ELSE 0 END) AS present,
           SUM(CASE WHEN att.status = 'Absent' THEN 1 ELSE 0 END) AS absent,
           SUM(CASE WHEN att.status = 'Late' THEN 1 ELSE 0 END) AS late,
           SUM(CASE WHEN att.status = 'Excused' THEN 1 ELSE 0 END) AS excused,
           ROUND(SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pct
    FROM attendance_students att
    JOIN enrollments e ON e.id = att.enrollment_id
    WHERE ${eWhere}
    GROUP BY att.date
    ORDER BY att.date ASC
  `).all(...eArgs);

  const byStandard = db.prepare(`
    SELECT e.standard,
           ROUND(SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pct,
           SUM(CASE WHEN att.status = 'Absent' THEN 1 ELSE 0 END) AS absences
    FROM attendance_students att
    JOIN enrollments e ON e.id = att.enrollment_id
    WHERE ${eWhere}
    GROUP BY e.standard
    ORDER BY e.standard ASC
  `).all(...eArgs);

  const lowAttendance = db.prepare(`
    SELECT st.id, st.first_name || ' ' || st.last_name AS full_name, st.admission_no,
           e.standard, e.division, e.roll_number, s.name AS school_name,
           COUNT(*) AS total_days,
           SUM(CASE WHEN att.status = 'Absent' THEN 1 ELSE 0 END) AS absent_days,
           ROUND(SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pct
    FROM attendance_students att
    JOIN enrollments e ON e.id = att.enrollment_id
    JOIN students st ON st.id = e.student_id
    JOIN schools s ON s.id = e.school_id
    WHERE ${eWhere}
    GROUP BY e.id
    HAVING pct < 80
    ORDER BY pct ASC
    LIMIT 25
  `).all(...eArgs);

  const teacherAvg = db.prepare(`
    SELECT ROUND(SUM(CASE WHEN status IN ('Present','Half Day') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pct,
           SUM(CASE WHEN status = 'On Leave' THEN 1 ELSE 0 END) AS leaves,
           SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absences
    FROM attendance_teachers
    WHERE 1=1 ${schoolId ? 'AND school_id = ?' : ''}
  `).get(...(schoolId ? [schoolId] : []));

  return { daily_trend: dailyTrend, by_standard: byStandard, low_attendance: lowAttendance, teacher_summary: teacherAvg };
}

export function getStudentAttendanceSheet(db, q) {
  const date = q.date || '2026-12-30';
  const classId = q.class_id ? Number(q.class_id) : null;
  if (!classId) throw httpError(400, 'class_id is required');
  const cls = db.prepare('SELECT c.*, s.name AS school_name FROM classes c JOIN schools s ON s.id = c.school_id WHERE c.id = ?').get(classId);
  if (!cls) throw httpError(404, 'Class not found');

  const rows = db.prepare(`
    SELECT e.id AS enrollment_id, e.student_id, e.roll_number,
           st.first_name || ' ' || st.last_name AS full_name, st.admission_no,
           COALESCE(att.status, 'Present') AS status,
           COALESCE(att.remarks, '') AS remarks,
           CASE WHEN att.id IS NOT NULL THEN 1 ELSE 0 END AS is_recorded
    FROM enrollments e
    JOIN students st ON st.id = e.student_id
    LEFT JOIN attendance_students att ON att.student_id = e.student_id AND att.date = ?
    WHERE e.class_id = ?
    ORDER BY e.roll_number ASC
  `).all(date, classId);

  return { date, class_info: cls, rows };
}

export function saveStudentAttendance(db, body) {
  const { date, class_id, records } = body;
  if (!date || !class_id || !Array.isArray(records)) throw httpError(400, 'date, class_id, and records required');
  const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(Number(class_id));
  if (!cls) throw httpError(404, 'Class not found');

  const upsert = db.prepare(`
    INSERT INTO attendance_students (date, enrollment_id, student_id, class_id, session_id, status, remarks)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (date, student_id)
    DO UPDATE SET status = excluded.status, remarks = excluded.remarks
  `);
  withTransaction(db, () => {
    for (const r of records) {
      upsert.run(date, Number(r.enrollment_id), Number(r.student_id), cls.id, cls.session_id, r.status || 'Present', r.remarks || '');
    }
  });
  return { ok: true, saved: records.length };
}

export function getTeacherAttendanceSheet(db, q) {
  const date = q.date || '2026-12-30';
  const schoolId = resolveSchoolFilter(q.school_id);
  const rows = db.prepare(`
    SELECT t.id AS teacher_id, t.employee_id, t.first_name || ' ' || t.last_name AS full_name,
           t.department, t.designation, t.school_id, s.name AS school_name,
           COALESCE(att.status, 'Present') AS status,
           COALESCE(att.remarks, '') AS remarks,
           CASE WHEN att.id IS NOT NULL THEN 1 ELSE 0 END AS is_recorded
    FROM teachers t
    JOIN schools s ON s.id = t.school_id
    LEFT JOIN attendance_teachers att ON att.teacher_id = t.id AND att.date = ?
    WHERE t.status = 'Active' ${schoolId ? 'AND t.school_id = ?' : ''}
    ORDER BY s.name ASC, t.department ASC, t.first_name ASC
  `).all(...(schoolId ? [date, schoolId] : [date]));
  return { date, rows };
}

export function saveTeacherAttendance(db, body) {
  const { date, records } = body;
  if (!date || !Array.isArray(records)) throw httpError(400, 'date and records required');
  const upsert = db.prepare(`
    INSERT INTO attendance_teachers (date, teacher_id, school_id, status, remarks)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (date, teacher_id)
    DO UPDATE SET status = excluded.status, remarks = excluded.remarks
  `);
  withTransaction(db, () => {
    for (const r of records) {
      upsert.run(date, Number(r.teacher_id), Number(r.school_id), r.status || 'Present', r.remarks || '');
    }
  });
  return { ok: true, saved: records.length };
}

// ---------- FEES & FINANCIALS ----------
export function getFeesSummary(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const conds = ['1=1'];
  const args = [];
  if (sessId) { conds.push('fi.session_id = ?'); args.push(sessId); }
  if (schoolId) { conds.push('fi.school_id = ?'); args.push(schoolId); }
  const where = conds.join(' AND ');

  const totals = db.prepare(`
    SELECT COALESCE(SUM(fi.amount_due), 0) AS total_due,
           COALESCE(SUM(fi.amount_paid), 0) AS total_paid,
           COALESCE(SUM(fi.amount_due - fi.amount_paid), 0) AS total_pending,
           COUNT(*) AS total_invoices,
           SUM(CASE WHEN fi.status = 'Paid' THEN 1 ELSE 0 END) AS paid_count,
           SUM(CASE WHEN fi.status = 'Partial' THEN 1 ELSE 0 END) AS partial_count,
           SUM(CASE WHEN fi.status = 'Pending' THEN 1 ELSE 0 END) AS pending_count,
           SUM(CASE WHEN fi.status = 'Overdue' THEN 1 ELSE 0 END) AS overdue_count
    FROM fee_invoices fi WHERE ${where}
  `).get(...args);

  const byStandard = db.prepare(`
    SELECT e.standard,
           COALESCE(SUM(fi.amount_due), 0) AS amount_due,
           COALESCE(SUM(fi.amount_paid), 0) AS amount_paid,
           COALESCE(SUM(fi.amount_due - fi.amount_paid), 0) AS balance
    FROM fee_invoices fi
    JOIN enrollments e ON e.id = fi.enrollment_id
    WHERE ${where}
    GROUP BY e.standard
    ORDER BY e.standard ASC
  `).all(...args);

  const byMethod = db.prepare(`
    SELECT fp.method, COUNT(*) AS count, COALESCE(SUM(fp.amount), 0) AS total
    FROM fee_payments fp
    JOIN fee_invoices fi ON fi.id = fp.invoice_id
    WHERE ${where}
    GROUP BY fp.method
    ORDER BY total DESC
  `).all(...args);

  const byMonth = db.prepare(`
    SELECT substr(fp.payment_date, 1, 7) AS month, COALESCE(SUM(fp.amount), 0) AS total, COUNT(*) AS count
    FROM fee_payments fp
    JOIN fee_invoices fi ON fi.id = fp.invoice_id
    WHERE ${where}
    GROUP BY substr(fp.payment_date, 1, 7)
    ORDER BY month ASC
  `).all(...args);

  return {
    totals: {
      ...totals,
      collection_rate: totals.total_due > 0 ? Math.round((totals.total_paid * 1000) / totals.total_due) / 10 : 0,
    },
    by_standard: byStandard,
    by_method: byMethod,
    by_month: byMonth,
  };
}

export function listFeeStructures(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const conds = ['1=1'];
  const args = [];
  if (sessId) { conds.push('fs.session_id = ?'); args.push(sessId); }
  if (schoolId) { conds.push('fs.school_id = ?'); args.push(schoolId); }
  return db.prepare(`
    SELECT fs.*, s.name AS school_name, ac.name AS session_name
    FROM fee_structures fs
    JOIN schools s ON s.id = fs.school_id
    JOIN academic_sessions ac ON ac.id = fs.session_id
    WHERE ${conds.join(' AND ')}
    ORDER BY s.name ASC, fs.standard ASC
  `).all(...args);
}

export function upsertFeeStructure(db, body) {
  const tuition = Number(body.tuition_fee) || 0;
  const lab = Number(body.lab_fee) || 0;
  const library = Number(body.library_fee) || 0;
  const sports = Number(body.sports_fee) || 0;
  const transport = Number(body.transport_fee) || 0;
  const misc = Number(body.misc_fee) || 0;
  const total = tuition + lab + library + sports + transport + misc;
  db.prepare(`
    INSERT INTO fee_structures (school_id, session_id, standard, tuition_fee, lab_fee, library_fee, sports_fee, transport_fee, misc_fee, total_annual)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (school_id, session_id, standard)
    DO UPDATE SET tuition_fee = excluded.tuition_fee, lab_fee = excluded.lab_fee, library_fee = excluded.library_fee,
                  sports_fee = excluded.sports_fee, transport_fee = excluded.transport_fee, misc_fee = excluded.misc_fee,
                  total_annual = excluded.total_annual
  `).run(Number(body.school_id), Number(body.session_id), Number(body.standard), tuition, lab, library, sports, transport, misc, total);
  return { ok: true, total_annual: total };
}

export function listInvoices(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const conds = ['1=1'];
  const args = [];
  if (sessId) { conds.push('fi.session_id = ?'); args.push(sessId); }
  if (schoolId) { conds.push('fi.school_id = ?'); args.push(schoolId); }
  if (q.standard) { conds.push('e.standard = ?'); args.push(Number(q.standard)); }
  if (q.division) { conds.push('UPPER(e.division) = UPPER(?)'); args.push(q.division); }
  if (q.status) { conds.push('fi.status = ?'); args.push(q.status); }
  if (q.term) { conds.push('fi.term = ?'); args.push(q.term); }
  if (q.search) {
    const like = `%${q.search.trim()}%`;
    conds.push("(fi.invoice_no LIKE ? OR st.first_name || ' ' || st.last_name LIKE ? OR st.admission_no LIKE ?)");
    args.push(like, like, like);
  }
  return db.prepare(`
    SELECT fi.*, (fi.amount_due - fi.amount_paid) AS balance,
           st.first_name || ' ' || st.last_name AS student_name, st.admission_no,
           e.standard, e.division, e.roll_number, s.name AS school_name
    FROM fee_invoices fi
    JOIN students st ON st.id = fi.student_id
    JOIN enrollments e ON e.id = fi.enrollment_id
    JOIN schools s ON s.id = fi.school_id
    WHERE ${conds.join(' AND ')}
    ORDER BY CASE fi.status WHEN 'Overdue' THEN 1 WHEN 'Pending' THEN 2 WHEN 'Partial' THEN 3 ELSE 4 END, fi.due_date ASC
    LIMIT 200
  `).all(...args);
}

export function listPayments(db, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);
  const conds = ['1=1'];
  const args = [];
  if (sessId) { conds.push('fi.session_id = ?'); args.push(sessId); }
  if (schoolId) { conds.push('fi.school_id = ?'); args.push(schoolId); }
  if (q.method) { conds.push('fp.method = ?'); args.push(q.method); }
  if (q.search) {
    const like = `%${q.search.trim()}%`;
    conds.push("(fp.receipt_no LIKE ? OR fi.invoice_no LIKE ? OR st.first_name || ' ' || st.last_name LIKE ?)");
    args.push(like, like, like);
  }
  return db.prepare(`
    SELECT fp.*, fi.invoice_no, fi.term,
           st.first_name || ' ' || st.last_name AS student_name, st.admission_no,
           e.standard, e.division, e.roll_number, s.name AS school_name
    FROM fee_payments fp
    JOIN fee_invoices fi ON fi.id = fp.invoice_id
    JOIN students st ON st.id = fp.student_id
    JOIN enrollments e ON e.id = fi.enrollment_id
    JOIN schools s ON s.id = fi.school_id
    WHERE ${conds.join(' AND ')}
    ORDER BY fp.payment_date DESC, fp.id DESC
    LIMIT 150
  `).all(...args);
}

export function recordPayment(db, body) {
  const invId = Number(body.invoice_id);
  const amount = Math.round(Number(body.amount));
  if (!invId || !amount || amount <= 0) throw httpError(400, 'Valid invoice_id and positive amount required');

  return withTransaction(db, () => {
    const inv = db.prepare('SELECT * FROM fee_invoices WHERE id = ?').get(invId);
    if (!inv) throw httpError(404, 'Invoice not found');
    const balance = inv.amount_due - inv.amount_paid;
    if (amount > balance) throw httpError(400, `Payment exceeds pending balance (${balance})`);

    const recSeq = db.prepare('SELECT COUNT(*) AS c FROM fee_payments').get().c + 8001;
    const receiptNo = `RCP-26-${recSeq + Math.floor(Math.random() * 50)}`;
    const method = body.method || 'UPI';
    const refNo = body.reference_no?.trim() || `${method.slice(0, 3).toUpperCase()}${Date.now().toString().slice(-8)}`;
    const payDate = body.payment_date || '2026-12-30';

    const payId = Number(db.prepare(`
      INSERT INTO fee_payments (receipt_no, invoice_id, student_id, amount, payment_date, method, reference_no, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(receiptNo, inv.id, inv.student_id, amount, payDate, method, refNo, body.remarks || '').lastInsertRowid);

    const newPaid = inv.amount_paid + amount;
    const newStatus = newPaid >= inv.amount_due ? 'Paid' : 'Partial';
    db.prepare('UPDATE fee_invoices SET amount_paid = ?, status = ? WHERE id = ?').run(newPaid, newStatus, inv.id);

    return { ok: true, id: payId, receipt_no: receiptNo, new_status: newStatus, amount_paid: newPaid, balance: inv.amount_due - newPaid };
  });
}

// ---------- CSV EXPORTS ----------
export function exportCsv(db, type, q) {
  const sessId = resolveSessionFilter(db, q.session_id);
  const schoolId = resolveSchoolFilter(q.school_id);

  if (type === 'students') {
    const rows = listStudents(db, { ...q, page: 1, page_size: 1000 }).data;
    return {
      filename: 'students_export.csv',
      csv: toCsv([
        { key: 'admission_no', label: 'Admission No' },
        { key: 'full_name', label: 'Student Name' },
        { key: 'school_name', label: 'School' },
        { key: 'standard', label: 'Standard' },
        { key: 'division', label: 'Division' },
        { key: 'roll_number', label: 'Roll No' },
        { key: 'gender', label: 'Gender' },
        { key: 'dob', label: 'DOB' },
        { key: 'guardian_name', label: 'Guardian' },
        { key: 'guardian_phone', label: 'Phone' },
        { key: 'avg_pct', label: 'Avg %' },
        { key: 'attendance_pct', label: 'Attendance %' },
        { key: 'pending_fees', label: 'Pending Fees' },
        { key: 'status', label: 'Status' },
      ], rows),
    };
  }
  if (type === 'teachers') {
    const rows = listTeachers(db, q);
    return {
      filename: 'teachers_export.csv',
      csv: toCsv([
        { key: 'employee_id', label: 'Employee ID' },
        { key: 'full_name', label: 'Teacher Name' },
        { key: 'school_name', label: 'School' },
        { key: 'department', label: 'Department' },
        { key: 'designation', label: 'Designation' },
        { key: 'qualification', label: 'Qualification' },
        { key: 'subjects', label: 'Subjects' },
        { key: 'experience_years', label: 'Experience (Yrs)' },
        { key: 'classes_count', label: 'Classes' },
        { key: 'attendance_pct', label: 'Attendance %' },
      ], rows),
    };
  }
  if (type === 'analytics') {
    const data = getStandardsAnalytics(db, q);
    return {
      filename: 'standard_analytics_export.csv',
      csv: toCsv([
        { key: 'standard', label: 'Standard' },
        { key: 'students', label: 'Students' },
        { key: 'divisions', label: 'Divisions' },
        { key: 'avg_pct', label: 'Average %' },
        { key: 'pass_rate', label: 'Pass Rate %' },
        { key: 'distinction_rate', label: 'Distinction %' },
        { key: 'attendance_pct', label: 'Attendance %' },
        { key: 'fee_due', label: 'Fees Due' },
        { key: 'fee_paid', label: 'Fees Paid' },
        { key: 'fee_collection_pct', label: 'Collection %' },
      ], data.by_standard),
    };
  }
  if (type === 'fees') {
    const rows = listInvoices(db, q);
    return {
      filename: 'fee_invoices_export.csv',
      csv: toCsv([
        { key: 'invoice_no', label: 'Invoice No' },
        { key: 'student_name', label: 'Student' },
        { key: 'standard', label: 'Standard' },
        { key: 'division', label: 'Division' },
        { key: 'term', label: 'Term' },
        { key: 'amount_due', label: 'Amount Due' },
        { key: 'amount_paid', label: 'Amount Paid' },
        { key: 'balance', label: 'Balance' },
        { key: 'due_date', label: 'Due Date' },
        { key: 'status', label: 'Status' },
      ], rows),
    };
  }
  throw httpError(400, `Unknown export type: ${type}`);
}
