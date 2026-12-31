import { getDb, withTransaction, calcGrade } from './database.js';
import { initSchema } from './schema.js';
import { rebuildSearchIndex } from './search.js';

// Deterministic Mulberry32 PRNG so seeded data is consistent & realistic
function makeRng(seed = 20261230) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function gauss(rng, mean, std) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return mean + std * Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

const MALE_FIRST = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan',
  'Shaurya', 'Atharv', 'Kabir', 'Rudra', 'Rohan', 'Karan', 'Dev', 'Nikhil', 'Pranav', 'Siddharth',
  'Tanmay', 'Yash', 'Varun', 'Harsh', 'Kunal', 'Manav', 'Dhruv', 'Samar', 'Neil', 'Raghav',
  'Om', 'Ansh', 'Aryan', 'Jay', 'Kartik', 'Laksh', 'Parth', 'Rishi', 'Shubham', 'Tejas',
];

const FEMALE_FIRST = [
  'Aadhya', 'Ananya', 'Diya', 'Saanvi', 'Myra', 'Ira', 'Anvi', 'Pari', 'Aarohi', 'Meera',
  'Riya', 'Kavya', 'Nisha', 'Priya', 'Shreya', 'Sneha', 'Tanvi', 'Zoya', 'Ishita', 'Pooja',
  'Neha', 'Aditi', 'Bhavna', 'Chitra', 'Divya', 'Gauri', 'Hina', 'Jiya', 'Kriti', 'Lavanya',
  'Manya', 'Navya', 'Palak', 'Rhea', 'Simran', 'Tara', 'Urvi', 'Vidhi', 'Aisha', 'Suhani',
];

const LAST_NAMES = [
  'Sharma', 'Patel', 'Verma', 'Singh', 'Mehta', 'Gupta', 'Iyer', 'Nair', 'Reddy', 'Rao',
  'Joshi', 'Kulkarni', 'Desai', 'Shah', 'Malhotra', 'Kapoor', 'Chopra', 'Bose', 'Das', 'Sen',
  'Banerjee', 'Chatterjee', 'Agarwal', 'Bansal', 'Mishra', 'Pandey', 'Tiwari', 'Yadav', 'Thakur', 'Menon',
  'Bhat', 'Shetty', 'Kadam', 'Pawar', 'Gokhale', 'Sawant', 'Pillai', 'Krishnan', 'Rajan', 'Sood',
];

const CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Nashik', 'Thane', 'Navi Mumbai'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
const HOUSES = ['Emerald', 'Sapphire', 'Crimson', 'Amber'];

