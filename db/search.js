// FTS5 Search Index Maintenance + Multi-Entity Global Search Engine

export function rebuildSearchIndex(db) {
  db.exec('DELETE FROM search_index');

  const ins = db.prepare(`
    INSERT INTO search_index (entity_type, entity_id, title, subtitle, keywords, session_id, school_id, standard, division)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Schools
  const schools = db.prepare('SELECT * FROM schools').all();
  for (const s of schools) {
    ins.run(
      'school',
      String(s.id),
      s.name,
      `${s.board} · ${s.city || ''}, ${s.state || ''}`.trim(),
      `${s.code} ${s.board} ${s.principal_name || ''} ${s.city || ''} ${s.email || ''} school campus`,
      '',
      String(s.id),
      '',
      ''
    );
  }

  // Subjects
  const subjects = db.prepare('SELECT * FROM subjects').all();
  for (const sub of subjects) {
    ins.run(
      'subject',
      String(sub.id),
      sub.name,
      `${sub.code} · ${sub.department} · Std ${sub.min_standard}–${sub.max_standard}`,
      `${sub.code} ${sub.department} subject standard ${sub.min_standard} ${sub.max_standard}`,
      '',
      '',
      '',
      ''
    );
  }

  // Classes / Divisions
  const classes = db.prepare(`
    SELECT c.*, s.name AS school_name, s.code AS school_code, ac.name AS session_name,
           t.first_name || ' ' || t.last_name AS teacher_name
    FROM classes c
    JOIN schools s ON s.id = c.school_id
    JOIN academic_sessions ac ON ac.id = c.session_id
    LEFT JOIN teachers t ON t.id = c.class_teacher_id
  `).all();
  for (const c of classes) {
    ins.run(
      'class',
      String(c.id),
      `Standard ${c.standard} - Division ${c.division}`,
      `${c.school_name} · ${c.session_name} · Room ${c.room_number || '—'}`,
      `std ${c.standard} standard ${c.standard} class ${c.standard}${c.division} ${c.standard}-${c.division} grade ${c.standard} div ${c.division} division ${c.division} ${c.teacher_name || ''} ${c.room_number || ''} ${c.school_code} ${c.session_name}`,
      String(c.session_id),
      String(c.school_id),
      String(c.standard),
      c.division
    );
  }

  // Teachers
  const teachers = db.prepare(`
    SELECT t.*, s.name AS school_name,
           GROUP_CONCAT(sub.name, ' ') AS subject_names
    FROM teachers t
    JOIN schools s ON s.id = t.school_id
    LEFT JOIN teacher_subjects ts ON ts.teacher_id = t.id
    LEFT JOIN subjects sub ON sub.id = ts.subject_id
    GROUP BY t.id
  `).all();
  for (const t of teachers) {
    ins.run(
      'teacher',
      String(t.id),
      `${t.first_name} ${t.last_name}`,
      `${t.designation} · ${t.department} · ${t.qualification}`,
      `${t.employee_id} ${t.first_name} ${t.last_name} ${t.qualification} ${t.specialization || ''} ${t.department} ${t.email || ''} ${t.phone || ''} ${t.school_name} ${t.subject_names || ''} teacher faculty`,
      '',
      String(t.school_id),
      '',
      ''
    );
  }

  // Students (indexed with latest active enrollment metadata)
  const students = db.prepare(`
    SELECT st.*, s.name AS school_name,
           e.session_id, e.standard, e.division, e.roll_number, ac.name AS session_name
    FROM students st
    JOIN schools s ON s.id = st.school_id
    LEFT JOIN enrollments e ON e.id = (
      SELECT e2.id FROM enrollments e2
      JOIN academic_sessions a2 ON a2.id = e2.session_id
      WHERE e2.student_id = st.id
      ORDER BY a2.is_active DESC, a2.start_date DESC LIMIT 1
    )
    LEFT JOIN academic_sessions ac ON ac.id = e.session_id
  `).all();
  for (const st of students) {
    const stdLabel = st.standard ? `Std ${st.standard}-${st.division} · Roll #${st.roll_number}` : 'Unenrolled';
    ins.run(
      'student',
      String(st.id),
      `${st.first_name} ${st.last_name}`,
      `${st.admission_no} · ${stdLabel} · ${st.school_name}`,
      `${st.admission_no} ${st.first_name} ${st.last_name} ${st.guardian_name} ${st.guardian_phone} ${st.guardian_email || ''} ${st.house || ''} ${st.blood_group || ''} ${st.city || ''} roll ${st.roll_number || ''} std ${st.standard || ''} ${st.standard || ''}${st.division || ''} ${st.standard || ''}-${st.division || ''} ${st.school_name} ${st.session_name || ''} student`,
      st.session_id ? String(st.session_id) : '',
      String(st.school_id),
      st.standard ? String(st.standard) : '',
      st.division || ''
    );
  }

  // Assignments
  const assignments = db.prepare(`
    SELECT a.*, c.standard, c.division, c.school_id, sub.name AS subject_name,
           t.first_name || ' ' || t.last_name AS teacher_name
    FROM assignments a
    JOIN classes c ON c.id = a.class_id
    JOIN subjects sub ON sub.id = a.subject_id
    LEFT JOIN teachers t ON t.id = a.teacher_id
  `).all();
  for (const a of assignments) {
    ins.run(
      'assignment',
      String(a.id),
      a.title,
      `${a.subject_name} · Std ${a.standard}-${a.division} · Due ${a.due_date}`,
      `${a.title} ${a.description || ''} ${a.subject_name} ${a.teacher_name || ''} std ${a.standard} ${a.standard}-${a.division} assignment homework`,
      String(a.session_id),
      String(a.school_id),
      String(a.standard),
      a.division
    );
  }

  // Fee Invoices
  const invoices = db.prepare(`
    SELECT fi.*, st.first_name || ' ' || st.last_name AS student_name, st.admission_no,
           e.standard, e.division, e.roll_number
    FROM fee_invoices fi
    JOIN students st ON st.id = fi.student_id
    JOIN enrollments e ON e.id = fi.enrollment_id
  `).all();
  for (const inv of invoices) {
    ins.run(
      'fee',
      String(inv.id),
      `${inv.invoice_no} — ${inv.student_name}`,
      `${inv.term} · Std ${inv.standard}-${inv.division} · ${inv.status}`,
      `${inv.invoice_no} ${inv.student_name} ${inv.admission_no} ${inv.term} ${inv.status} fee invoice payment roll ${inv.roll_number}`,
      String(inv.session_id),
      String(inv.school_id),
      String(inv.standard),
      inv.division
    );
  }
}

