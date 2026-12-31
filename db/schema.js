export function initSchema(db) {
  db.exec(`
    -- Schools
    CREATE TABLE IF NOT EXISTS schools (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      board TEXT NOT NULL DEFAULT 'CBSE',
      established_year INTEGER,
      address TEXT,
      city TEXT,
      state TEXT,
      phone TEXT,
      email TEXT,
      principal_name TEXT,
      website TEXT,
      capacity INTEGER DEFAULT 1000,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Academic Sessions
    CREATE TABLE IF NOT EXISTS academic_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    -- Subjects
    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      department TEXT NOT NULL,
      min_standard INTEGER NOT NULL DEFAULT 1,
      max_standard INTEGER NOT NULL DEFAULT 10,
      is_core INTEGER NOT NULL DEFAULT 1,
      color TEXT DEFAULT '#4F46E5'
    );

    -- Teachers
    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id),
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      gender TEXT NOT NULL,
      dob TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      qualification TEXT NOT NULL,
      specialization TEXT,
      department TEXT NOT NULL,
      designation TEXT NOT NULL DEFAULT 'Teacher',
      experience_years REAL DEFAULT 1,
      join_date TEXT NOT NULL,
      salary_monthly INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Teacher-Subject Mapping
    CREATE TABLE IF NOT EXISTS teacher_subjects (
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      is_primary INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (teacher_id, subject_id)
    );

    -- Classes / Divisions (Standards 1 to 10)
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id),
      session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      standard INTEGER NOT NULL CHECK(standard BETWEEN 1 AND 10),
      division TEXT NOT NULL,
      room_number TEXT,
      capacity INTEGER NOT NULL DEFAULT 35,
      class_teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      UNIQUE (school_id, session_id, standard, division)
    );

    -- Class-Subject-Teacher Assignments
    CREATE TABLE IF NOT EXISTS class_subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      periods_per_week INTEGER NOT NULL DEFAULT 5,
      UNIQUE (class_id, subject_id)
    );

    -- Students
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_no TEXT NOT NULL UNIQUE,
      school_id INTEGER NOT NULL REFERENCES schools(id),
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      gender TEXT NOT NULL,
      dob TEXT NOT NULL,
      blood_group TEXT,
      house TEXT,
      guardian_name TEXT NOT NULL,
      guardian_relation TEXT DEFAULT 'Parent',
      guardian_phone TEXT NOT NULL,
      guardian_email TEXT,
      address TEXT,
      city TEXT,
      admission_date TEXT NOT NULL,
      previous_school TEXT,
      medical_notes TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Student Enrollments (links student to session + class/division + roll number)
    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id),
      session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      standard INTEGER NOT NULL CHECK(standard BETWEEN 1 AND 10),
      division TEXT NOT NULL,
      roll_number INTEGER NOT NULL,
      enrollment_date TEXT,
      promotion_status TEXT DEFAULT 'Enrolled',
      UNIQUE (student_id, session_id),
      UNIQUE (class_id, roll_number)
    );

    -- Exams
    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      term TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      weightage REAL NOT NULL DEFAULT 25,
      max_marks INTEGER NOT NULL DEFAULT 100,
      pass_marks INTEGER NOT NULL DEFAULT 35,
      UNIQUE (session_id, code)
    );

    -- Exam Results (subject-wise marks)
    CREATE TABLE IF NOT EXISTS exam_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      marks_obtained REAL NOT NULL,
      max_marks REAL NOT NULL DEFAULT 100,
      pass_marks REAL NOT NULL DEFAULT 35,
      grade TEXT NOT NULL,
      remarks TEXT,
      UNIQUE (exam_id, enrollment_id, subject_id)
    );

    -- Assignments
    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      title TEXT NOT NULL,
      description TEXT,
      assigned_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      max_score REAL NOT NULL DEFAULT 20,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    -- Assignment Submissions
    CREATE TABLE IF NOT EXISTS assignment_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      submitted_at TEXT,
      score REAL,
      status TEXT NOT NULL DEFAULT 'Pending',
      feedback TEXT,
      UNIQUE (assignment_id, student_id)
    );

    -- Daily Student Attendance
    CREATE TABLE IF NOT EXISTS attendance_students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'Late', 'Excused')),
      remarks TEXT,
      UNIQUE (date, student_id)
    );

    -- Daily Teacher Attendance
    CREATE TABLE IF NOT EXISTS attendance_teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id),
      status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'On Leave', 'Half Day')),
      remarks TEXT,
      UNIQUE (date, teacher_id)
    );

    -- Fee Structures (per school, session, standard)
    CREATE TABLE IF NOT EXISTS fee_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id),
      session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      standard INTEGER NOT NULL CHECK(standard BETWEEN 1 AND 10),
      tuition_fee INTEGER NOT NULL DEFAULT 0,
      lab_fee INTEGER NOT NULL DEFAULT 0,
      library_fee INTEGER NOT NULL DEFAULT 0,
      sports_fee INTEGER NOT NULL DEFAULT 0,
      transport_fee INTEGER NOT NULL DEFAULT 0,
      misc_fee INTEGER NOT NULL DEFAULT 0,
      total_annual INTEGER NOT NULL DEFAULT 0,
      UNIQUE (school_id, session_id, standard)
    );

    -- Fee Invoices
    CREATE TABLE IF NOT EXISTS fee_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_no TEXT NOT NULL UNIQUE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id),
      session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
      term TEXT NOT NULL,
      amount_due INTEGER NOT NULL,
      amount_paid INTEGER NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Paid', 'Partial', 'Pending', 'Overdue')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Fee Payments
    CREATE TABLE IF NOT EXISTS fee_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_no TEXT NOT NULL UNIQUE,
      invoice_id INTEGER NOT NULL REFERENCES fee_invoices(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      amount INTEGER NOT NULL,
      payment_date TEXT NOT NULL,
      method TEXT NOT NULL CHECK(method IN ('UPI', 'Bank Transfer', 'Card', 'Cash', 'Cheque')),
      reference_no TEXT,
      remarks TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Indexes for fast analytical & search queries
    CREATE INDEX IF NOT EXISTS idx_enrollments_session ON enrollments(session_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_class ON enrollments(class_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_std_div ON enrollments(standard, division);
    CREATE INDEX IF NOT EXISTS idx_exam_results_enrollment ON exam_results(enrollment_id);
    CREATE INDEX IF NOT EXISTS idx_exam_results_exam ON exam_results(exam_id);
    CREATE INDEX IF NOT EXISTS idx_exam_results_subject ON exam_results(subject_id);
    CREATE INDEX IF NOT EXISTS idx_exam_results_student ON exam_results(student_id);
    CREATE INDEX IF NOT EXISTS idx_att_students_date ON attendance_students(date);
    CREATE INDEX IF NOT EXISTS idx_att_students_class_date ON attendance_students(class_id, date);
    CREATE INDEX IF NOT EXISTS idx_att_students_student ON attendance_students(student_id);
    CREATE INDEX IF NOT EXISTS idx_att_students_session ON attendance_students(session_id);
    CREATE INDEX IF NOT EXISTS idx_att_teachers_date ON attendance_teachers(date);
    CREATE INDEX IF NOT EXISTS idx_att_teachers_teacher ON attendance_teachers(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_fee_invoices_student ON fee_invoices(student_id);
    CREATE INDEX IF NOT EXISTS idx_fee_invoices_session ON fee_invoices(session_id);
    CREATE INDEX IF NOT EXISTS idx_fee_invoices_status ON fee_invoices(status);
    CREATE INDEX IF NOT EXISTS idx_fee_payments_invoice ON fee_payments(invoice_id);
    CREATE INDEX IF NOT EXISTS idx_fee_payments_date ON fee_payments(payment_date);
    CREATE INDEX IF NOT EXISTS idx_assignments_class ON assignments(class_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON assignment_submissions(assignment_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_student ON assignment_submissions(student_id);
    CREATE INDEX IF NOT EXISTS idx_classes_school_session ON classes(school_id, session_id);
    CREATE INDEX IF NOT EXISTS idx_teachers_school ON teachers(school_id);
    CREATE INDEX IF NOT EXISTS idx_students_school ON students(school_id);

    -- Platform Users (RBAC User Management)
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

    -- Global Full-Text Search Index (FTS5)
    CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(
      entity_type,
      entity_id UNINDEXED,
      title,
      subtitle,
      keywords,
      session_id UNINDEXED,
      school_id UNINDEXED,
      standard UNINDEXED,
      division UNINDEXED,
      tokenize='unicode61 remove_diacritics 2'
    );
  `);
}