const TEACHER_PROFILES = [
  // Oakridge Public School (school 1) — 22 teachers
  { fn: 'Rajesh', ln: 'Kulkarni', g: 'Male', qual: 'M.Sc, B.Ed, Ph.D', spec: 'Mathematics', dept: 'Mathematics', desig: 'HOD', exp: 18, subjs: ['MATH'], school: 1 },
  { fn: 'Sunita', ln: 'Deshmukh', g: 'Female', qual: 'M.Sc, B.Ed', spec: 'Algebra & Geometry', dept: 'Mathematics', desig: 'Senior Teacher', exp: 12, subjs: ['MATH'], school: 1 },
  { fn: 'Anil', ln: 'Mehta', g: 'Male', qual: 'B.Sc, B.Ed', spec: 'Primary Mathematics', dept: 'Mathematics', desig: 'Teacher', exp: 7, subjs: ['MATH', 'CSB'], school: 1 },
  { fn: 'Kavita', ln: 'Nair', g: 'Female', qual: 'M.A, B.Ed', spec: 'English Literature', dept: 'Languages', desig: 'HOD', exp: 16, subjs: ['ENG'], school: 1 },
  { fn: 'Ritu', ln: 'Sharma', g: 'Female', qual: 'M.A, B.Ed', spec: 'English Grammar', dept: 'Languages', desig: 'Senior Teacher', exp: 10, subjs: ['ENG'], school: 1 },
  { fn: 'Deepak', ln: 'Verma', g: 'Male', qual: 'M.A, M.Ed', spec: 'Primary English', dept: 'Languages', desig: 'Teacher', exp: 6, subjs: ['ENG', 'HIN'], school: 1 },
  { fn: 'Seema', ln: 'Joshi', g: 'Female', qual: 'M.A, B.Ed', spec: 'Hindi Literature', dept: 'Languages', desig: 'Senior Teacher', exp: 14, subjs: ['HIN'], school: 1 },
  { fn: 'Manoj', ln: 'Tiwari', g: 'Male', qual: 'M.A, B.Ed', spec: 'Hindi & Sanskrit', dept: 'Languages', desig: 'Teacher', exp: 8, subjs: ['HIN'], school: 1 },
  { fn: 'Vikram', ln: 'Iyer', g: 'Male', qual: 'M.Sc, B.Ed', spec: 'Applied Physics', dept: 'Sciences', desig: 'HOD', exp: 15, subjs: ['PHY', 'SCI'], school: 1 },
  { fn: 'Nandini', ln: 'Rao', g: 'Female', qual: 'M.Sc, B.Ed', spec: 'Organic Chemistry', dept: 'Sciences', desig: 'Senior Teacher', exp: 11, subjs: ['CHEM', 'SCI'], school: 1 },
  { fn: 'Smita', ln: 'Banerjee', g: 'Female', qual: 'M.Sc, M.Ed', spec: 'Botany & Genetics', dept: 'Sciences', desig: 'Senior Teacher', exp: 13, subjs: ['BIO', 'SCI', 'EVS'], school: 1 },
  { fn: 'Prakash', ln: 'Reddy', g: 'Male', qual: 'B.Sc, B.Ed', spec: 'Environmental Studies', dept: 'Sciences', desig: 'Teacher', exp: 9, subjs: ['EVS', 'SCI'], school: 1 },
  { fn: 'Alka', ln: 'Patel', g: 'Female', qual: 'M.A, B.Ed', spec: 'Modern History', dept: 'Social Sciences', desig: 'HOD', exp: 17, subjs: ['SST'], school: 1 },
  { fn: 'Sandeep', ln: 'Gupta', g: 'Male', qual: 'M.A, B.Ed', spec: 'Geography & Civics', dept: 'Social Sciences', desig: 'Teacher', exp: 8, subjs: ['SST', 'EVS'], school: 1 },
  { fn: 'Priyanka', ln: 'Kapoor', g: 'Female', qual: 'MCA, B.Ed', spec: 'Software & Algorithms', dept: 'Computer Science', desig: 'HOD', exp: 11, subjs: ['CS', 'CSB'], school: 1 },
  { fn: 'Rohan', ln: 'Malhotra', g: 'Male', qual: 'B.Tech, B.Ed', spec: 'Python & Web Dev', dept: 'Computer Science', desig: 'Teacher', exp: 5, subjs: ['CS', 'CSB'], school: 1 },
  { fn: 'Meenakshi', ln: 'Pillai', g: 'Female', qual: 'MFA, B.Ed', spec: 'Fine Arts & Crafts', dept: 'Creative Arts', desig: 'Teacher', exp: 9, subjs: ['ART'], school: 1 },
  { fn: 'Arvind', ln: 'Bhat', g: 'Male', qual: 'M.Sc, B.Ed', spec: 'Physics & Lab', dept: 'Sciences', desig: 'Teacher', exp: 6, subjs: ['PHY', 'SCI'], school: 1 },
  { fn: 'Geeta', ln: 'Shah', g: 'Female', qual: 'M.Sc, B.Ed', spec: 'Chemistry & Lab', dept: 'Sciences', desig: 'Teacher', exp: 7, subjs: ['CHEM', 'BIO'], school: 1 },
  { fn: 'Nitin', ln: 'Sawant', g: 'Male', qual: 'M.Sc, B.Ed', spec: 'Statistics & Math', dept: 'Mathematics', desig: 'Teacher', exp: 9, subjs: ['MATH'], school: 1 },
  { fn: 'Farah', ln: 'Siddiqui', g: 'Female', qual: 'M.A, B.Ed', spec: 'English Phonics', dept: 'Languages', desig: 'Teacher', exp: 5, subjs: ['ENG', 'EVS'], school: 1 },
  { fn: 'Shalini', ln: 'Bose', g: 'Female', qual: 'M.A, B.Ed', spec: 'Civics & Economics', dept: 'Social Sciences', desig: 'Teacher', exp: 10, subjs: ['SST'], school: 1 },

  // Silverpine Academy (school 2) — 14 teachers
  { fn: 'Harish', ln: 'Menon', g: 'Male', qual: 'M.Sc, M.Ed', spec: 'Pure Mathematics', dept: 'Mathematics', desig: 'HOD', exp: 16, subjs: ['MATH'], school: 2 },
  { fn: 'Swati', ln: 'Agarwal', g: 'Female', qual: 'B.Sc, B.Ed', spec: 'Mathematics', dept: 'Mathematics', desig: 'Teacher', exp: 8, subjs: ['MATH', 'CSB'], school: 2 },
  { fn: 'Ananya', ln: 'Chatterjee', g: 'Female', qual: 'M.A, B.Ed', spec: 'English Literature', dept: 'Languages', desig: 'HOD', exp: 14, subjs: ['ENG'], school: 2 },
  { fn: 'Suresh', ln: 'Yadav', g: 'Male', qual: 'M.A, B.Ed', spec: 'Hindi & Literature', dept: 'Languages', desig: 'Teacher', exp: 11, subjs: ['HIN'], school: 2 },
  { fn: 'Komal', ln: 'Desai', g: 'Female', qual: 'M.A, B.Ed', spec: 'Primary English', dept: 'Languages', desig: 'Teacher', exp: 5, subjs: ['ENG', 'EVS'], school: 2 },
  { fn: 'Ramesh', ln: 'Krishnan', g: 'Male', qual: 'M.Sc, B.Ed', spec: 'Physics', dept: 'Sciences', desig: 'HOD', exp: 15, subjs: ['PHY', 'SCI'], school: 2 },
  { fn: 'Archana', ln: 'Shetty', g: 'Female', qual: 'M.Sc, B.Ed', spec: 'Chemistry', dept: 'Sciences', desig: 'Senior Teacher', exp: 10, subjs: ['CHEM', 'SCI'], school: 2 },
  { fn: 'Vishal', ln: 'Gokhale', g: 'Male', qual: 'M.Sc, B.Ed', spec: 'Biology & EVS', dept: 'Sciences', desig: 'Teacher', exp: 7, subjs: ['BIO', 'EVS', 'SCI'], school: 2 },
  { fn: 'Rekha', ln: 'Mishra', g: 'Female', qual: 'M.A, B.Ed', spec: 'History & Geography', dept: 'Social Sciences', desig: 'Senior Teacher', exp: 12, subjs: ['SST'], school: 2 },
  { fn: 'Tarun', ln: 'Bansal', g: 'Male', qual: 'M.A, B.Ed', spec: 'Economics & Civics', dept: 'Social Sciences', desig: 'Teacher', exp: 6, subjs: ['SST', 'HIN'], school: 2 },
  { fn: 'Snehal', ln: 'Kadam', g: 'Female', qual: 'MCA, B.Ed', spec: 'Computer Applications', dept: 'Computer Science', desig: 'Senior Teacher', exp: 9, subjs: ['CS', 'CSB'], school: 2 },
  { fn: 'Gaurav', ln: 'Sood', g: 'Male', qual: 'BFA, B.Ed', spec: 'Visual Arts', dept: 'Creative Arts', desig: 'Teacher', exp: 7, subjs: ['ART', 'CSB'], school: 2 },
  { fn: 'Pallavi', ln: 'Rajan', g: 'Female', qual: 'M.Sc, B.Ed', spec: 'Primary Science & Math', dept: 'Sciences', desig: 'Teacher', exp: 4, subjs: ['EVS', 'MATH'], school: 2 },
  { fn: 'Siddhesh', ln: 'Pawar', g: 'Male', qual: 'M.A, B.Ed', spec: 'English & Debate', dept: 'Languages', desig: 'Teacher', exp: 6, subjs: ['ENG', 'SST'], school: 2 },
];