export function syncStudentSearch(db, studentId) {
  db.prepare("DELETE FROM search_index WHERE entity_type = 'student' AND entity_id = ?").run(String(studentId));
  const st = db.prepare(`
    SELECT st.*, s.name AS school_name,
           e.session_id, e.standard, e.division, e.roll_number, ac.name AS session_name
    FROM students st
    JOIN schools s ON s.id = st.school_id
    LEFT JOIN enrollments e ON e.id = (
      SELECT e2.id FROM enrollments e2
      JOIN academic_sessions a2 ON a2.id = e2.session_id
      WHERE e2.student_id = st.id
      ORDER BY a2.is_active DESC, a2.start_date DESC LIMIT 1
    )
    LEFT JOIN academic_sessions ac ON ac.id = e.session_id
    WHERE st.id = ?
  `).get(studentId);
  if (!st) return;
  const stdLabel = st.standard ? `Std ${st.standard}-${st.division} · Roll #${st.roll_number}` : 'Unenrolled';
  db.prepare(`
    INSERT INTO search_index (entity_type, entity_id, title, subtitle, keywords, session_id, school_id, standard, division)
    VALUES ('student', ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(st.id),
    `${st.first_name} ${st.last_name}`,
    `${st.admission_no} · ${stdLabel} · ${st.school_name}`,
    `${st.admission_no} ${st.first_name} ${st.last_name} ${st.guardian_name} ${st.guardian_phone} ${st.guardian_email || ''} ${st.house || ''} ${st.blood_group || ''} ${st.city || ''} roll ${st.roll_number || ''} std ${st.standard || ''} ${st.standard || ''}${st.division || ''} ${st.standard || ''}-${st.division || ''} ${st.school_name} ${st.session_name || ''} student`,
    st.session_id ? String(st.session_id) : '',
    String(st.school_id),
    st.standard ? String(st.standard) : '',
    st.division || ''
  );
}

export function syncTeacherSearch(db, teacherId) {
  db.prepare("DELETE FROM search_index WHERE entity_type = 'teacher' AND entity_id = ?").run(String(teacherId));
  const t = db.prepare(`
    SELECT t.*, s.name AS school_name,
           GROUP_CONCAT(sub.name, ' ') AS subject_names
    FROM teachers t
    JOIN schools s ON s.id = t.school_id
    LEFT JOIN teacher_subjects ts ON ts.teacher_id = t.id
    LEFT JOIN subjects sub ON sub.id = ts.subject_id
    WHERE t.id = ?
    GROUP BY t.id
  `).get(teacherId);
  if (!t) return;
  db.prepare(`
    INSERT INTO search_index (entity_type, entity_id, title, subtitle, keywords, session_id, school_id, standard, division)
    VALUES ('teacher', ?, ?, ?, ?, '', ?, '', '')
  `).run(
    String(t.id),
    `${t.first_name} ${t.last_name}`,
    `${t.designation} · ${t.department} · ${t.qualification}`,
    `${t.employee_id} ${t.first_name} ${t.last_name} ${t.qualification} ${t.specialization || ''} ${t.department} ${t.email || ''} ${t.phone || ''} ${t.school_name} ${t.subject_names || ''} teacher faculty`,
    String(t.school_id)
  );
}

function buildFtsQuery(raw) {
  const cleaned = String(raw || '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .trim();
  if (!cleaned) return null;
  const tokens = cleaned
    .split(/\s+/)
    .map((tok) => tok.replace(/^-+|-+$/g, ''))
    .filter((tok) => tok.length > 0);
  if (!tokens.length) return null;
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}

export function globalSearch(db, params = {}) {
  const {
    q = '',
    entity = 'all',
    session_id = '',
    school_id = '',
    standard = '',
    division = '',
    roll_number = '',
    subject_id = '',
    student_name = '',
    teacher_name = '',
    status = '',
    limit = 40,
  } = params;

  const trimmedQ = String(q || '').trim();
  const safeLimit = Math.min(Math.max(Number(limit) || 40, 5), 100);
  const ftsQ = buildFtsQuery(trimmedQ);

  const hasSpecificFilters = Boolean(
    trimmedQ || standard || division || roll_number || subject_id || student_name || teacher_name || status
  );

  // Resolve active session if none explicitly passed
  const activeSession = db.prepare('SELECT id FROM academic_sessions WHERE is_active = 1 LIMIT 1').get();
  const effSessionId = session_id === 'all' ? '' : (session_id || (activeSession ? String(activeSession.id) : ''));

  const want = (type) => entity === 'all' || entity === type || entity === `${type}s`;

  const results = {
    query: trimmedQ,
    filters: { entity, session_id: effSessionId || 'all', school_id, standard, division, roll_number, subject_id, student_name, teacher_name, status },
    counts: { students: 0, teachers: 0, schools: 0, classes: 0, subjects: 0, assignments: 0, fees: 0, total: 0 },
    students: [],
    teachers: [],
    schools: [],
    classes: [],
    subjects: [],
    assignments: [],
    fees: [],
  };

  // --- STUDENTS ---
  if (want('student')) {
    const conds = ['1=1'];
    const args = [];
    if (effSessionId) { conds.push('e.session_id = ?'); args.push(Number(effSessionId)); }
    if (school_id) { conds.push('st.school_id = ?'); args.push(Number(school_id)); }
    if (standard) { conds.push('e.standard = ?'); args.push(Number(standard)); }
    if (division) { conds.push('UPPER(e.division) = UPPER(?)'); args.push(division); }
    if (roll_number) { conds.push('e.roll_number = ?'); args.push(Number(roll_number)); }
    if (student_name) {
      conds.push("(st.first_name || ' ' || st.last_name LIKE ? OR st.admission_no LIKE ?)");
      args.push(`%${student_name}%`, `%${student_name}%`);
    }
    if (status) { conds.push('st.status = ?'); args.push(status); }
    if (subject_id) {
      conds.push('EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_id = e.class_id AND cs.subject_id = ?)');
      args.push(Number(subject_id));
    }
    if (teacher_name) {
      conds.push(`EXISTS (
        SELECT 1 FROM class_subjects cs
        JOIN teachers t ON t.id = cs.teacher_id
        WHERE cs.class_id = e.class_id AND (t.first_name || ' ' || t.last_name LIKE ?)
      )`);
      args.push(`%${teacher_name}%`);
    }
    if (trimmedQ) {
      const like = `%${trimmedQ}%`;
      const normStdDiv = trimmedQ.replace(/\s+/g, '').replace(/^std/i, '').replace(/^standard/i, '');
      conds.push(`(
        st.first_name || ' ' || st.last_name LIKE ?
        OR st.admission_no LIKE ?
        OR st.guardian_name LIKE ?
        OR st.guardian_phone LIKE ?
        OR st.house LIKE ?
        OR st.city LIKE ?
        OR s.name LIKE ?
        OR CAST(e.roll_number AS TEXT) = ?
        OR (e.standard || '-' || e.division) LIKE ?
        OR (e.standard || e.division) LIKE ?
        OR ('std ' || e.standard) LIKE ?
        OR ('standard ' || e.standard) LIKE ?
        OR EXISTS (
          SELECT 1 FROM exam_results er
          JOIN subjects sub ON sub.id = er.subject_id
          WHERE er.enrollment_id = e.id AND sub.name LIKE ?
        )
      )`);
      args.push(like, like, like, like, like, like, like, trimmedQ, `%${normStdDiv}%`, `%${normStdDiv}%`, like, like, like);
    }

    const where = conds.join(' AND ');
    const countRow = db.prepare(`
      SELECT COUNT(DISTINCT st.id) AS cnt
      FROM students st
      JOIN schools s ON s.id = st.school_id
      LEFT JOIN enrollments e ON e.student_id = st.id ${effSessionId ? 'AND e.session_id = ?' : ''}
      WHERE ${where}
    `).get(...(effSessionId ? [Number(effSessionId), ...args] : args));
    results.counts.students = countRow?.cnt || 0;

    results.students = db.prepare(`
      SELECT st.id, st.admission_no, st.first_name, st.last_name,
             st.first_name || ' ' || st.last_name AS full_name,
             st.gender, st.dob, st.blood_group, st.house, st.guardian_name, st.guardian_phone,
             st.city, st.status, st.school_id, s.name AS school_name,
             e.id AS enrollment_id, e.session_id, ac.name AS session_name,
             e.class_id, e.standard, e.division, e.roll_number,
             ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er WHERE er.enrollment_id = e.id), 1) AS avg_percentage,
             ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM attendance_students att WHERE att.enrollment_id = e.id), 1) AS attendance_pct,
             (SELECT COALESCE(SUM(fi.amount_due - fi.amount_paid), 0) FROM fee_invoices fi WHERE fi.enrollment_id = e.id) AS pending_fees
      FROM students st
      JOIN schools s ON s.id = st.school_id
      LEFT JOIN enrollments e ON e.id = (
        SELECT e2.id FROM enrollments e2
        JOIN academic_sessions a2 ON a2.id = e2.session_id
        WHERE e2.student_id = st.id ${effSessionId ? 'AND e2.session_id = ?' : ''}
        ORDER BY a2.is_active DESC, a2.start_date DESC LIMIT 1
      )
      LEFT JOIN academic_sessions ac ON ac.id = e.session_id
      WHERE ${where}
      ORDER BY e.standard ASC, e.division ASC, e.roll_number ASC, st.first_name ASC
      LIMIT ?
    `).all(...(effSessionId ? [Number(effSessionId), ...args, safeLimit] : [...args, safeLimit]));
  }

  // --- TEACHERS ---
  if (want('teacher') && !roll_number && !student_name) {
    const conds = ['1=1'];
    const args = [];
    if (school_id) { conds.push('t.school_id = ?'); args.push(Number(school_id)); }
    if (status) { conds.push('t.status = ?'); args.push(status); }
    if (teacher_name) {
      conds.push("(t.first_name || ' ' || t.last_name LIKE ? OR t.employee_id LIKE ?)");
      args.push(`%${teacher_name}%`, `%${teacher_name}%`);
    }
    if (subject_id) {
      conds.push('EXISTS (SELECT 1 FROM teacher_subjects ts WHERE ts.teacher_id = t.id AND ts.subject_id = ?)');
      args.push(Number(subject_id));
    }
    if (standard) {
      conds.push(`EXISTS (
        SELECT 1 FROM class_subjects cs
        JOIN classes c ON c.id = cs.class_id
        WHERE cs.teacher_id = t.id AND c.standard = ? ${effSessionId ? 'AND c.session_id = ?' : ''}
      )`);
      args.push(Number(standard));
      if (effSessionId) args.push(Number(effSessionId));
    }
    if (division) {
      conds.push(`EXISTS (
        SELECT 1 FROM class_subjects cs
        JOIN classes c ON c.id = cs.class_id
        WHERE cs.teacher_id = t.id AND UPPER(c.division) = UPPER(?) ${effSessionId ? 'AND c.session_id = ?' : ''}
      )`);
      args.push(division);
      if (effSessionId) args.push(Number(effSessionId));
    }
    if (trimmedQ) {
      const like = `%${trimmedQ}%`;
      conds.push(`(
        t.first_name || ' ' || t.last_name LIKE ?
        OR t.employee_id LIKE ?
        OR t.qualification LIKE ?
        OR t.specialization LIKE ?
        OR t.department LIKE ?
        OR t.designation LIKE ?
        OR t.email LIKE ?
        OR s.name LIKE ?
        OR EXISTS (
          SELECT 1 FROM teacher_subjects ts
          JOIN subjects sub ON sub.id = ts.subject_id
          WHERE ts.teacher_id = t.id AND sub.name LIKE ?
        )
      )`);
      args.push(like, like, like, like, like, like, like, like, like);
    }

    const where = conds.join(' AND ');
    results.counts.teachers = db.prepare(`SELECT COUNT(*) AS cnt FROM teachers t JOIN schools s ON s.id = t.school_id WHERE ${where}`).get(...args)?.cnt || 0;
    results.teachers = db.prepare(`
      SELECT t.id, t.employee_id, t.first_name || ' ' || t.last_name AS full_name,
             t.qualification, t.specialization, t.department, t.designation, t.experience_years,
             t.email, t.phone, t.status, t.school_id, s.name AS school_name,
             (SELECT GROUP_CONCAT(sub.name, ', ') FROM teacher_subjects ts JOIN subjects sub ON sub.id = ts.subject_id WHERE ts.teacher_id = t.id) AS subjects,
             (SELECT COUNT(DISTINCT cs.class_id) FROM class_subjects cs JOIN classes c ON c.id = cs.class_id WHERE cs.teacher_id = t.id ${effSessionId ? 'AND c.session_id = ' + Number(effSessionId) : ''}) AS assigned_classes_count,
             ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Half Day') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM attendance_teachers att WHERE att.teacher_id = t.id), 1) AS attendance_pct
      FROM teachers t
      JOIN schools s ON s.id = t.school_id
      WHERE ${where}
      ORDER BY t.first_name ASC
      LIMIT ?
    `).all(...args, safeLimit);
  }

  // --- SCHOOLS ---
  if (want('school') && !roll_number && !student_name && !teacher_name && !standard && !division && !subject_id) {
    const conds = ['1=1'];
    const args = [];
    if (school_id) { conds.push('s.id = ?'); args.push(Number(school_id)); }
    if (trimmedQ) {
      const like = `%${trimmedQ}%`;
      conds.push('(s.name LIKE ? OR s.code LIKE ? OR s.board LIKE ? OR s.city LIKE ? OR s.principal_name LIKE ?)');
      args.push(like, like, like, like, like);
    }
    const where = conds.join(' AND ');
    results.counts.schools = db.prepare(`SELECT COUNT(*) AS cnt FROM schools s WHERE ${where}`).get(...args)?.cnt || 0;
    results.schools = db.prepare(`
      SELECT s.*,
             (SELECT COUNT(*) FROM enrollments e WHERE e.school_id = s.id ${effSessionId ? 'AND e.session_id = ' + Number(effSessionId) : ''}) AS student_count,
             (SELECT COUNT(*) FROM teachers t WHERE t.school_id = s.id AND t.status = 'Active') AS teacher_count,
             (SELECT COUNT(*) FROM classes c WHERE c.school_id = s.id ${effSessionId ? 'AND c.session_id = ' + Number(effSessionId) : ''}) AS class_count,
             ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id WHERE e.school_id = s.id ${effSessionId ? 'AND e.session_id = ' + Number(effSessionId) : ''}), 1) AS avg_percentage
      FROM schools s
      WHERE ${where}
      ORDER BY s.name ASC
      LIMIT 20
    `).all(...args);
  }

  // --- CLASSES / STANDARDS ---
  if (want('class') && !roll_number && !student_name) {
    const conds = ['1=1'];
    const args = [];
    if (effSessionId) { conds.push('c.session_id = ?'); args.push(Number(effSessionId)); }
    if (school_id) { conds.push('c.school_id = ?'); args.push(Number(school_id)); }
    if (standard) { conds.push('c.standard = ?'); args.push(Number(standard)); }
    if (division) { conds.push('UPPER(c.division) = UPPER(?)'); args.push(division); }
    if (teacher_name) {
      conds.push(`(
        (t.first_name || ' ' || t.last_name LIKE ?)
        OR EXISTS (SELECT 1 FROM class_subjects cs JOIN teachers t2 ON t2.id = cs.teacher_id WHERE cs.class_id = c.id AND t2.first_name || ' ' || t2.last_name LIKE ?)
      )`);
      args.push(`%${teacher_name}%`, `%${teacher_name}%`);
    }
    if (subject_id) {
      conds.push('EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_id = c.id AND cs.subject_id = ?)');
      args.push(Number(subject_id));
    }
    if (trimmedQ) {
      const like = `%${trimmedQ}%`;
      const normStdDiv = trimmedQ.replace(/\s+/g, '').replace(/^std/i, '').replace(/^standard/i, '');
      conds.push(`(
        CAST(c.standard AS TEXT) = ?
        OR (c.standard || '-' || c.division) LIKE ?
        OR (c.standard || c.division) LIKE ?
        OR ('std ' || c.standard || '-' || c.division) LIKE ?
        OR ('standard ' || c.standard) LIKE ?
        OR ('class ' || c.standard) LIKE ?
        OR c.room_number LIKE ?
        OR (t.first_name || ' ' || t.last_name LIKE ?)
        OR s.name LIKE ?
      )`);
      args.push(trimmedQ, `%${normStdDiv}%`, `%${normStdDiv}%`, like, like, like, like, like, like);
    }
    const where = conds.join(' AND ');
    results.counts.classes = db.prepare(`
      SELECT COUNT(*) AS cnt FROM classes c
      JOIN schools s ON s.id = c.school_id
      LEFT JOIN teachers t ON t.id = c.class_teacher_id
      WHERE ${where}
    `).get(...args)?.cnt || 0;
    results.classes = db.prepare(`
      SELECT c.id, c.standard, c.division, c.room_number, c.capacity,
             c.school_id, s.name AS school_name, c.session_id, ac.name AS session_name,
             t.id AS class_teacher_id, t.first_name || ' ' || t.last_name AS class_teacher_name,
             (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id) AS student_count,
             ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks) FROM exam_results er JOIN enrollments e ON e.id = er.enrollment_id WHERE e.class_id = c.id), 1) AS avg_percentage,
             ROUND((SELECT SUM(CASE WHEN att.status IN ('Present','Late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0) FROM attendance_students att WHERE att.class_id = c.id), 1) AS attendance_pct
      FROM classes c
      JOIN schools s ON s.id = c.school_id
      JOIN academic_sessions ac ON ac.id = c.session_id
      LEFT JOIN teachers t ON t.id = c.class_teacher_id
      WHERE ${where}
      ORDER BY s.name ASC, c.standard ASC, c.division ASC
      LIMIT ?
    `).all(...args, safeLimit);
  }

  // --- SUBJECTS ---
  if (want('subject') && !roll_number && !student_name && !division) {
    const conds = ['1=1'];
    const args = [];
    if (subject_id) { conds.push('sub.id = ?'); args.push(Number(subject_id)); }
    if (standard) { conds.push('? BETWEEN sub.min_standard AND sub.max_standard'); args.push(Number(standard)); }
    if (teacher_name) {
      conds.push(`EXISTS (SELECT 1 FROM teacher_subjects ts JOIN teachers t ON t.id = ts.teacher_id WHERE ts.subject_id = sub.id AND t.first_name || ' ' || t.last_name LIKE ?)`);
      args.push(`%${teacher_name}%`);
    }
    if (trimmedQ) {
      const like = `%${trimmedQ}%`;
      conds.push('(sub.name LIKE ? OR sub.code LIKE ? OR sub.department LIKE ?)');
      args.push(like, like, like);
    }
    const where = conds.join(' AND ');
    results.counts.subjects = db.prepare(`SELECT COUNT(*) AS cnt FROM subjects sub WHERE ${where}`).get(...args)?.cnt || 0;
    results.subjects = db.prepare(`
      SELECT sub.*,
             (SELECT COUNT(DISTINCT ts.teacher_id) FROM teacher_subjects ts WHERE ts.subject_id = sub.id) AS teacher_count,
             ROUND((SELECT AVG(er.marks_obtained * 100.0 / er.max_marks)
                    FROM exam_results er
                    JOIN enrollments e ON e.id = er.enrollment_id
                    WHERE er.subject_id = sub.id
                    ${effSessionId ? 'AND e.session_id = ' + Number(effSessionId) : ''}
                    ${school_id ? 'AND e.school_id = ' + Number(school_id) : ''}), 1) AS avg_percentage,
             (SELECT COUNT(*) FROM assignments a WHERE a.subject_id = sub.id ${effSessionId ? 'AND a.session_id = ' + Number(effSessionId) : ''}) AS assignment_count
      FROM subjects sub
      WHERE ${where}
      ORDER BY sub.department ASC, sub.name ASC
      LIMIT 30
    `).all(...args);
  }

  // --- ASSIGNMENTS ---
  if (want('assignment') && !roll_number && !student_name) {
    const conds = ['1=1'];
    const args = [];
    if (effSessionId) { conds.push('a.session_id = ?'); args.push(Number(effSessionId)); }
    if (school_id) { conds.push('c.school_id = ?'); args.push(Number(school_id)); }
    if (standard) { conds.push('c.standard = ?'); args.push(Number(standard)); }
    if (division) { conds.push('UPPER(c.division) = UPPER(?)'); args.push(division); }
    if (subject_id) { conds.push('a.subject_id = ?'); args.push(Number(subject_id)); }
    if (teacher_name) {
      conds.push("t.first_name || ' ' || t.last_name LIKE ?");
      args.push(`%${teacher_name}%`);
    }
    if (trimmedQ) {
      const like = `%${trimmedQ}%`;
      conds.push("(a.title LIKE ? OR a.description LIKE ? OR sub.name LIKE ? OR (t.first_name || ' ' || t.last_name LIKE ?))");
      args.push(like, like, like, like);
    }
    const where = conds.join(' AND ');
    results.counts.assignments = db.prepare(`
      SELECT COUNT(*) AS cnt FROM assignments a
      JOIN classes c ON c.id = a.class_id
      JOIN subjects sub ON sub.id = a.subject_id
      LEFT JOIN teachers t ON t.id = a.teacher_id
      WHERE ${where}
    `).get(...args)?.cnt || 0;
    results.assignments = db.prepare(`
      SELECT a.*, c.standard, c.division, s.name AS school_name, sub.name AS subject_name,
             t.first_name || ' ' || t.last_name AS teacher_name,
             (SELECT COUNT(*) FROM assignment_submissions asub WHERE asub.assignment_id = a.id AND asub.status IN ('Submitted','Graded')) AS submitted_count,
             (SELECT COUNT(*) FROM assignment_submissions asub WHERE asub.assignment_id = a.id) AS total_count
      FROM assignments a
      JOIN classes c ON c.id = a.class_id
      JOIN schools s ON s.id = c.school_id
      JOIN subjects sub ON sub.id = a.subject_id
      LEFT JOIN teachers t ON t.id = a.teacher_id
      WHERE ${where}
      ORDER BY a.due_date DESC
      LIMIT ?
    `).all(...args, safeLimit);
  }

  // --- FEES / INVOICES ---
  if (want('fee') && !teacher_name && !subject_id) {
    const conds = ['1=1'];
    const args = [];
    if (effSessionId) { conds.push('fi.session_id = ?'); args.push(Number(effSessionId)); }
    if (school_id) { conds.push('fi.school_id = ?'); args.push(Number(school_id)); }
    if (standard) { conds.push('e.standard = ?'); args.push(Number(standard)); }
    if (division) { conds.push('UPPER(e.division) = UPPER(?)'); args.push(division); }
    if (roll_number) { conds.push('e.roll_number = ?'); args.push(Number(roll_number)); }
    if (student_name) {
      conds.push("(st.first_name || ' ' || st.last_name LIKE ? OR st.admission_no LIKE ?)");
      args.push(`%${student_name}%`, `%${student_name}%`);
    }
    if (status) { conds.push('fi.status = ?'); args.push(status); }
    if (trimmedQ) {
      const like = `%${trimmedQ}%`;
      conds.push(`(
        fi.invoice_no LIKE ?
        OR fi.term LIKE ?
        OR fi.status LIKE ?
        OR (st.first_name || ' ' || st.last_name LIKE ?)
        OR st.admission_no LIKE ?
      )`);
      args.push(like, like, like, like, like);
    }
    const where = conds.join(' AND ');
    results.counts.fees = db.prepare(`
      SELECT COUNT(*) AS cnt FROM fee_invoices fi
      JOIN students st ON st.id = fi.student_id
      JOIN enrollments e ON e.id = fi.enrollment_id
      WHERE ${where}
    `).get(...args)?.cnt || 0;
    results.fees = db.prepare(`
      SELECT fi.*, st.first_name || ' ' || st.last_name AS student_name, st.admission_no,
             e.standard, e.division, e.roll_number, s.name AS school_name,
             (fi.amount_due - fi.amount_paid) AS balance
      FROM fee_invoices fi
      JOIN students st ON st.id = fi.student_id
      JOIN enrollments e ON e.id = fi.enrollment_id
      JOIN schools s ON s.id = fi.school_id
      WHERE ${where}
      ORDER BY CASE fi.status WHEN 'Overdue' THEN 1 WHEN 'Pending' THEN 2 WHEN 'Partial' THEN 3 ELSE 4 END, fi.due_date ASC
      LIMIT ?
    `).all(...args, Math.min(safeLimit, 30));
  }

  results.counts.total =
    results.counts.students +
    results.counts.teachers +
    results.counts.schools +
    results.counts.classes +
    results.counts.subjects +
    results.counts.assignments +
    results.counts.fees;

  // Quick FTS5 ranked suggestions (for instant typeahead)
  if (ftsQ && hasSpecificFilters) {
    try {
      const ftsConds = ['search_index MATCH ?'];
      const ftsArgs = [ftsQ];
      if (school_id) { ftsConds.push('school_id = ?'); ftsArgs.push(String(school_id)); }
      if (standard) { ftsConds.push('standard = ?'); ftsArgs.push(String(standard)); }
      if (division) { ftsConds.push('UPPER(division) = UPPER(?)'); ftsArgs.push(division); }
      results.fts_matches = db.prepare(`
        SELECT entity_type, entity_id, title, subtitle, rank
        FROM search_index
        WHERE ${ftsConds.join(' AND ')}
        ORDER BY rank
        LIMIT 12
      `).all(...ftsArgs);
    } catch {
      results.fts_matches = [];
    }
  }

  return results;
}
