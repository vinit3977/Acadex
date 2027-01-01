// In-browser static demo adapter for GitHub Pages / Netlify / Vercel / Render Static Sites
// Automatically activates only when no backend API is reachable.

let db = null;

function rng(seed = 20261231) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const calcGrade = (p) => (p >= 90 ? 'A+' : p >= 80 ? 'A' : p >= 70 ? 'B+' : p >= 60 ? 'B' : p >= 50 ? 'C' : p >= 40 ? 'D' : 'F');
const pctToGpa4 = (p) => (p >= 93 ? 4.0 : p >= 90 ? 3.7 : p >= 87 ? 3.3 : p >= 83 ? 3.0 : p >= 80 ? 2.7 : p >= 77 ? 2.3 : p >= 73 ? 2.0 : p >= 70 ? 1.7 : p >= 60 ? 1.0 : 0.0);

function initDemoDb() {
  if (db) return db;
  const r = rng(424242);
  const schools = [
    { id: 1, code: 'OPS-MAIN', name: 'Oakridge Public School', board: 'CBSE', established_year: 1998, address: '42 Baner Knowledge Corridor', city: 'Pune', state: 'Maharashtra', phone: '+91 20 2729 4100', principal_name: 'Dr. Madhuri Gokhale', status: 'Active' },
    { id: 2, code: 'SPA-NORTH', name: 'Silverpine Academy', board: 'ICSE', established_year: 2006, address: '18 Kalyani Greens Avenue', city: 'Pune', state: 'Maharashtra', phone: '+91 20 2668 8300', principal_name: 'Mr. Sanjay Kulkarni', status: 'Active' },
  ];
  const sessions = [
    { id: 2, name: '2026-27', start_date: '2026-06-01', end_date: '2027-04-24', is_active: 1, status: 'Active' },
    { id: 1, name: '2025-26', start_date: '2025-06-02', end_date: '2026-04-20', is_active: 0, status: 'Completed' },
  ];
  const subjects = [
    { id: 1, code: 'ENG', name: 'English', department: 'Languages', min_standard: 1, max_standard: 10, color: '#2563eb' },
    { id: 2, code: 'MATH', name: 'Mathematics', department: 'Mathematics', min_standard: 1, max_standard: 10, color: '#0284c7' },
    { id: 3, code: 'HIN', name: 'Hindi', department: 'Languages', min_standard: 1, max_standard: 10, color: '#d97706' },
    { id: 4, code: 'SCI', name: 'Science', department: 'Sciences', min_standard: 1, max_standard: 10, color: '#059669' },
    { id: 5, code: 'SST', name: 'Social Studies', department: 'Social Sciences', min_standard: 1, max_standard: 10, color: '#b45309' },
    { id: 6, code: 'CS', name: 'Computer Science', department: 'Computer Science', min_standard: 1, max_standard: 10, color: '#6366f1' },
  ];
  const fns = ['Aarav', 'Ananya', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Ishita', 'Varun', 'Sneha', 'Arjun', 'Kavya', 'Nikhil', 'Riya', 'Siddharth', 'Tanvi', 'Pranav'];
  const lns = ['Sharma', 'Patel', 'Kulkarni', 'Joshi', 'Mehta', 'Kapoor', 'Iyer', 'Nair', 'Desai', 'Gupta', 'Verma', 'Rao'];
  const houses = ['Emerald', 'Sapphire', 'Crimson', 'Amber'];
  const teachers = [
    { id: 1, employee_id: 'OPS-T001', full_name: 'Rajesh Kulkarni', school_id: 1, school_name: schools[0].name, department: 'Mathematics', designation: 'HOD', qualification: 'M.Sc, B.Ed, Ph.D', specialization: 'Algebra', experience_years: 18, join_date: '2008-06-01', phone: '+91 9810001001', email: 'rajesh.kulkarni@oakridge.edu', subjects: 'Mathematics', classes_count: 5, weekly_periods: 26, attendance_pct: 97.4, status: 'Active' },
    { id: 2, employee_id: 'OPS-T002', full_name: 'Kavita Nair', school_id: 1, school_name: schools[0].name, department: 'Languages', designation: 'HOD', qualification: 'M.A, B.Ed', specialization: 'Literature', experience_years: 16, join_date: '2010-06-01', phone: '+91 9810001002', email: 'kavita.nair@oakridge.edu', subjects: 'English', classes_count: 5, weekly_periods: 24, attendance_pct: 95.8, status: 'Active' },
    { id: 3, employee_id: 'OPS-T003', full_name: 'Vikram Iyer', school_id: 1, school_name: schools[0].name, department: 'Sciences', designation: 'HOD', qualification: 'M.Sc, B.Ed', specialization: 'Physics', experience_years: 15, join_date: '2011-06-01', phone: '+91 9810001003', email: 'vikram.iyer@oakridge.edu', subjects: 'Science', classes_count: 4, weekly_periods: 22, attendance_pct: 96.2, status: 'Active' },
    { id: 4, employee_id: 'OPS-T004', full_name: 'Priyanka Kapoor', school_id: 1, school_name: schools[0].name, department: 'Computer Science', designation: 'HOD', qualification: 'MCA, B.Ed', specialization: 'Algorithms', experience_years: 11, join_date: '2015-06-01', phone: '+91 9810001004', email: 'priyanka.kapoor@oakridge.edu', subjects: 'Computer Science', classes_count: 6, weekly_periods: 24, attendance_pct: 94.9, status: 'Active' },
    { id: 5, employee_id: 'SPA-T005', full_name: 'Harish Menon', school_id: 2, school_name: schools[1].name, department: 'Mathematics', designation: 'HOD', qualification: 'M.Sc, M.Ed', specialization: 'Geometry', experience_years: 14, join_date: '2012-06-01', phone: '+91 9810001005', email: 'harish.menon@silverpine.edu', subjects: 'Mathematics', classes_count: 5, weekly_periods: 25, attendance_pct: 96.7, status: 'Active' },
    { id: 6, employee_id: 'SPA-T006', full_name: 'Rekha Mishra', school_id: 2, school_name: schools[1].name, department: 'Social Sciences', designation: 'Senior Teacher', qualification: 'M.A, B.Ed', specialization: 'History', experience_years: 12, join_date: '2014-06-01', phone: '+91 9810001006', email: 'rekha.mishra@silverpine.edu', subjects: 'Social Studies', classes_count: 5, weekly_periods: 22, attendance_pct: 95.1, status: 'Active' },
  ];

  const classes = [];
  const students = [];
  const exams = [
    { id: 1, session_id: 2, session_name: '2026-27', name: 'Unit Test 1', code: 'UT1-2627', term: 'Term 1', exam_date: '2026-07-24', weightage: 15, max_marks: 50, pass_marks: 18, result_count: 720 },
    { id: 2, session_id: 2, session_name: '2026-27', name: 'Mid-Term Examination', code: 'MT-2627', term: 'Term 1', exam_date: '2026-09-25', weightage: 30, max_marks: 100, pass_marks: 35, result_count: 720 },
    { id: 3, session_id: 2, session_name: '2026-27', name: 'Unit Test 2', code: 'UT2-2627', term: 'Term 2', exam_date: '2026-11-18', weightage: 15, max_marks: 50, pass_marks: 18, result_count: 720 },
    { id: 4, session_id: 2, session_name: '2026-27', name: 'Term-2 Assessment', code: 'T2A-2627', term: 'Term 2', exam_date: '2026-12-19', weightage: 40, max_marks: 100, pass_marks: 35, result_count: 720 },
  ];

  let cid = 1, sid = 1;
  for (let std = 1; std <= 10; std++) {
    for (const [schId, div] of [[1, 'A'], [1, 'B'], [2, 'A']]) {
      const sch = schools[schId - 1];
      const ct = teachers[(std + schId) % teachers.length];
      const clsStudents = [];
      for (let roll = 1; roll <= 4; roll++) {
        const fn = fns[(sid * 3 + roll) % fns.length];
        const ln = lns[(sid * 5 + std) % lns.length];
        const isRisk = r() < 0.1;
        const avg = Math.round((isRisk ? 38 + r() * 14 : 62 + r() * 32 - std * 0.4) * 10) / 10;
        const att = Math.round((isRisk ? 62 + r() * 12 : 84 + r() * 15) * 10) / 10;
        const pending = r() < 0.35 ? Math.round((12000 + r() * 20000) / 100) * 100 : 0;
        const st = {
          id: sid++, admission_no: `${sch.code.split('-')[0]}-2026-${1000 + sid}`,
          first_name: fn, last_name: ln, full_name: `${fn} ${ln}`,
          gender: roll % 2 === 0 ? 'Female' : 'Male', dob: `${2021 - std}-0${(roll % 9) + 1}-14`,
          blood_group: pick(r, ['O+', 'A+', 'B+', 'AB+']), house: pick(r, houses),
          guardian_name: `${pick(r, fns)} ${ln}`, guardian_relation: 'Parent',
          guardian_phone: `+91 98${Math.floor(10000000 + r() * 89999999)}`,
          city: 'Pune', admission_date: '2026-06-05', status: 'Active',
          school_id: sch.id, school_name: sch.name, board: sch.board,
          session_id: 2, session_name: '2026-27', class_id: cid, standard: std, division: div, roll_number: roll,
          avg_pct: avg, avg_percentage: avg, attendance_pct: att, pending_fees: pending,
        };
        students.push(st);
        clsStudents.push(st);
      }
      const cAvg = Math.round((clsStudents.reduce((s, x) => s + x.avg_pct, 0) / clsStudents.length) * 10) / 10;
      const cAtt = Math.round((clsStudents.reduce((s, x) => s + x.attendance_pct, 0) / clsStudents.length) * 10) / 10;
      classes.push({
        id: cid++, school_id: sch.id, school_name: sch.name, school_code: sch.code,
        session_id: 2, session_name: '2026-27', standard: std, division: div,
        room_number: `${schId === 1 ? 'A' : 'N'}${std}${div === 'A' ? '01' : '02'}`,
        capacity: 30, class_teacher_id: ct.id, class_teacher_name: ct.full_name,
        student_count: clsStudents.length, avg_pct: cAvg, avg_percentage: cAvg, pass_rate: 96.5, attendance_pct: cAtt,
      });
    }
  }

  const invoices = students.map((st, i) => {
    const due = 18000 + st.standard * 1800;
    const paid = st.pending_fees > 0 ? Math.max(0, due - st.pending_fees) : due;
    const bal = Math.max(0, due - paid);
    const status = bal === 0 ? 'Paid' : (i % 3 === 0 ? 'Overdue' : paid > 0 ? 'Partial' : 'Pending');
    return {
      id: i + 1, invoice_no: `INV-26-${5001 + i}`, student_id: st.id, student_name: st.full_name,
      admission_no: st.admission_no, school_id: st.school_id, school_name: st.school_name,
      standard: st.standard, division: st.division, roll_number: st.roll_number,
      term: 'Term 2', amount_due: due, amount_paid: paid, balance: bal, due_date: status === 'Overdue' ? '2026-10-15' : '2027-01-20', status,
    };
  });

  const payments = invoices.filter((inv) => inv.amount_paid > 0).slice(0, 40).map((inv, i) => ({
    id: i + 1, receipt_no: `RCP-26-${8001 + i}`, invoice_id: inv.id, invoice_no: inv.invoice_no,
    student_id: inv.student_id, student_name: inv.student_name, admission_no: inv.admission_no,
    standard: inv.standard, division: inv.division, term: inv.term, amount: inv.amount_paid,
    payment_date: `2026-12-${String((i % 26) + 1).padStart(2, '0')}`, method: ['UPI', 'Bank Transfer', 'Card', 'Cash'][i % 4],
    reference_no: `TXN${100000 + i}`,
  }));

  const users = [
    { id: 1, full_name: 'Dr. Eleanor Brooks', email: 'e.brooks@educore.edu', role: 'Superintendent', department: 'District Leadership', school_name: null, status: 'Active', last_active: '2026-12-30 09:42' },
    { id: 2, full_name: 'Dr. Madhuri Gokhale', email: 'm.gokhale@oakridge.edu', role: 'Principal', department: 'Administration', school_name: schools[0].name, status: 'Active', last_active: '2026-12-30 09:15' },
    { id: 3, full_name: 'Rajesh Kulkarni', email: 'rajesh.kulkarni@oakridge.edu', role: 'Teacher', department: 'Mathematics', school_name: schools[0].name, status: 'Active', last_active: '2026-12-30 10:05' },
    { id: 4, full_name: 'Meera Deshpande', email: 'm.deshpande@educore.edu', role: 'Finance Officer', department: 'Budget & Billing', school_name: null, status: 'Active', last_active: '2026-12-30 09:20' },
    { id: 5, full_name: 'Arjun Malhotra', email: 'a.malhotra@oakridge.edu', role: 'Counselor', department: 'Student Success', school_name: schools[0].name, status: 'Invited', last_active: '2026-12-28 11:00' },
  ];

  const assignments = subjects.slice(0, 4).map((sub, i) => ({
    id: i + 1, class_id: i + 1, standard: 8 + (i % 3), division: 'A', school_name: schools[0].name,
    subject_id: sub.id, subject_name: sub.name, teacher_name: teachers[i].full_name,
    title: `${sub.name} Module Assessment`, due_date: '2027-01-12', max_score: 20, status: 'Active',
    total_students: 15, submitted_count: 10 + i, avg_score: 15.6 + i * 0.4,
  }));

  db = { schools, sessions, subjects, teachers, classes, students, exams, invoices, payments, users, assignments };
  return db;
}

const bySchool = (arr, q) => (q.school_id && q.school_id !== 'all' ? arr.filter((x) => String(x.school_id) === String(q.school_id)) : arr);

function stdSummary(d, q) {
  const stus = bySchool(d.students, q);
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((std) => {
    const group = stus.filter((s) => s.standard === std);
    const avg = group.length ? Math.round((group.reduce((s, x) => s + x.avg_pct, 0) / group.length) * 10) / 10 : 73;
    const att = group.length ? Math.round((group.reduce((s, x) => s + x.attendance_pct, 0) / group.length) * 10) / 10 : 91;
    const invs = bySchool(d.invoices, q).filter((i) => i.standard === std);
    const due = invs.reduce((s, i) => s + i.amount_due, 0);
    const paid = invs.reduce((s, i) => s + i.amount_paid, 0);
    return {
      standard: std, students: group.length, divisions: bySchool(d.classes, q).filter((c) => c.standard === std).length,
      avg_pct: avg, min_pct: Math.max(32, Math.round(avg - 22)), max_pct: Math.min(98, Math.round(avg + 19)),
      pass_rate: 96.8, distinction_rate: 28.4, attendance_pct: att, att_pct: att,
      fee_due: due, fee_paid: paid, fee_collection_pct: due ? Math.round((paid * 1000) / due) / 10 : 0, gpa_4: pctToGpa4(avg),
    };
  });
}

export function demoRequest(method, path, params = {}, body = {}) {
  const d = initDemoDb();
  const clean = path.split('?')[0];

  if (clean === '/api/meta') {
    return {
      schools: d.schools, sessions: d.sessions, active_session_id: 2,
      standards: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], divisions: ['A', 'B'],
      subjects: d.subjects, latest_attendance_date: '2026-12-30',
      db_stats: { students: d.students.length, teachers: d.teachers.length, schools: d.schools.length, classes: d.classes.length, exam_results: d.students.length * 24, attendance_records: d.students.length * 30, fee_invoices: d.invoices.length },
    };
  }

  if (clean === '/api/dashboard') {
    const stus = bySchool(d.students, params);
    const invs = bySchool(d.invoices, params);
    const avg = stus.length ? Math.round((stus.reduce((s, x) => s + x.avg_pct, 0) / stus.length) * 10) / 10 : 0;
    const att = stus.length ? Math.round((stus.reduce((s, x) => s + x.attendance_pct, 0) / stus.length) * 10) / 10 : 0;
    const due = invs.reduce((s, i) => s + i.amount_due, 0);
    const paid = invs.reduce((s, i) => s + i.amount_paid, 0);
    const atRisk = stus.filter((s) => s.avg_pct < 50 || s.attendance_pct < 75).slice(0, 8).map((s) => ({ ...s, failed_papers: s.avg_pct < 45 ? 2 : 1 }));
    return {
      kpis: {
        total_students: stus.length, total_teachers: bySchool(d.teachers, params).length,
        total_classes: bySchool(d.classes, params).length, total_schools: params.school_id ? 1 : d.schools.length,
        student_teacher_ratio: Math.round((stus.length / Math.max(1, bySchool(d.teachers, params).length)) * 10) / 10,
        avg_percentage: avg, pass_rate: 97.6, distinction_rate: 28.5, student_attendance_pct: att, teacher_attendance_pct: 96.0,
        total_fee_due: due, total_fee_paid: paid, total_fee_pending: due - paid,
        fee_collection_rate: due ? Math.round((paid * 1000) / due) / 10 : 0,
        overdue_invoices: invs.filter((i) => i.status === 'Overdue').length, at_risk_count: atRisk.length,
      },
      std_performance: stdSummary(d, params),
      subject_performance: d.subjects.map((s, i) => ({ ...s, avg_pct: 79 - i * 2.1, pass_rate: 97.5 - i * 0.4 })),
      grade_distribution: [{ grade: 'A+', count: 42 }, { grade: 'A', count: 88 }, { grade: 'B+', count: 96 }, { grade: 'B', count: 64 }, { grade: 'C', count: 28 }, { grade: 'D', count: 14 }, { grade: 'F', count: 6 }],
      attendance_trend: Array.from({ length: 14 }, (_, i) => ({ date: `2026-12-${String(10 + i).padStart(2, '0')}`, present_pct: 89.5 + ((i * 7) % 5) * 0.9 })),
      exam_progression: d.exams.map((e, i) => ({ ...e, avg_pct: 71 + i * 1.4, pass_rate: 96.4 + i * 0.5 })),
      top_students: [...stus].sort((a, b) => b.avg_pct - a.avg_pct).slice(0, 6),
      at_risk_students: atRisk,
      recent_payments: d.payments.slice(0, 6),
    };
  }

  if (clean === '/api/search') {
    const q = String(params.q || '').toLowerCase();
    const hit = (v) => !q || String(v || '').toLowerCase().includes(q);
    const students = bySchool(d.students, params).filter((s) => hit(`${s.full_name} ${s.admission_no} ${s.standard}-${s.division} roll ${s.roll_number} ${s.school_name}`) && (!params.standard || s.standard === Number(params.standard)) && (!params.division || s.division === params.division) && (!params.roll_number || s.roll_number === Number(params.roll_number)));
    const teachers = bySchool(d.teachers, params).filter((t) => hit(`${t.full_name} ${t.department} ${t.subjects} ${t.qualification}`));
    const classes = bySchool(d.classes, params).filter((c) => hit(`std ${c.standard}-${c.division} ${c.standard}${c.division} ${c.school_name}`));
    const subjects = d.subjects.filter((s) => hit(`${s.name} ${s.code} ${s.department}`)).map((s, i) => ({ ...s, teacher_count: 2, assignment_count: 4, avg_percentage: 78 - i * 2 }));
    const schools = d.schools.filter((s) => hit(`${s.name} ${s.code} ${s.board}`)).map((s) => ({ ...s, student_count: d.students.filter((x) => x.school_id === s.id).length, teacher_count: d.teachers.filter((x) => x.school_id === s.id).length, avg_percentage: 74.2 }));
    const fees = d.invoices.filter((f) => hit(`${f.invoice_no} ${f.student_name} ${f.status}`)).slice(0, 20);
    return {
      query: params.q || '', counts: { students: students.length, teachers: teachers.length, schools: schools.length, classes: classes.length, subjects: subjects.length, assignments: 0, fees: fees.length, total: students.length + teachers.length + schools.length + classes.length + subjects.length + fees.length },
      students, teachers, schools, classes, subjects, assignments: [], fees,
    };
  }

  if (clean === '/api/analytics/standards') {
    const byStd = stdSummary(d, params);
    return {
      by_standard: byStd,
      by_division: bySchool(d.classes, params),
      heatmap: byStd.flatMap((st) => d.subjects.map((sub, si) => ({ standard: st.standard, subject_id: sub.id, subject_code: sub.code, subject_name: sub.name, avg_pct: Math.round((st.avg_pct + (si % 3 === 0 ? 4 : -2.5)) * 10) / 10 }))),
      yoy: [
        ...byStd.map((r) => ({ session_name: '2025-26', standard: r.standard, avg_pct: Math.round((r.avg_pct - 2.3) * 10) / 10 })),
        ...byStd.map((r) => ({ session_name: '2026-27', standard: r.standard, avg_pct: r.avg_pct })),
      ],
      scatter: bySchool(d.students, params).slice(0, 100),
      attendance_marks_correlation: 0.58,
      by_gender: [{ gender: 'Female', students: 60, avg_pct: 75.4 }, { gender: 'Male', students: 60, avg_pct: 72.1 }],
      by_house: ['Emerald', 'Sapphire', 'Crimson', 'Amber'].map((h, i) => ({ house: h, students: 30, avg_pct: 76.2 - i * 1.1 })),
      by_school: d.schools.map((s) => ({ ...s, students: d.students.filter((x) => x.school_id === s.id).length, avg_pct: s.id === 1 ? 74.8 : 72.4, pass_rate: 97.5, attendance_pct: 91.8 })),
    };
  }

  if (clean === '/api/students' && method === 'GET') {
    let rows = bySchool(d.students, params);
    if (params.standard) rows = rows.filter((s) => s.standard === Number(params.standard));
    if (params.division) rows = rows.filter((s) => s.division === params.division);
    if (params.gender) rows = rows.filter((s) => s.gender === params.gender);
    if (params.house) rows = rows.filter((s) => s.house === params.house);
    if (params.search) {
      const q = params.search.toLowerCase();
      rows = rows.filter((s) => `${s.full_name} ${s.admission_no} ${s.guardian_name}`.toLowerCase().includes(q));
    }
    const page = Number(params.page) || 1;
    const ps = Number(params.page_size) || 20;
    return { data: rows.slice((page - 1) * ps, page * ps), pagination: { page, page_size: ps, total: rows.length, total_pages: Math.max(1, Math.ceil(rows.length / ps)) } };
  }
  if (clean === '/api/students' && method === 'POST') {
    const id = d.students.length + 1;
    const sch = d.schools.find((s) => s.id === Number(body.school_id)) || d.schools[0];
    const st = { ...body, id, full_name: `${body.first_name} ${body.last_name}`, admission_no: `DEMO-2026-${2000 + id}`, school_name: sch.name, standard: Number(body.standard), division: body.division || 'A', roll_number: 5, avg_pct: 0, attendance_pct: 100, pending_fees: 0, status: 'Active' };
    d.students.unshift(st);
    return { id, admission_no: st.admission_no, roll_number: 5 };
  }
  let m = clean.match(/^\/api\/students\/(\d+)$/);
  if (m) {
    const st = d.students.find((x) => x.id === Number(m[1])) || d.students[0];
    if (method === 'DELETE') { d.students = d.students.filter((x) => x.id !== st.id); return { ok: true }; }
    const results = d.subjects.map((sub, i) => {
      const pct = Math.max(30, Math.min(98, Math.round((st.avg_pct + (i % 3 === 0 ? 4 : -2)) * 10) / 10));
      return { exam_id: 4, exam_name: 'Term-2 Assessment', subject_id: sub.id, subject_name: sub.name, marks_obtained: pct, max_marks: 100, percentage: pct, grade: calcGrade(pct), remarks: pct >= 80 ? 'Strong mastery' : 'Consistent progress' };
    });
    return {
      student: st, enrollments: [{ id: st.id, session_id: 2, session_name: '2026-27', standard: st.standard, division: st.division, roll_number: st.roll_number, class_teacher_name: d.teachers[0].full_name }],
      active_enrollment: { id: st.id, session_id: 2, session_name: '2026-27', standard: st.standard, division: st.division, roll_number: st.roll_number, class_teacher_name: d.teachers[0].full_name },
      summary: { avg_percentage: st.avg_pct, grade: calcGrade(st.avg_pct), class_rank: 1, class_size: 4, attendance_pct: st.attendance_pct, pending_fees: st.pending_fees },
      exam_summaries: d.exams.map((ex, i) => ({ exam_id: ex.id, exam_name: ex.name, term: ex.term, exam_date: ex.exam_date, total_obtained: Math.round(st.avg_pct * (ex.max_marks / 100) * 6), total_max: ex.max_marks * 6, percentage: Math.round((st.avg_pct - 2 + i * 0.9) * 10) / 10, grade: calcGrade(st.avg_pct) })),
      results, attendance_summary: { total: 30, present: 27, absent: 2, late: 1, excused: 0, pct: st.attendance_pct },
      attendance_records: Array.from({ length: 10 }, (_, i) => ({ date: `2026-12-${String(20 + i).padStart(2, '0')}`, status: i === 4 ? 'Absent' : 'Present', remarks: '' })),
      assignments: d.assignments.slice(0, 2).map((a) => ({ ...a, score: 17, status: 'Graded', feedback: 'Well done' })),
      invoices: d.invoices.filter((i) => i.student_id === st.id), payments: d.payments.filter((p) => p.student_id === st.id),
      history: [{ session_name: '2026-27', standard: st.standard, division: st.division, roll_number: st.roll_number, promotion_status: 'Enrolled', avg_pct: st.avg_pct }],
    };
  }

  if (clean === '/api/schools') return d.schools.map((s) => ({ ...s, student_count: d.students.filter((x) => x.school_id === s.id).length, teacher_count: d.teachers.filter((x) => x.school_id === s.id).length, class_count: d.classes.filter((x) => x.school_id === s.id).length, avg_pct: s.id === 1 ? 74.8 : 72.4, fee_paid: 1200000, fee_due: 1650000 }));
  if (clean === '/api/classes') return bySchool(d.classes, params);
  m = clean.match(/^\/api\/classes\/(\d+)$/);
  if (m) {
    const cls = d.classes.find((c) => c.id === Number(m[1])) || d.classes[0];
    return { class_info: cls, subjects: d.subjects.map((s, i) => ({ ...s, subject_name: s.name, teacher_name: d.teachers[i % d.teachers.length].full_name, periods_per_week: 5, avg_pct: cls.avg_pct })), students: d.students.filter((s) => s.class_id === cls.id) };
  }
  if (clean === '/api/teachers' && method === 'GET') return bySchool(d.teachers, params);
  m = clean.match(/^\/api\/teachers\/(\d+)$/);
  if (m) {
    const t = d.teachers.find((x) => x.id === Number(m[1])) || d.teachers[0];
    return { teacher: t, subjects: d.subjects.slice(0, 2).map((s, i) => ({ ...s, is_primary: i === 0 ? 1 : 0 })), assigned_classes: d.classes.slice(0, 4).map((c) => ({ ...c, class_id: c.id, subject_name: t.subjects, periods_per_week: 5, is_class_teacher: 1, class_subject_avg: c.avg_pct })), attendance_pct: t.attendance_pct, attendance: [], assignments: d.assignments.slice(0, 2) };
  }
  if (clean === '/api/academics/exams') return d.exams;
  if (clean === '/api/academics/results') {
    const stus = d.students.filter((s) => (!params.standard || s.standard === Number(params.standard)) && (!params.division || s.division === params.division)).slice(0, 12);
    return stus.map((s, i) => ({ exam_id: Number(params.exam_id) || 4, enrollment_id: s.id, student_id: s.id, subject_id: 1, roll_number: s.roll_number, student_name: s.full_name, admission_no: s.admission_no, subject_name: d.subjects[i % d.subjects.length].name, marks_obtained: Math.round(s.avg_pct), max_marks: 100, pass_marks: 35, percentage: s.avg_pct, grade: calcGrade(s.avg_pct), remarks: 'Demo mode' }));
  }
  m = clean.match(/^\/api\/academics\/report-card\/(\d+)$/);
  if (m) {
    const st = d.students.find((x) => x.id === Number(m[1])) || d.students[0];
    const rows = d.subjects.map((sub, i) => {
      const pct = Math.max(35, Math.min(98, Math.round((st.avg_pct + (i % 2 ? 3 : -2)) * 10) / 10));
      const scores = {}; d.exams.forEach((ex) => { scores[ex.id] = { obtained: Math.round((pct / 100) * ex.max_marks), max: ex.max_marks, grade: calcGrade(pct) }; });
      return { subject: sub, scores, total_obtained: Math.round(pct * 3), total_max: 300, percentage: pct, grade: calcGrade(pct), class_avg: 73.2 };
    });
    return { student: st, enrollment: { session_name: '2026-27', standard: st.standard, division: st.division, roll_number: st.roll_number, class_teacher_name: d.teachers[0].full_name }, exams: d.exams, rows, totals: { obtained: Math.round(st.avg_pct * 18), max: 1800, percentage: st.avg_pct, grade: calcGrade(st.avg_pct), result_status: 'PASS', class_rank: 1, class_size: 4 }, attendance: { present: 27, late: 1, total: 30, pct: st.attendance_pct } };
  }
  if (clean === '/api/academics/assignments') return d.assignments;
  if (clean === '/api/attendance/summary') return { teacher_summary: { pct: 96.0, leaves: 4, absences: 2 }, daily_trend: Array.from({ length: 14 }, (_, i) => ({ date: `2026-12-${String(10 + i).padStart(2, '0')}`, pct: 90 + (i % 4) })), by_standard: stdSummary(d, params).map((r) => ({ standard: r.standard, pct: r.attendance_pct })), low_attendance: d.students.filter((s) => s.attendance_pct < 80).map((s) => ({ ...s, total_days: 30, absent_days: 7, pct: s.attendance_pct })) };
  if (clean === '/api/attendance/students') {
    const cls = d.classes.find((c) => c.id === Number(params.class_id)) || d.classes[0];
    return { date: params.date || '2026-12-30', class_info: cls, rows: d.students.filter((s) => s.class_id === cls.id).map((s) => ({ enrollment_id: s.id, student_id: s.id, roll_number: s.roll_number, full_name: s.full_name, admission_no: s.admission_no, status: 'Present', remarks: '' })) };
  }
  if (clean === '/api/attendance/teachers') return { date: params.date || '2026-12-30', rows: d.teachers.map((t) => ({ ...t, teacher_id: t.id, status: 'Present', remarks: '' })) };
  if (clean === '/api/fees/summary') {
    const invs = bySchool(d.invoices, params);
    const due = invs.reduce((s, i) => s + i.amount_due, 0);
    const paid = invs.reduce((s, i) => s + i.amount_paid, 0);
    return {
      totals: { total_due: due, total_paid: paid, total_pending: due - paid, total_invoices: invs.length, partial_count: invs.filter((i) => i.status === 'Partial').length, pending_count: invs.filter((i) => i.status === 'Pending').length, overdue_count: invs.filter((i) => i.status === 'Overdue').length, collection_rate: due ? Math.round((paid * 1000) / due) / 10 : 0 },
      by_standard: stdSummary(d, params).map((r) => ({ standard: r.standard, amount_due: r.fee_due, amount_paid: r.fee_paid, balance: r.fee_due - r.fee_paid })),
      by_method: [{ method: 'UPI', total: Math.round(paid * 0.45) }, { method: 'Bank Transfer', total: Math.round(paid * 0.3) }, { method: 'Card', total: Math.round(paid * 0.15) }, { method: 'Cash', total: Math.round(paid * 0.1) }],
      by_month: [{ month: '2026-07', total: Math.round(paid * 0.35) }, { month: '2026-10', total: Math.round(paid * 0.3) }, { month: '2026-11', total: Math.round(paid * 0.2) }, { month: '2026-12', total: Math.round(paid * 0.15) }],
    };
  }
  if (clean === '/api/fees/invoices') return bySchool(d.invoices, params).filter((i) => (!params.status || i.status === params.status) && (!params.standard || i.standard === Number(params.standard)));
  if (clean === '/api/fees/payments') return d.payments;
  if (clean === '/api/fees/structures') return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((std) => ({ school_name: d.schools[0].name, session_name: '2026-27', standard: std, tuition_fee: 28000 + std * 3600, lab_fee: std >= 6 ? 4500 : 1500, library_fee: 2200, sports_fee: 3000, transport_fee: 10800, misc_fee: 3000, total_annual: 48500 + std * 3600 }));
  if (clean === '/api/notifications') return { count: 3, items: [{ id: '1', severity: 'danger', title: `${d.invoices.filter((i) => i.status === 'Overdue').length} Overdue Fee Invoices`, detail: 'Review billing queue in Finance & Budget.', route: 'fees', time: 'Today' }, { id: '2', severity: 'warning', title: `${d.students.filter((s) => s.attendance_pct < 75).length} Students Below 75% Attendance`, detail: 'Follow up recommended.', route: 'attendance', time: '2h ago' }, { id: '3', severity: 'info', title: `${d.assignments.length} Active Assignments`, detail: 'Review submissions in Assessments.', route: 'assessments', time: 'This week' }] };
  if (clean === '/api/reports/insights') {
    const byStd = stdSummary(d, params);
    const avg = Math.round((byStd.reduce((s, r) => s + r.avg_pct, 0) / byStd.length) * 10) / 10;
    return { overall_avg_pct: avg, overall_gpa_4: pctToGpa4(avg), by_standard: byStd, insights: [{ category: 'Academic Performance', tone: 'success', title: `District Mean Score is ${avg}% (${pctToGpa4(avg).toFixed(1)} GPA)`, summary: 'Consistent performance across Standards 1 to 10.' }, { category: 'Curriculum Gap', tone: 'warning', title: 'Mathematics Needs Targeted Practice', summary: 'Math slightly trails Languages and Computer Science.' }] };
  }
  if (clean === '/api/users' && method === 'GET') return d.users;
  if (clean === '/api/users' && method === 'POST') { const u = { ...body, id: d.users.length + 1, status: 'Invited', last_active: 'Just now' }; d.users.push(u); return { id: u.id }; }
  if (clean === '/api/settings/reindex') return { ok: true, indexed_records: d.students.length + d.teachers.length + d.classes.length + d.invoices.length };

  return { ok: true };
}