const ASSIGNMENT_TEMPLATES = {
  MATH: ['Quadratic Equations Worksheet', 'Fractions & Decimals Practice Set', 'Geometry Proofs Assignment', 'Data Handling & Bar Graphs'],
  ENG: ['Creative Essay Writing', 'Reading Comprehension Passages', 'Grammar & Tenses Exercise', 'Book Review Presentation'],
  HIN: ['Nibandh Lekhan', 'Vyakaran Abhyas Patrika', 'Kavitayen & Saaransh', 'Patra Lekhan Assignment'],
  EVS: ['Water Conservation Project', 'Our Neighborhood Survey', 'Plants & Ecosystems Poster', 'Seasons Observation Log'],
  SCI: ['Lab Report: Acids & Bases', 'Force & Motion Numericals', 'Cell Structure Diagram', 'Electricity Circuit Model'],
  PHY: ['Kinematics Problem Set', 'Optics Ray Diagrams', 'Laws of Motion Worksheet', 'Sound Waves Numericals'],
  CHEM: ['Periodic Table Trends', 'Chemical Equations Balancing', 'Mole Concept Practice', 'Carbon Compounds Project'],
  BIO: ['Human Digestive System Chart', 'Photosynthesis Lab Notes', 'Heredity & Variation Quiz', 'Ecosystem Food Web'],
  SST: ['Industrial Revolution Essay', 'Indian Constitution Summary', 'Climate & Soil Map Work', 'Democracy Case Study'],
  CS: ['Python Loops Lab Task', 'HTML/CSS Mini Portfolio', 'SQL Queries Practice', 'Algorithm Flowchart Set'],
  CSB: ['Keyboarding & Formatting', 'Scratch Animation Project', 'MS Paint Digital Poster', 'Safe Internet Quiz'],
  ART: ['Perspective Sketch Study', 'Watercolor Landscape', 'Origami Geometry Craft', 'Folk Art Pattern Sheet'],
};

function generateSchoolDays(endDateStr, count) {
  const days = [];
  const dt = new Date(endDateStr + 'T12:00:00Z');
  while (days.length < count) {
    const dow = dt.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      days.push(dt.toISOString().slice(0, 10));
    }
    dt.setUTCDate(dt.getUTCDate() - 1);
  }
  return days.reverse();
}

export function seedDatabase(db, { force = false } = {}) {
  initSchema(db);

  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM schools').get();
  if (existing.cnt > 0 && !force) {
    return { seeded: false, message: 'Database already populated' };
  }

  const rng = makeRng(20261230);

  withTransaction(db, () => {
    if (force) {
      db.exec(`
        DELETE FROM fee_payments;
        DELETE FROM fee_invoices;
        DELETE FROM fee_structures;
        DELETE FROM attendance_teachers;
        DELETE FROM attendance_students;
        DELETE FROM assignment_submissions;
        DELETE FROM assignments;
        DELETE FROM exam_results;
        DELETE FROM exams;
        DELETE FROM enrollments;
        DELETE FROM students;
        DELETE FROM class_subjects;
        DELETE FROM classes;
        DELETE FROM teacher_subjects;
        DELETE FROM teachers;
        DELETE FROM subjects;
        DELETE FROM academic_sessions;
        DELETE FROM schools;
        DELETE FROM search_index;
        DELETE FROM sqlite_sequence;
      `);
    }

    // 1. Schools
    const insSchool = db.prepare(`
      INSERT INTO schools (code, name, board, established_year, address, city, state, phone, email, principal_name, website, capacity, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `);
    const school1Id = Number(insSchool.run(
      'OPS-MAIN', 'Oakridge Public School', 'CBSE', 1998,
      '42 Baner Knowledge Corridor', 'Pune', 'Maharashtra',
      '+91 20 2729 4100', 'admin@oakridgepublic.edu.in', 'Dr. Madhuri Gokhale',
      'https://oakridgepublic.edu.in', 900
    ).lastInsertRowid);
    const school2Id = Number(insSchool.run(
      'SPA-NORTH', 'Silverpine Academy', 'ICSE', 2006,
      '18 Kalyani Greens Avenue', 'Pune', 'Maharashtra',
      '+91 20 2668 8300', 'office@silverpineacademy.edu.in', 'Mr. Sanjay Kulkarni',
      'https://silverpineacademy.edu.in', 500
    ).lastInsertRowid);

    // 2. Academic Sessions
    const insSession = db.prepare(`
      INSERT INTO academic_sessions (name, start_date, end_date, is_active, status)
      VALUES (?, ?, ?, ?, ?)
    `);
    const sess2526Id = Number(insSession.run('2025-26', '2025-06-02', '2026-04-20', 0, 'Completed').lastInsertRowid);
    const sess2627Id = Number(insSession.run('2026-27', '2026-06-01', '2027-04-24', 1, 'Active').lastInsertRowid);

    // 3. Subjects
    const subjectDefs = [
      { code: 'ENG', name: 'English', dept: 'Languages', min: 1, max: 10, core: 1, color: '#4F46E5' },
      { code: 'MATH', name: 'Mathematics', dept: 'Mathematics', min: 1, max: 10, core: 1, color: '#0284C7' },
      { code: 'HIN', name: 'Hindi', dept: 'Languages', min: 1, max: 10, core: 1, color: '#D97706' },
      { code: 'EVS', name: 'Environmental Studies', dept: 'Sciences', min: 1, max: 5, core: 1, color: '#059669' },
      { code: 'CSB', name: 'Computer Basics', dept: 'Computer Science', min: 1, max: 5, core: 0, color: '#7C3AED' },
      { code: 'ART', name: 'Art & Craft', dept: 'Creative Arts', min: 1, max: 5, core: 0, color: '#EC4899' },
      { code: 'SCI', name: 'Science', dept: 'Sciences', min: 6, max: 8, core: 1, color: '#10B981' },
      { code: 'SST', name: 'Social Studies', dept: 'Social Sciences', min: 6, max: 10, core: 1, color: '#B45309' },
      { code: 'CS', name: 'Computer Science', dept: 'Computer Science', min: 6, max: 10, core: 1, color: '#6366F1' },
      { code: 'PHY', name: 'Physics', dept: 'Sciences', min: 9, max: 10, core: 1, color: '#0EA5E9' },
      { code: 'CHEM', name: 'Chemistry', dept: 'Sciences', min: 9, max: 10, core: 1, color: '#14B8A6' },
      { code: 'BIO', name: 'Biology', dept: 'Sciences', min: 9, max: 10, core: 1, color: '#22C55E' },
    ];
    const insSubj = db.prepare(`
      INSERT INTO subjects (code, name, department, min_standard, max_standard, is_core, color)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const subjByCode = {};
    const subjectsByStd = {};
    for (const s of subjectDefs) {
      const id = Number(insSubj.run(s.code, s.name, s.dept, s.min, s.max, s.core, s.color).lastInsertRowid);
      subjByCode[s.code] = { ...s, id };
    }
    for (let std = 1; std <= 10; std++) {
      subjectsByStd[std] = subjectDefs
        .filter((s) => std >= s.min && std <= s.max)
        .map((s) => subjByCode[s.code]);
    }

    // 4. Teachers & Teacher-Subject Mapping
    const insTeacher = db.prepare(`
      INSERT INTO teachers (employee_id, school_id, first_name, last_name, gender, dob, phone, email, address, qualification, specialization, department, designation, experience_years, join_date, salary_monthly, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `);
    const insTS = db.prepare(`
      INSERT INTO teacher_subjects (teacher_id, subject_id, is_primary) VALUES (?, ?, ?)
    `);
    const teachersBySchool = { [school1Id]: [], [school2Id]: [] };
    const teachersBySchoolSubj = {};

    TEACHER_PROFILES.forEach((tp, idx) => {
      const schoolId = tp.school === 1 ? school1Id : school2Id;
      const empId = `${tp.school === 1 ? 'OPS' : 'SPA'}-T${String(idx + 1).padStart(3, '0')}`;
      const birthYear = 2026 - Math.round(25 + tp.exp + rng() * 6);
      const joinYear = 2026 - Math.max(1, Math.round(tp.exp - rng() * 3));
      const salary = Math.round((tp.desig === 'HOD' ? 78000 : tp.desig === 'Senior Teacher' ? 58000 : 42000) + rng() * 8000);
      const phone = `+91 98${String(10000000 + Math.floor(rng() * 89999999))}`;
      const email = `${tp.fn.toLowerCase()}.${tp.ln.toLowerCase()}@${tp.school === 1 ? 'oakridgepublic' : 'silverpineacademy'}.edu.in`;
      const tid = Number(insTeacher.run(
        empId, schoolId, tp.fn, tp.ln, tp.g,
        `${birthYear}-${String(1 + Math.floor(rng() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rng() * 28)).padStart(2, '0')}`,
        phone, email, `${10 + idx} Faculty Enclave, Pune`, tp.qual, tp.spec, tp.dept, tp.desig, tp.exp,
        `${joinYear}-06-01`, salary
      ).lastInsertRowid);
      const tObj = { id: tid, empId, schoolId, name: `${tp.fn} ${tp.ln}`, subjs: tp.subjs };
      teachersBySchool[schoolId].push(tObj);
      tp.subjs.forEach((code, si) => {
        insTS.run(tid, subjByCode[code].id, si === 0 ? 1 : 0);
        const key = `${schoolId}:${code}`;
        if (!teachersBySchoolSubj[key]) teachersBySchoolSubj[key] = [];
        teachersBySchoolSubj[key].push(tObj);
      });
    });

    // 5. Classes (Std 1-10) for both schools & both sessions
    const insClass = db.prepare(`
      INSERT INTO classes (school_id, session_id, standard, division, room_number, capacity, class_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insCS = db.prepare(`
      INSERT INTO class_subjects (class_id, subject_id, teacher_id, periods_per_week)
      VALUES (?, ?, ?, ?)
    `);
    const schoolConfigs = [
      { schoolId: school1Id, prefix: 'A', divisions: ['A', 'B'] },
      { schoolId: school2Id, prefix: 'N', divisions: ['A'] },
    ];
    const classesByKey = {}; // `${schoolId}:${sessionId}:${std}:${div}` -> classId
    const activeClasses = [];
    const prevClasses = [];

    for (const sessId of [sess2526Id, sess2627Id]) {
      for (const cfg of schoolConfigs) {
        let ctIdx = 0;
        const pool = teachersBySchool[cfg.schoolId];
        for (let std = 1; std <= 10; std++) {
          for (const div of cfg.divisions) {
            const room = `${cfg.prefix}${std}${div === 'A' ? '01' : '02'}`;
            const classTeacher = pool[ctIdx % pool.length];
            ctIdx++;
            const classId = Number(insClass.run(cfg.schoolId, sessId, std, div, room, 30, classTeacher.id).lastInsertRowid);
            const rec = { id: classId, schoolId: cfg.schoolId, sessionId: sessId, standard: std, division: div, room, classTeacherId: classTeacher.id };
            classesByKey[`${cfg.schoolId}:${sessId}:${std}:${div}`] = rec;
            if (sessId === sess2627Id) activeClasses.push(rec);
            else prevClasses.push(rec);

            for (const sub of subjectsByStd[std]) {
              const tList = teachersBySchoolSubj[`${cfg.schoolId}:${sub.code}`] || pool;
              const chosenTeacher = tList[(std + (div === 'B' ? 1 : 0)) % tList.length];
              const periods = sub.code === 'MATH' || sub.code === 'ENG' ? 6 : sub.is_core ? 5 : 3;
              insCS.run(classId, sub.id, chosenTeacher.id, periods);
            }
          }
        }
      }
    }

    // 6. Fee Structures (both schools, both sessions, Std 1-10)
    const insFeeStruct = db.prepare(`
      INSERT INTO fee_structures (school_id, session_id, standard, tuition_fee, lab_fee, library_fee, sports_fee, transport_fee, misc_fee, total_annual)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const feeTotalMap = {}; // `${schoolId}:${sessionId}:${std}` -> total_annual
    for (const sessId of [sess2526Id, sess2627Id]) {
      const yearMult = sessId === sess2627Id ? 1.0 : 0.92;
      for (const schoolId of [school1Id, school2Id]) {
        const schoolMult = schoolId === school1Id ? 1.0 : 1.08;
        for (let std = 1; std <= 10; std++) {
          const tuition = Math.round(((28000 + std * 3600) * schoolMult * yearMult) / 100) * 100;
          const lab = std >= 6 ? Math.round(((std >= 9 ? 7500 : 4200) * schoolMult) / 100) * 100 : 1500;
          const library = 2200;
          const sports = std >= 5 ? 3600 : 2400;
          const transport = 10800;
          const misc = 3000;
          const total = tuition + lab + library + sports + transport + misc;
          insFeeStruct.run(schoolId, sessId, std, tuition, lab, library, sports, transport, misc, total);
          feeTotalMap[`${schoolId}:${sessId}:${std}`] = total;
        }
      }
    }

    // 7. Exams
    const insExam = db.prepare(`
      INSERT INTO exams (session_id, name, code, term, exam_date, weightage, max_marks, pass_marks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const exams2526 = [
      { id: Number(insExam.run(sess2526Id, 'Mid-Term Examination', 'MT-2526', 'Term 1', '2025-09-22', 40, 100, 35).lastInsertRowid), code: 'MT-2526', offset: -1.5, max: 100 },
      { id: Number(insExam.run(sess2526Id, 'Final Examination', 'FIN-2526', 'Term 2', '2026-03-18', 60, 100, 35).lastInsertRowid), code: 'FIN-2526', offset: 1.5, max: 100 },
    ];
    const exams2627 = [
      { id: Number(insExam.run(sess2627Id, 'Unit Test 1', 'UT1-2627', 'Term 1', '2026-07-24', 15, 50, 18).lastInsertRowid), code: 'UT1-2627', offset: -2.0, max: 50 },
      { id: Number(insExam.run(sess2627Id, 'Mid-Term Examination', 'MT-2627', 'Term 1', '2026-09-25', 30, 100, 35).lastInsertRowid), code: 'MT-2627', offset: 0.0, max: 100 },
      { id: Number(insExam.run(sess2627Id, 'Unit Test 2', 'UT2-2627', 'Term 2', '2026-11-18', 15, 50, 18).lastInsertRowid), code: 'UT2-2627', offset: 1.2, max: 50 },
      { id: Number(insExam.run(sess2627Id, 'Term-2 Assessment', 'T2A-2627', 'Term 2', '2026-12-19', 40, 100, 35).lastInsertRowid), code: 'T2A-2627', offset: 2.5, max: 100 },
    ];

    // 8. Students & Enrollments (15 students per active class = 450 students)
    const insStudent = db.prepare(`
      INSERT INTO students (admission_no, school_id, first_name, last_name, gender, dob, blood_group, house, guardian_name, guardian_relation, guardian_phone, guardian_email, address, city, admission_date, previous_school, medical_notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `);
    const insEnroll = db.prepare(`
      INSERT INTO enrollments (student_id, school_id, session_id, class_id, standard, division, roll_number, enrollment_date, promotion_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let admSeq = 1001;
    const activeEnrollments = []; // { studentId, enrollmentId, schoolId, classId, standard, division, roll, ability, attRate, isAtRisk }
    const prevEnrollments = [];

    for (const cls of activeClasses) {
      const studentsPerClass = 15;
      for (let roll = 1; roll <= studentsPerClass; roll++) {
        const isFemale = rng() < 0.49;
        const gender = isFemale ? 'Female' : 'Male';
        const firstName = pick(rng, isFemale ? FEMALE_FIRST : MALE_FIRST);
        const lastName = pick(rng, LAST_NAMES);
        const guardianFirst = pick(rng, rng() < 0.5 ? MALE_FIRST : FEMALE_FIRST);
        const guardianRel = rng() < 0.55 ? 'Father' : 'Mother';
        const schoolPrefix = cls.schoolId === school1Id ? 'OPS' : 'SPA';
        const admissionYear = Math.max(2016, 2026 - Math.max(0, cls.standard - 1 - Math.floor(rng() * 3)));
        const admissionNo = `${schoolPrefix}-${admissionYear}-${admSeq++}`;
        const birthYear = 2026 - (cls.standard + 5);
        const dob = `${birthYear}-${String(1 + Math.floor(rng() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rng() * 28)).padStart(2, '0')}`;
        const phone = `+91 9${String(100000000 + Math.floor(rng() * 899999999))}`;
        const email = `${guardianFirst.toLowerCase()}.${lastName.toLowerCase()}${admSeq % 97}@example.com`;
        const city = pick(rng, CITIES);
        const house = pick(rng, HOUSES);
        const blood = pick(rng, BLOOD_GROUPS);
        const med = rng() < 0.06 ? pick(rng, ['Mild asthma', 'Seasonal allergies', 'Spectacles prescribed', 'Lactose intolerant']) : '';

        const studentId = Number(insStudent.run(
          admissionNo, cls.schoolId, firstName, lastName, gender, dob, blood, house,
          `${guardianFirst} ${lastName}`, guardianRel, phone, email,
          `${10 + Math.floor(rng() * 80)} ${pick(rng, ['Green Valley', 'Shanti Nagar', 'Model Colony', 'Silver Oaks', 'Lake View'])} Rd`,
          city, `${admissionYear}-06-05`, cls.standard > 4 && rng() < 0.25 ? 'St. Xavier Primary' : '', med
        ).lastInsertRowid);

        const enrollmentId = Number(insEnroll.run(
          studentId, cls.schoolId, sess2627Id, cls.id, cls.standard, cls.division, roll, '2026-06-01', 'Enrolled'
        ).lastInsertRowid);

        // Give each student a coherent latent academic ability + attendance profile
        const isAtRisk = rng() < 0.085;
        const stdDifficulty = (cls.standard - 1) * 0.9; // Higher standards slightly harder
        const divBonus = cls.division === 'A' ? 1.8 : -0.6;
        const schoolBonus = cls.schoolId === school1Id ? 1.2 : 0.4;
        const ability = isAtRisk
          ? clamp(gauss(rng, 42, 8), 26, 56)
          : clamp(gauss(rng, 76.5 - stdDifficulty + divBonus + schoolBonus, 11.5), 48, 97);
        const attRate = isAtRisk
          ? clamp(gauss(rng, 0.67, 0.08), 0.48, 0.78)
          : clamp(gauss(rng, 0.91 + (ability - 72) * 0.0022, 0.055), 0.76, 0.99);

        activeEnrollments.push({
          studentId, enrollmentId, schoolId: cls.schoolId, classId: cls.id,
          standard: cls.standard, division: cls.division, roll, ability, attRate, isAtRisk,
        });

        // Create historical 2025-26 enrollment for Std 2-10 students
        if (cls.standard >= 2) {
          const prevStd = cls.standard - 1;
          const prevClass = classesByKey[`${cls.schoolId}:${sess2526Id}:${prevStd}:${cls.division}`];
          if (prevClass) {
            const prevEnrollId = Number(insEnroll.run(
              studentId, cls.schoolId, sess2526Id, prevClass.id, prevStd, cls.division, roll, '2025-06-02', 'Promoted'
            ).lastInsertRowid);
            prevEnrollments.push({
              studentId, enrollmentId: prevEnrollId, schoolId: cls.schoolId, classId: prevClass.id,
              standard: prevStd, division: cls.division, roll, ability: clamp(ability - 2.6 + gauss(rng, 0, 2.2), 25, 96),
            });
          }
        }
      }
    }

    // 9. Exam Results (subject-wise marks)
    const insResult = db.prepare(`
      INSERT INTO exam_results (exam_id, enrollment_id, student_id, subject_id, marks_obtained, max_marks, pass_marks, grade, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const subjBias = {
      ART: 7.5, CSB: 5.5, CS: 3.2, EVS: 3.0, BIO: 1.5, ENG: 1.8, HIN: 1.0, SST: -0.5, SCI: -1.0, CHEM: -2.2, MATH: -2.8, PHY: -3.2,
    };

    function gradeRemark(pct) {
      if (pct >= 90) return 'Outstanding mastery';
      if (pct >= 80) return 'Commendable performance';
      if (pct >= 70) return 'Consistent progress';
      if (pct >= 60) return 'Good effort';
      if (pct >= 50) return 'Scope to improve';
      if (pct >= 40) return 'Needs guided practice';
      return 'Remedial support advised';
    }

    for (const en of activeEnrollments) {
      const subs = subjectsByStd[en.standard];
      for (const sub of subs) {
        const subAffinity = gauss(rng, 0, 4.5);
        for (const ex of exams2627) {
          const pct = clamp(gauss(rng, en.ability + (subjBias[sub.code] || 0) + subAffinity + ex.offset, 6.2), 18, 99);
          const marks = Math.round((pct / 100) * ex.max * 2) / 2; // nearest 0.5
          const finalPct = (marks / ex.max) * 100;
          const grade = calcGrade(finalPct);
          insResult.run(ex.id, en.enrollmentId, en.studentId, sub.id, marks, ex.max, ex.max === 50 ? 18 : 35, grade, gradeRemark(finalPct));
        }
      }
    }

    for (const en of prevEnrollments) {
      const subs = subjectsByStd[en.standard];
      for (const sub of subs) {
        const subAffinity = gauss(rng, 0, 4.0);
        for (const ex of exams2526) {
          const pct = clamp(gauss(rng, en.ability + (subjBias[sub.code] || 0) + subAffinity + ex.offset, 6.5), 20, 98);
          const marks = Math.round((pct / 100) * ex.max);
          const grade = calcGrade(marks);
          insResult.run(ex.id, en.enrollmentId, en.studentId, sub.id, marks, ex.max, 35, grade, gradeRemark(marks));
        }
      }
    }

    // 10. Assignments & Submissions (for active session 2026-27)
    const insAssign = db.prepare(`
      INSERT INTO assignments (class_id, subject_id, teacher_id, session_id, title, description, assigned_date, due_date, max_score, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insSub = db.prepare(`
      INSERT INTO assignment_submissions (assignment_id, student_id, enrollment_id, submitted_at, score, status, feedback)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const classTeacherMap = db.prepare('SELECT class_id, subject_id, teacher_id FROM class_subjects').all();
    const csTeacherLookup = {};
    for (const r of classTeacherMap) csTeacherLookup[`${r.class_id}:${r.subject_id}`] = r.teacher_id;

    const enrollmentsByClass = {};
    for (const en of activeEnrollments) {
      if (!enrollmentsByClass[en.classId]) enrollmentsByClass[en.classId] = [];
      enrollmentsByClass[en.classId].push(en);
    }

    for (const cls of activeClasses) {
      const subs = subjectsByStd[cls.standard];
      // Pick 2 core subjects per class to create 2 realistic assignments = 60 assignments total
      const pickedSubs = [subs[0], subs[1]];
      pickedSubs.forEach((sub, si) => {
        const templates = ASSIGNMENT_TEMPLATES[sub.code] || ['Chapter Review Worksheet'];
        const title = `${templates[(cls.standard + si) % templates.length]} (Std ${cls.standard}-${cls.division})`;
        const dueDate = si === 0 ? '2026-12-18' : '2027-01-08';
        const assignedDate = si === 0 ? '2026-12-08' : '2026-12-22';
        const status = si === 0 ? 'Completed' : 'Active';
        const maxScore = 20;
        const teacherId = csTeacherLookup[`${cls.id}:${sub.id}`] || cls.classTeacherId;
        const aId = Number(insAssign.run(
          cls.id, sub.id, teacherId, sess2627Id, title,
          `Structured curriculum assignment covering recent classroom modules for Standard ${cls.standard} Division ${cls.division} ${sub.name}.`,
          assignedDate, dueDate, maxScore, status
        ).lastInsertRowid);

        for (const en of enrollmentsByClass[cls.classId] || []) {
          const rollR = rng();
          let subStatus, submittedAt = null, score = null, feedback = '';
          if (si === 0) {
            if (rollR < (en.isAtRisk ? 0.55 : 0.90)) {
              subStatus = 'Graded';
              submittedAt = '2026-12-17';
              score = Math.round(clamp(gauss(rng, (en.ability / 100) * maxScore, 2.2), 5, maxScore));
              feedback = score >= 17 ? 'Well presented and accurate.' : score >= 12 ? 'Good attempt; review highlighted items.' : 'Please revise core concepts.';
            } else {
              subStatus = 'Late';
              submittedAt = '2026-12-21';
              score = Math.round(clamp(gauss(rng, (en.ability / 100) * maxScore * 0.85, 2.0), 4, 16));
              feedback = 'Submitted after deadline.';
            }
          } else {
            if (rollR < 0.45) {
              subStatus = 'Submitted';
              submittedAt = '2026-12-28';
            } else if (rollR < 0.65) {
              subStatus = 'Graded';
              submittedAt = '2026-12-26';
              score = Math.round(clamp(gauss(rng, (en.ability / 100) * maxScore, 2.0), 6, maxScore));
              feedback = 'Reviewed early submission.';
            } else {
              subStatus = 'Pending';
            }
          }
          insSub.run(aId, en.studentId, en.enrollmentId, submittedAt, score, subStatus, feedback);
        }
      });
    }

    // 11. Attendance (Last 30 school days ending 2026-12-30)
    const schoolDays = generateSchoolDays('2026-12-30', 30);
    const insAttStu = db.prepare(`
      INSERT INTO attendance_students (date, enrollment_id, student_id, class_id, session_id, status, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const day of schoolDays) {
      for (const en of activeEnrollments) {
        const r = rng();
        let status = 'Present';
        let remarks = '';
        if (r > en.attRate) {
          const absR = rng();
          if (absR < 0.62) {
            status = 'Absent';
            if (rng() < 0.3) remarks = pick(rng, ['Unwell', 'Family travel', 'Fever', 'Not notified']);
          } else if (absR < 0.85) {
            status = 'Late';
            remarks = 'Arrived after assembly';
          } else {
            status = 'Excused';
            remarks = 'Medical leave note';
          }
        }
        insAttStu.run(day, en.enrollmentId, en.studentId, en.classId, sess2627Id, status, remarks);
      }
    }

    const insAttTch = db.prepare(`
      INSERT INTO attendance_teachers (date, teacher_id, school_id, status, remarks)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const day of schoolDays) {
      for (const schoolId of [school1Id, school2Id]) {
        for (const t of teachersBySchool[schoolId]) {
          const r = rng();
          let status = 'Present';
          let remarks = '';
          if (r > 0.945) {
            const x = rng();
            if (x < 0.45) { status = 'On Leave'; remarks = 'Approved casual leave'; }
            else if (x < 0.78) { status = 'Half Day'; remarks = 'Afternoon training'; }
            else { status = 'Absent'; remarks = 'Sick leave'; }
          }
          insAttTch.run(day, t.id, schoolId, status, remarks);
        }
      }
    }

    // 12. Fee Invoices & Payments (3 terms for active session 2026-27)
    const insInv = db.prepare(`
      INSERT INTO fee_invoices (invoice_no, student_id, enrollment_id, school_id, session_id, term, amount_due, amount_paid, due_date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insPay = db.prepare(`
      INSERT INTO fee_payments (receipt_no, invoice_id, student_id, amount, payment_date, method, reference_no, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const methods = ['UPI', 'UPI', 'Bank Transfer', 'Card', 'Cash', 'Cheque'];
    let invSeq = 5001;
    let recSeq = 8001;

    const termDefs = [
      { term: 'Term 1', ratio: 0.40, due: '2026-07-15', payProb: 0.92, partialProb: 0.05 },
      { term: 'Term 2', ratio: 0.30, due: '2026-10-15', payProb: 0.74, partialProb: 0.12 },
      { term: 'Term 3', ratio: 0.30, due: '2027-01-20', payProb: 0.24, partialProb: 0.08 },
    ];

    for (const en of activeEnrollments) {
      const annual = feeTotalMap[`${en.schoolId}:${sess2627Id}:${en.standard}`];
      const t1 = Math.round((annual * 0.40) / 100) * 100;
      const t2 = Math.round((annual * 0.30) / 100) * 100;
      const t3 = annual - t1 - t2;
      const amounts = [t1, t2, t3];

      termDefs.forEach((td, ti) => {
        const amountDue = amounts[ti];
        const r = rng();
        let status, amountPaid = 0;
        const isPastDue = td.due < '2026-12-30';
        if (r < td.payProb) {
          status = 'Paid';
          amountPaid = amountDue;
        } else if (r < td.payProb + td.partialProb) {
          status = 'Partial';
          amountPaid = Math.round((amountDue * (0.4 + rng() * 0.35)) / 100) * 100;
        } else {
          status = isPastDue ? 'Overdue' : 'Pending';
          amountPaid = 0;
        }
        const invoiceNo = `INV-26-${invSeq++}`;
        const invId = Number(insInv.run(
          invoiceNo, en.studentId, en.enrollmentId, en.schoolId, sess2627Id, td.term, amountDue, amountPaid, td.due, status
        ).lastInsertRowid);

        if (amountPaid > 0) {
          const payMonth = ti === 0 ? '2026-07' : ti === 1 ? (rng() < 0.65 ? '2026-10' : '2026-11') : '2026-12';
          const payDay = String(1 + Math.floor(rng() * 26)).padStart(2, '0');
          const method = pick(rng, methods);
          const refNo = `${method.slice(0, 3).toUpperCase()}${Math.floor(10000000 + rng() * 89999999)}`;
          insPay.run(
            `RCP-26-${recSeq++}`, invId, en.studentId, amountPaid, `${payMonth}-${payDay}`,
            method, refNo, status === 'Partial' ? 'Partial installment received' : `${td.term} fee settled`
          );
        }
      });
    }

    // 13. Build FTS5 Search Index
    rebuildSearchIndex(db);
  });

  const stats = {
    schools: db.prepare('SELECT COUNT(*) AS c FROM schools').get().c,
    sessions: db.prepare('SELECT COUNT(*) AS c FROM academic_sessions').get().c,
    classes: db.prepare('SELECT COUNT(*) AS c FROM classes').get().c,
    teachers: db.prepare('SELECT COUNT(*) AS c FROM teachers').get().c,
    students: db.prepare('SELECT COUNT(*) AS c FROM students').get().c,
    enrollments: db.prepare('SELECT COUNT(*) AS c FROM enrollments').get().c,
    exam_results: db.prepare('SELECT COUNT(*) AS c FROM exam_results').get().c,
    assignments: db.prepare('SELECT COUNT(*) AS c FROM assignments').get().c,
    attendance_students: db.prepare('SELECT COUNT(*) AS c FROM attendance_students').get().c,
    fee_invoices: db.prepare('SELECT COUNT(*) AS c FROM fee_invoices').get().c,
    fee_payments: db.prepare('SELECT COUNT(*) AS c FROM fee_payments').get().c,
  };
  return { seeded: true, stats };
}

// Allow direct execution: node db/seed.js [--force]
const isMain = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isMain) {
  const force = process.argv.includes('--force');
  const db = getDb();
  const res = seedDatabase(db, { force });
  console.log(JSON.stringify(res, null, 2));
}
