// EduCore AI Assistant — Natural-language command & analytics chatbot
// Executes real actions across all 12 modules via plain English writing.
// Works on BOTH the live SQLite backend AND GitHub Pages static demo mode.

import { apiGet, apiSend, esc, fmtNum, fmtMoney, fmtMoneyFull, fmtPct, toast, downloadExport } from './api.js';

const STORAGE_KEY = 'educore-ai-history-v1';

const ROUTE_ALIASES = [
  { route: 'overview', label: 'Overview Dashboard', keys: ['overview', 'home', 'dashboard', 'main page', 'start page'] },
  { route: 'students', label: 'Students', keys: ['students', 'student list', 'student directory', 'roster'] },
  { route: 'teachers', label: 'Teachers & Staff', keys: ['teachers', 'teacher list', 'faculty', 'staff'] },
  { route: 'schools', label: 'Schools & Districts', keys: ['schools', 'school', 'districts', 'district', 'campuses', 'campus', 'classes', 'divisions'] },
  { route: 'academics', label: 'Academics & Grades', keys: ['academics', 'grades', 'gradebook', 'report cards', 'report card'] },
  { route: 'attendance', label: 'Attendance', keys: ['attendance', 'present', 'absent', 'roll call'] },
  { route: 'assessments', label: 'Assessments & Exams', keys: ['assessments', 'exams', 'exam', 'tests', 'assignments', 'homework'] },
  { route: 'analytics', label: 'GPA & Analytics', keys: ['analytics', 'gpa', 'heatmap', 'correlation', 'performance'] },
  { route: 'fees', label: 'Finance & Budget', keys: ['fees', 'fee', 'finance', 'budget', 'invoices', 'payments', 'billing', 'transactions'] },
  { route: 'reports', label: 'Reports & Insights', keys: ['reports', 'report', 'insights', 'export center'] },
  { route: 'users', label: 'User Management', keys: ['users', 'user management', 'accounts', 'admins'] },
  { route: 'settings', label: 'Settings & Permissions', keys: ['settings', 'permissions', 'rbac', 'preferences'] },
  { route: 'search', label: 'Global Search', keys: ['global search', 'advanced search', 'explorer'] },
];

const QUICK_PROMPTS = [
  'Show dashboard summary',
  'Who are the top students?',
  'Show at-risk students',
  'Show overdue fees',
  'Mark all students present in std 10-A today',
  'Add student Priya Verma std 8-B phone 9876543210',
  'Which standard performs best?',
  'Switch to dark mode',
];

function pctToGpa4(pct) {
  const v = Number(pct || 0);
  if (v >= 93) return '4.0';
  if (v >= 90) return '3.7';
  if (v >= 87) return '3.3';
  if (v >= 83) return '3.0';
  if (v >= 80) return '2.7';
  if (v >= 77) return '2.3';
  if (v >= 73) return '2.0';
  if (v >= 70) return '1.7';
  return '1.0';
}

function parseStdDiv(text) {
  const m = text.match(/\b(?:std|standard|class|grade)?\s*(10|[1-9])\s*[-\s]?\s*([ab])\b/i);
  if (m) return { standard: Number(m[1]), division: m[2].toUpperCase() };
  const m2 = text.match(/\b(?:std|standard|class|grade)\s*(10|[1-9])\b/i);
  if (m2) return { standard: Number(m2[1]), division: '' };
  return { standard: null, division: '' };
}

function todayIso(ctx) {
  return ctx.state.meta?.latest_attendance_date || new Date().toISOString().slice(0, 10);
}

function formatSimpleLines(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br/>');
}

function buildMiniStats(pairs) {
  return `<div class="ai-stat-grid">${pairs.map(([k, v]) => `
    <div class="ai-stat"><div class="ai-stat-v">${esc(v)}</div><div class="ai-stat-k">${esc(k)}</div></div>
  `).join('')}</div>`;
}

function buildActionBtns(actions) {
  if (!actions?.length) return '';
  return `<div class="ai-actions">${actions.map((a, idx) => `
    <button type="button" class="btn btn-xs ${a.primary ? 'btn-primary' : 'btn-secondary'}" data-ai-act="${idx}">${esc(a.label)}</button>
  `).join('')}</div>`;
}

function findMatchingRoute(lower) {
  for (const r of ROUTE_ALIASES) {
    for (const k of r.keys) {
      if (lower.includes(k)) return r;
    }
  }
  return null;
}

function matchSchool(text, schools) {
  const l = text.toLowerCase();
  return schools.find((s) => l.includes(s.name.toLowerCase()) || l.includes(s.name.split(' ')[0].toLowerCase()) || l.includes(s.code.toLowerCase()));
}

function matchSubject(text, subjects) {
  const l = text.toLowerCase();
  return subjects.find((s) => l.includes(s.name.toLowerCase()) || (s.code.length >= 3 && new RegExp(`\\b${s.code}\\b`, 'i').test(l)) || (s.name === 'Mathematics' && /\bmath(s)?\b/i.test(l)));
}

// ---------- NATURAL LANGUAGE TASK EXECUTOR ----------
async function executeCommand(raw, ctx) {
  const text = raw.trim();
  const lower = text.toLowerCase();
  const filters = ctx.getGlobalFilters();
  const meta = ctx.state.meta || { schools: [], subjects: [], sessions: [], standards: [1,2,3,4,5,6,7,8,9,10], divisions: ['A', 'B'] };

  // 1. Help / Capabilities
  if (/^(help|\?|what can you do|commands|hi|hello|hey)\b/i.test(lower) && text.length < 40) {
    return {
      text: 'I am **EduCore AI**. Type any task in plain English and I will execute it directly against your school platform:',
      html: `
        <ul class="ai-list">
          <li><strong>Admit / Delete students:</strong> "Add student Priya Verma std 8-B phone 9876543210"</li>
          <li><strong>Add teachers:</strong> "Add teacher Sneha Rao, Sciences, M.Sc B.Ed"</li>
          <li><strong>Mark attendance:</strong> "Mark all students present in std 10-A today"</li>
          <li><strong>Create assignments:</strong> "Create assignment Fractions Quiz for std 6-A math due 2027-01-20"</li>
          <li><strong>Record fee payments:</strong> "Record payment for INV-26-5001"</li>
          <li><strong>Report cards &amp; profiles:</strong> "Show report card for Varun Kapoor"</li>
          <li><strong>Analytics &amp; search:</strong> "Dashboard summary", "At-risk students", "Search std 10-A", "Overdue fees"</li>
          <li><strong>Invite users &amp; controls:</strong> "Invite user Rachel Lin email rachel@educore.edu as Counselor", "Switch to dark mode", "Go to finance", "Export students CSV"</li>
        </ul>`,
      chips: QUICK_PROMPTS.slice(0, 6),
    };
  }

  // 2. Theme Switching
  if (/\b(dark mode|dark theme|night mode|enable dark|switch to dark|turn on dark)\b/.test(lower)) {
    ctx.applyTheme('dark');
    return { text: 'Switched the workspace to **Dark Mode**.' };
  }
  if (/\b(light mode|light theme|day mode|enable light|switch to light|turn on light)\b/.test(lower)) {
    ctx.applyTheme('light');
    return { text: 'Switched the workspace to **Light Mode**.' };
  }
  if (/\b(system theme|toggle theme)\b/.test(lower)) {
    const next = lower.includes('system')
      ? 'system'
      : (document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    ctx.applyTheme(next);
    return { text: `Updated appearance to **${next} mode**.` };
  }

  // 3. Role Switching
  const roleMatch = lower.match(/\b(switch|change|set|view as|act as)\b.*\b(superintendent|principal|teacher|faculty|finance|finance officer)\b/);
  if (roleMatch) {
    const target = roleMatch[2].includes('finance') ? 'finance' : roleMatch[2].includes('faculty') ? 'teacher' : roleMatch[2];
    const btn = document.querySelector(`[data-pick-role="${target}"]`);
    if (btn) {
      btn.click();
      return { text: `Switched dashboard persona to **${target.charAt(0).toUpperCase() + target.slice(1)}**.` };
    }
    ctx.state.roleId = target;
    try { localStorage.setItem('educore-role', target); } catch {}
    ctx.navigate('overview');
    return { text: `Switched dashboard role to **${target}**.` };
  }

  // 4. School Filter Switching
  if (/\b(filter|select|switch|show)\b.*\b(all schools|oakridge|silverpine)\b/.test(lower) && !/\b(add|search|find)\b/.test(lower)) {
    const schSel = document.getElementById('globalSchoolSelect');
    if (lower.includes('all schools')) {
      ctx.state.school_id = '';
      if (schSel) schSel.value = '';
      ctx.refresh();
      return { text: 'Global scope reset to **All District Schools**.' };
    }
    const matched = matchSchool(text, meta.schools);
    if (matched) {
      ctx.state.school_id = String(matched.id);
      if (schSel) schSel.value = String(matched.id);
      ctx.refresh();
      return { text: `Filtered platform to **${matched.name}**.` };
    }
  }

  // 5. Rebuild Search Index
  if (/\breindex|rebuild (?:the )?(?:search )?index\b/.test(lower)) {
    const res = await apiSend('POST', '/api/settings/reindex');
    return { text: `Rebuilt the FTS5 global search index (**${fmtNum(res.indexed_records)}** records indexed).` };
  }

  // 6. Export CSV
  if (/\b(export|download)\b.*\b(student|teacher|faculty|analytic|standard|fee|invoice|csv)\b/.test(lower)) {
    const type = /teacher|faculty/.test(lower) ? 'teachers'
      : /fee|invoice/.test(lower) ? 'fees'
      : /analytic|standard|gpa/.test(lower) ? 'analytics'
      : 'students';
    downloadExport(type, filters);
    return { text: `Triggered **${type} CSV export** for the active session & school.` };
  }

  // 7. Invite Platform User
  if (/\b(invite|add|create)\s+(?:a\s+)?(?:new\s+)?user\b/.test(lower)) {
    const emailMatch = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    if (!emailMatch) {
      return {
        text: 'Please include an email address to invite a user. Example:\n**"Invite user Dr. Rachel Lin email rachel@educore.edu as Counselor"**',
      };
    }
    const roleM = text.match(/\b(Superintendent|Admin|Principal|Finance Officer|Counselor|Teacher)\b/i);
    const namePart = text
      .replace(/^.*?\buser\b/i, '')
      .replace(/\b(email|mail|with|as|role)\b.*$/i, '')
      .replace(emailMatch[0], '')
      .replace(/[,:]/g, ' ')
      .trim();
    const fullName = namePart || emailMatch[0].split('@')[0].replace(/[._-]/g, ' ');
    const role = roleM ? roleM[1] : 'Counselor';
    const sch = matchSchool(text, meta.schools);
    await apiSend('POST', '/api/users', {
      full_name: fullName,
      email: emailMatch[0],
      role,
      school_id: sch ? sch.id : '',
      department: role === 'Finance Officer' ? 'Budget & Billing' : role === 'Admin' ? 'IT & Systems' : 'General',
    });
    return {
      text: `Invited **${fullName}** (${emailMatch[0]}) as **${role}**.`,
      actions: [{ label: 'Open User Management', primary: true, run: () => ctx.navigate('users') }],
    };
  }

  // 8. Admit / Add Student
  if (/\b(add|admit|enroll|register|create)\s+(?:a\s+)?(?:new\s+)?student\b/.test(lower)) {
    const stdDiv = parseStdDiv(text);
    const phoneM = text.match(/(\+?\d[\d\s-]{8,14}\d)/);
    const gender = /\b(female|girl|she|daughter)\b/i.test(text) ? 'Female' : /\b(male|boy|he|son)\b/i.test(text) ? 'Male' : 'Female';
    const guardianM = text.match(/\b(?:guardian|parent|father|mother)\s*[:=-]?\s*([A-Za-z]+(?:\s+[A-Za-z]+)?)/i);
    const cleanedName = text
      .replace(/^.*?\bstudent\b(?:\s+named)?/i, '')
      .replace(/\b(to|in|into|std|standard|class|grade|division|div|guardian|parent|father|mother|phone|mobile|contact|gender|male|female|boy|girl|school|oakridge|silverpine)\b.*$/i, '')
      .replace(/[,:]/g, ' ')
      .trim();
    const parts = cleanedName.split(/\s+/).filter(Boolean);
    if (parts.length < 1) {
      return { text: 'Please include the student name. Example:\n**"Add student Priya Verma std 8-B phone 9876543210"**' };
    }
    const first_name = parts[0];
    const last_name = parts.slice(1).join(' ') || 'Student';
    const sch = matchSchool(text, meta.schools) || meta.schools[0];
    const res = await apiSend('POST', '/api/students', {
      first_name,
      last_name,
      school_id: sch?.id || 1,
      session_id: filters.session_id || meta.active_session_id,
      standard: stdDiv.standard || 1,
      division: stdDiv.division || 'A',
      gender,
      dob: `${2021 - (stdDiv.standard || 5)}-06-15`,
      guardian_name: guardianM ? guardianM[1].trim() : `Parent of ${first_name}`,
      guardian_phone: phoneM ? phoneM[1].trim() : '+91 9800000000',
    });
    if (ctx.state.route === 'students' || ctx.state.route === 'overview') ctx.refresh();
    return {
      text: `Admitted **${first_name} ${last_name}** to **Std ${stdDiv.standard || 1}-${stdDiv.division || 'A'}** (${sch?.name || 'School'}).`,
      html: buildMiniStats([
        ['Admission No', res.admission_no || '—'],
        ['Roll No', `#${res.roll_number || '—'}`],
        ['Class', `Std ${stdDiv.standard || 1}-${stdDiv.division || 'A'}`],
      ]),
      actions: [
        { label: 'Open Profile', primary: true, run: () => ctx.openStudentProfile(res.id, ctx) },
        { label: 'Open Students', run: () => ctx.navigate('students') },
      ],
    };
  }

  // 9. Add Teacher
  if (/\b(add|hire|create|register)\s+(?:a\s+)?(?:new\s+)?teacher\b/.test(lower)) {
    const depts = ['Mathematics', 'Languages', 'Sciences', 'Social Sciences', 'Computer Science', 'Creative Arts'];
    const dept = depts.find((d) => lower.includes(d.toLowerCase())) || 'Sciences';
    const qualM = text.match(/\b(Ph\.?D|M\.Sc|M\.A|M\.Ed|B\.Sc|B\.A|B\.Ed|MCA|B\.Tech|MFA)(?:[\s,/]+(?:Ph\.?D|M\.Sc|M\.A|M\.Ed|B\.Sc|B\.A|B\.Ed|MCA|B\.Tech|MFA))*/i);
    const namePart = text
      .replace(/^.*?\bteacher\b(?:\s+named)?/i, '')
      .replace(/[,:-].*$/, '')
      .replace(/\b(in|department|dept|qualification|qual|teaching|subject|school|oakridge|silverpine)\b.*$/i, '')
      .trim();
    const parts = namePart.split(/\s+/).filter(Boolean);
    if (!parts.length) {
      return { text: 'Please include the teacher name. Example:\n**"Add teacher Sneha Rao, Sciences, M.Sc B.Ed"**' };
    }
    const first_name = parts[0];
    const last_name = parts.slice(1).join(' ') || 'Faculty';
    const sch = matchSchool(text, meta.schools) || meta.schools[0];
    const subj = matchSubject(text, meta.subjects);
    const res = await apiSend('POST', '/api/teachers', {
      first_name,
      last_name,
      school_id: sch?.id || 1,
      department: dept,
      qualification: qualM ? qualM[0] : 'M.Sc, B.Ed',
      designation: /hod/i.test(text) ? 'HOD' : /senior/i.test(text) ? 'Senior Teacher' : 'Teacher',
      subject_ids: subj ? [subj.id] : [],
    });
    if (ctx.state.route === 'teachers') ctx.refresh();
    return {
      text: `Added teacher **${first_name} ${last_name}** (${dept}, ${qualM ? qualM[0] : 'M.Sc, B.Ed'}).`,
      actions: [
        { label: 'View Profile', primary: true, run: () => ctx.openTeacherProfile(res.id, ctx) },
        { label: 'Open Teachers', run: () => ctx.navigate('teachers') },
      ],
    };
  }

  // 10. Mark Attendance (Students or Teachers)
  if (/\bmark\b/.test(lower) && /\b(present|absent|late|attendance)\b/.test(lower)) {
    const status = /\babsent\b/.test(lower) ? 'Absent' : /\blate\b/.test(lower) ? 'Late' : 'Present';
    const dateM = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    const date = dateM ? dateM[1] : todayIso(ctx);

    if (/\bteacher|teachers|faculty|staff\b/.test(lower)) {
      const sheet = await apiGet('/api/attendance/teachers', { date, school_id: filters.school_id });
      const records = sheet.rows.map((r) => ({ teacher_id: r.teacher_id, school_id: r.school_id, status, remarks: 'Marked via EduCore AI' }));
      await apiSend('POST', '/api/attendance/teachers', { date, records });
      if (ctx.state.route === 'attendance') ctx.refresh();
      return {
        text: `Marked **${records.length} teachers** as **${status}** for **${date}**.`,
        actions: [{ label: 'Open Attendance', primary: true, run: () => ctx.navigate('attendance') }],
      };
    }

    const stdDiv = parseStdDiv(text);
    const classes = await apiGet('/api/classes', filters);
    const matched = classes.find((c) => c.standard === (stdDiv.standard || 10) && (!stdDiv.division || c.division === stdDiv.division));
    if (!matched) {
      return { text: 'Could not find that class section. Example: **"Mark all students present in std 10-A today"**' };
    }
    const sheet = await apiGet('/api/attendance/students', { date, class_id: matched.id });
    const records = sheet.rows.map((r) => ({ enrollment_id: r.enrollment_id, student_id: r.student_id, status, remarks: 'Marked via EduCore AI' }));
    await apiSend('POST', '/api/attendance/students', { date, class_id: matched.id, records });
    if (ctx.state.route === 'attendance' || ctx.state.route === 'overview') ctx.refresh();
    return {
      text: `Saved attendance: **${records.length} students** in **Std ${matched.standard}-${matched.division}** marked **${status}** for **${date}**.`,
      actions: [{ label: 'Open Attendance', primary: true, run: () => ctx.navigate('attendance') }],
    };
  }

  // 11. Create Assignment
  if (/\b(create|add|assign|publish|new)\s+(?:an?\s+)?(?:assignment|homework|worksheet|task)\b/.test(lower)) {
    const stdDiv = parseStdDiv(text);
    const dueM = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    const due_date = dueM ? dueM[1] : '2027-01-20';
    const subj = matchSubject(text, meta.subjects) || meta.subjects[0];
    const classes = await apiGet('/api/classes', filters);
    const cls = classes.find((c) => c.standard === (stdDiv.standard || 10) && (!stdDiv.division || c.division === stdDiv.division)) || classes[0];
    const title = text
      .replace(/^.*?\b(assignment|homework|worksheet|task)\b/i, '')
      .replace(/\b(for|to|in|std|standard|class|due|on|by)\b.*$/i, '')
      .replace(/[,:]/g, ' ')
      .trim() || `${subj.name} Practice Assignment`;
    await apiSend('POST', '/api/academics/assignments', {
      class_id: cls.id,
      subject_id: subj.id,
      title,
      due_date,
      max_score: 20,
      description: `Created via EduCore AI for Std ${cls.standard}-${cls.division}.`,
    });
    return {
      text: `Published assignment **"${title}"** (${subj.name}) for **Std ${cls.standard}-${cls.division}**, due **${due_date}**.`,
      actions: [{ label: 'Open Assessments', primary: true, run: () => ctx.navigate('assessments') }],
    };
  }

  // 12. Record Fee Payment
  if (/\b(record|pay|settle|collect)\b.*\b(payment|fee|invoice|inv-)/i.test(lower)) {
    const invM = text.match(/\b(INV-\d{2}-\d+)\b/i);
    if (!invM) {
      const over = await apiGet('/api/fees/invoices', { ...filters, status: 'Overdue' });
      const top = over.slice(0, 4);
      return {
        text: 'Specify an invoice number to record payment, e.g. **"Record payment for INV-26-5001"**. Here are top overdue invoices:',
        html: top.length ? `<div class="ai-list-cards">${top.map((i) => `<div class="ai-row"><span><strong>${esc(i.invoice_no)}</strong> · ${esc(i.student_name)}</span><span style="color:var(--danger);font-weight:700;">${fmtMoneyFull(i.balance)}</span></div>`).join('')}</div>` : '',
        chips: top.slice(0, 2).map((i) => `Record payment for ${i.invoice_no}`),
      };
    }
    const invNo = invM[1].toUpperCase();
    const list = await apiGet('/api/fees/invoices', { ...filters, search: invNo });
    const inv = list.find((i) => i.invoice_no.toUpperCase() === invNo);
    if (!inv) return { text: `Invoice **${invNo}** was not found in the active session.` };
    if (inv.balance <= 0) return { text: `Invoice **${invNo}** (${inv.student_name}) is already fully **Paid**.` };
    const amtM = text.match(/(?:amount|rs\.?|₹)\s*(\d+)/i);
    const amount = amtM ? Math.min(Number(amtM[1]), inv.balance) : inv.balance;
    const method = /\bcash\b/i.test(text) ? 'Cash' : /\bcard\b/i.test(text) ? 'Card' : /\bbank\b/i.test(text) ? 'Bank Transfer' : 'UPI';
    const res = await apiSend('POST', '/api/fees/payments', { invoice_id: inv.id, amount, method, remarks: 'Recorded via EduCore AI' });
    if (ctx.state.route === 'fees' || ctx.state.route === 'overview') ctx.refresh();
    return {
      text: `Payment recorded for **${inv.student_name}** (**${invNo}**).`,
      html: buildMiniStats([
        ['Receipt', res.receipt_no || 'Generated'],
        ['Paid', fmtMoneyFull(amount)],
        ['Status', res.new_status || 'Paid'],
      ]),
      actions: [
        { label: 'Open Student Fees', primary: true, run: () => ctx.openStudentProfile(inv.student_id, ctx) },
        { label: 'Open Finance', run: () => ctx.navigate('fees') },
      ],
    };
  }

  // 13. Open Report Card for a Student
  if (/\breport card\b/.test(lower)) {
    const q = text.replace(/^.*?\breport card\b(?:\s+for|\s+of)?/i, '').trim();
    if (!q) {
      ctx.navigate('academics');
      return { text: 'Opened **Academics & Grades** — select any student to print their report card.' };
    }
    const res = await apiGet('/api/search', { q, ...filters, entity: 'students', limit: 3 });
    if (!res.students.length) return { text: `No student found matching **"${q}"**.` };
    const st = res.students[0];
    ctx.navigate('academics', { reportCardStudentId: st.id });
    return {
      text: `Opened the printable **Report Card** for **${st.full_name}** (Std ${st.standard}-${st.division}).`,
      actions: [{ label: 'Open 360° Profile', run: () => ctx.openStudentProfile(st.id, ctx) }],
    };
  }

  // 14. Overdue / Pending Fees / Fee Summary
  if (/\b(overdue|pending fee|unpaid|fee summary|fees summary|how much fee|collection rate|budget)\b/.test(lower)) {
    const sum = await apiGet('/api/fees/summary', filters);
    const t = sum.totals;
    const isOver = /overdue/.test(lower);
    const invs = isOver ? (await apiGet('/api/fees/invoices', { ...filters, status: 'Overdue' })).slice(0, 5) : [];
    return {
      text: isOver
        ? `Found **${t.overdue_count} overdue invoices** totaling **${fmtMoney(t.total_pending)}** pending across the selected scope:`
        : `Here is the live **Finance & Budget** summary:`,
      html: buildMiniStats([
        ['Billed', fmtMoney(t.total_due)],
        ['Collected', fmtMoney(t.total_paid)],
        ['Rate', fmtPct(t.collection_rate)],
        ['Overdue', String(t.overdue_count)],
      ]) + (invs.length ? `<div class="ai-list-cards">${invs.map((i) => `<div class="ai-row"><span><strong>${esc(i.invoice_no)}</strong> · ${esc(i.student_name)} (Std ${i.standard}-${esc(i.division)})</span><strong style="color:var(--danger)">${fmtMoneyFull(i.balance)}</strong></div>`).join('')}</div>` : ''),
      actions: [
        { label: 'Open Finance & Budget', primary: true, run: () => ctx.navigate('fees') },
        ...(invs[0] ? [{ label: `Pay ${invs[0].invoice_no}`, run: () => submitFromAssistant(`Record payment for ${invs[0].invoice_no}`) }] : []),
      ],
    };
  }

  // 15. Top Students / At-Risk Watchlist
  if (/\b(top student|top performer|best student|highest score|ranker)\b/.test(lower)) {
    const dash = await apiGet('/api/dashboard', filters);
    const actions = dash.top_students.slice(0, 3).map((s) => ({ label: s.full_name, run: () => ctx.openStudentProfile(s.id, ctx) }));
    return {
      text: 'Top performing students in the current scope:',
      html: `<div class="ai-list-cards">${dash.top_students.slice(0, 6).map((s, i) => `
        <div class="ai-row"><span>#${i + 1} <strong>${esc(s.full_name)}</strong> · Std ${s.standard}-${esc(s.division)}</span><strong style="color:var(--success)">${fmtPct(s.avg_pct)}</strong></div>
      `).join('')}</div>`,
      actions,
    };
  }

  if (/\b(at[- ]?risk|watchlist|struggling|failing|weak student|needs attention|low score)\b/.test(lower)) {
    const dash = await apiGet('/api/dashboard', filters);
    const rows = dash.at_risk_students;
    return {
      text: rows.length ? `**${rows.length} students** are flagged on the Early Intervention Watchlist:` : 'No students are currently flagged as at-risk.',
      html: rows.length ? `<div class="ai-list-cards">${rows.slice(0, 6).map((s) => `
        <div class="ai-row"><span><strong>${esc(s.full_name)}</strong> · Std ${s.standard}-${esc(s.division)}</span><strong style="color:var(--danger)">${fmtPct(s.avg_pct)} · ${fmtPct(s.attendance_pct)} att.</strong></div>
      `).join('')}</div>` : '',
      actions: [
        { label: 'View Attendance', primary: true, run: () => ctx.navigate('attendance') },
        ...(rows[0] ? [{ label: `Open ${rows[0].full_name}`, run: () => ctx.openStudentProfile(rows[0].id, ctx) }] : []),
      ],
    };
  }

  // 16. Low Attendance Watchlist
  if (/\b(low attendance|absent a lot|chronic absen|attendance summary)\b/.test(lower)) {
    const att = await apiGet('/api/attendance/summary', filters);
    const low = att.low_attendance || [];
    return {
      text: `Teacher attendance averages **${fmtPct(att.teacher_summary?.pct)}**. **${low.length} students** are below 80% attendance:`,
      html: low.length ? `<div class="ai-list-cards">${low.slice(0, 5).map((s) => `<div class="ai-row"><span><strong>${esc(s.full_name)}</strong> · Std ${s.standard}-${esc(s.division)}</span><strong style="color:var(--danger)">${fmtPct(s.pct)}</strong></div>`).join('')}</div>` : '',
      actions: [{ label: 'Open Attendance', primary: true, run: () => ctx.navigate('attendance') }],
    };
  }

  // 17. Standard Performance / Best Standard / Insights / Summary / KPIs
  if (/\b(which standard|best standard|worst standard|lowest standard|gpa|correlation|insight|summary|dashboard|kpi|how many student|total student|school stat|overview)\b/.test(lower) && !/\b(go to|open)\b/.test(lower)) {
    const [dash, insights] = await Promise.all([
      apiGet('/api/dashboard', filters),
      apiGet('/api/reports/insights', filters),
    ]);
    const k = dash.kpis;
    const sorted = [...dash.std_performance].sort((a, b) => (b.avg_pct || 0) - (a.avg_pct || 0));
    const best = sorted[0];
    const low = sorted[sorted.length - 1];
    return {
      text: `Live summary — **${fmtNum(k.total_students)} students**, **${fmtNum(k.total_teachers)} teachers**, mean **${pctToGpa4(k.avg_percentage)} GPA (${fmtPct(k.avg_percentage)})**.` +
        (best && low ? `\nTop cohort: **Standard ${best.standard}** (${fmtPct(best.avg_pct)}) · Priority cohort: **Standard ${low.standard}** (${fmtPct(low.avg_pct)}).` : ''),
      html: buildMiniStats([
        ['Students', fmtNum(k.total_students)],
        ['Mean GPA', `${pctToGpa4(k.avg_percentage)} / 4.0`],
        ['Attendance', fmtPct(k.student_attendance_pct)],
        ['Fee Rate', fmtPct(k.fee_collection_rate)],
      ]) + (insights.insights?.length ? `<div class="ai-list-cards">${insights.insights.slice(0, 3).map((i) => `<div class="ai-row" style="flex-direction:column;align-items:flex-start;gap:2px;"><strong>${esc(i.title)}</strong><span class="cell-sub">${esc(i.summary)}</span></div>`).join('')}</div>` : ''),
      actions: [
        { label: 'GPA & Analytics', primary: true, run: () => ctx.navigate('analytics') },
        { label: 'Reports & Insights', run: () => ctx.navigate('reports') },
      ],
    };
  }

  // 18. Navigation ("go to X", "open X", "show X page")
  if (/^(go to|open|navigate to|take me to|show me)\b/.test(lower)) {
    const route = findMatchingRoute(lower);
    if (route && !/\b(search|find|who)\b/.test(lower)) {
      ctx.navigate(route.route);
      return { text: `Navigated to **${route.label}**.` };
    }
  }

  // 19. Search / Find / Lookup
  if (/\b(search|find|lookup|who is|who teaches|show student|show teacher|show class)\b/.test(lower) || /\b(std|standard)\s*(10|[1-9])\b/.test(lower)) {
    const qClean = text
      .replace(/^(?:please\s+)?(?:search|find|lookup|who is|who teaches|show(?: me)?)\s+(?:for\s+)?(?:student|teacher|class|subject)?\s*/i, '')
      .replace(/[?]+$/, '')
      .trim();
    const res = await apiGet('/api/search', { q: qClean, ...filters, limit: 6 });
    const actions = [];
    let html = '';
    if (res.students?.length) {
      html += `<div class="ai-sub">Students (${res.counts.students})</div><div class="ai-list-cards">${res.students.slice(0, 4).map((s) => `<div class="ai-row"><span><strong>${esc(s.full_name)}</strong> · Std ${s.standard}-${esc(s.division)} #${s.roll_number}</span><span>${s.avg_percentage != null ? fmtPct(s.avg_percentage) : '—'}</span></div>`).join('')}</div>`;
      res.students.slice(0, 2).forEach((s) => actions.push({ label: `Open ${s.full_name}`, primary: actions.length === 0, run: () => ctx.openStudentProfile(s.id, ctx) }));
    }
    if (res.teachers?.length) {
      html += `<div class="ai-sub">Teachers (${res.counts.teachers})</div><div class="ai-list-cards">${res.teachers.slice(0, 3).map((t) => `<div class="ai-row"><span><strong>${esc(t.full_name)}</strong> · ${esc(t.subjects || t.department)}</span><span>${esc(t.qualification)}</span></div>`).join('')}</div>`;
      actions.push({ label: `Open ${res.teachers[0].full_name}`, run: () => ctx.openTeacherProfile(res.teachers[0].id, ctx) });
    }
    if (res.classes?.length) {
      html += `<div class="ai-sub">Classes (${res.counts.classes})</div><div class="ai-list-cards">${res.classes.slice(0, 3).map((c) => `<div class="ai-row"><span><strong>Std ${c.standard}-${esc(c.division)}</strong> · ${esc(c.school_name)}</span><span>${c.student_count} students</span></div>`).join('')}</div>`;
      actions.push({ label: `Open Std ${res.classes[0].standard}-${res.classes[0].division}`, run: () => ctx.openClassDetail(res.classes[0].id, ctx) });
    }
    actions.push({ label: 'View All in Search', run: () => ctx.navigate('search', { searchParams: { q: qClean, entity: 'all' } }) });
    if (res.counts.total === 0) {
      return { text: `No records matched **"${qClean}"**. Try searching by name, admission number, subject, or "std 10-A".`, chips: ['Show std 10-A', 'Who teaches Mathematics?', 'Show overdue fees'] };
    }
    return { text: `Found **${fmtNum(res.counts.total)}** matching records for **"${qClean}"**:`, html, actions: actions.slice(0, 4) };
  }

  // 20. Optional Server LLM Q&A (only when GEMINI_API_KEY is configured)
  try {
    const llm = await apiSend('POST', '/api/assistant', { message: text, ...filters });
    if (llm?.reply) {
      return { text: llm.reply };
    }
  } catch { /* fall through gracefully */ }

  // 21. Smart Fallback — run Global Search directly so every single message is useful!
  const fallbackRoute = findMatchingRoute(lower);
  if (fallbackRoute) {
    ctx.navigate(fallbackRoute.route);
    return { text: `Opened **${fallbackRoute.label}**. Try asking me to create, mark, filter, or summarize anything in this module.` };
  }
  const sRes = await apiGet('/api/search', { q: text, ...filters, limit: 5 });
  if (sRes.counts?.total > 0) {
    return {
      text: `I searched the database for **"${text}"** and found **${sRes.counts.total}** matches.`,
      actions: [
        { label: 'View All Results', primary: true, run: () => ctx.navigate('search', { searchParams: { q: text, entity: 'all' } }) },
        ...(sRes.students[0] ? [{ label: `Open ${sRes.students[0].full_name}`, run: () => ctx.openStudentProfile(sRes.students[0].id, ctx) }] : []),
      ],
    };
  }
  return {
    text: 'I can perform that task — try phrasing it directly, for example:',
    chips: QUICK_PROMPTS.slice(0, 5),
  };
}

// ---------- UI CONTROLLER ----------
let activeCtx = null;
let messages = [];
let actionCallbacks = [];

function loadHistory() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(raw) && raw.length) return raw;
  } catch {}
  return [
    {
      role: 'assistant',
      text: 'Hi! I am **EduCore AI**. Write any task in plain English — add students/teachers, mark attendance, create assignments, record fee payments, open report cards, switch dark mode, export CSVs, or ask for analytics.',
      chips: QUICK_PROMPTS.slice(0, 5),
    },
  ];
}

function saveHistory() {
  try {
    const slim = messages.slice(-24).map((m) => ({ role: m.role, text: m.text, html: m.html || '', chips: m.chips || [] }));
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {}
}

function renderMessages() {
  const list = document.getElementById('aiChatMessages');
  if (!list) return;
  actionCallbacks = [];

  list.innerHTML = messages.map((m) => {
    const isUser = m.role === 'user';
    let actionsHtml = '';
    if (m.actions?.length) {
      actionsHtml = `<div class="ai-actions">${m.actions.map((a) => {
        const id = actionCallbacks.length;
        actionCallbacks.push(a.run);
        return `<button type="button" class="btn btn-xs ${a.primary ? 'btn-primary' : 'btn-secondary'}" data-ai-cb="${id}">${esc(a.label)}</button>`;
      }).join('')}</div>`;
    }
    const chipsHtml = m.chips?.length
      ? `<div class="ai-chips">${m.chips.map((c) => `<button type="button" class="quick-chip" data-ai-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
      : '';
    return `
      <div class="ai-msg ${isUser ? 'user' : 'bot'}">
        <div class="ai-bubble">
          <div>${formatSimpleLines(m.text)}</div>
          ${m.html || ''}
          ${actionsHtml}
          ${chipsHtml}
        </div>
      </div>`;
  }).join('');

  list.querySelectorAll('[data-ai-cb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fn = actionCallbacks[Number(btn.dataset.aiCb)];
      if (fn) fn();
    });
  });
  list.querySelectorAll('[data-ai-chip]').forEach((btn) => {
    btn.addEventListener('click', () => submitFromAssistant(btn.dataset.aiChip));
  });
  list.scrollTop = list.scrollHeight;
}

export function openAssistant() {
  document.getElementById('aiBackdrop')?.classList.remove('hidden');
  document.getElementById('aiPanel')?.classList.add('open');
  setTimeout(() => document.getElementById('aiInput')?.focus(), 80);
}

export function closeAssistant() {
  document.getElementById('aiBackdrop')?.classList.add('hidden');
  document.getElementById('aiPanel')?.classList.remove('open');
}

export async function submitFromAssistant(overrideText) {
  const input = document.getElementById('aiInput');
  const text = (overrideText !== undefined ? overrideText : (input?.value || '')).trim();
  if (!text || !activeCtx) return;
  if (input && overrideText === undefined) {
    input.value = '';
    input.style.height = 'auto';
  }
  openAssistant();
  messages.push({ role: 'user', text });
  renderMessages();

  const list = document.getElementById('aiChatMessages');
  const typing = document.createElement('div');
  typing.className = 'ai-msg bot';
  typing.id = 'aiTyping';
  typing.innerHTML = `<div class="ai-bubble ai-typing"><span></span><span></span><span></span></div>`;
  list?.appendChild(typing);
  if (list) list.scrollTop = list.scrollHeight;

  try {
    const reply = await executeCommand(text, activeCtx);
    document.getElementById('aiTyping')?.remove();
    messages.push({ role: 'assistant', ...reply });
    saveHistory();
    renderMessages();
  } catch (err) {
    document.getElementById('aiTyping')?.remove();
    messages.push({ role: 'assistant', text: `Couldn't complete that task: **${err.message}**` });
    renderMessages();
    toast(err.message, 'error');
  }
}

export function initAssistant(ctx) {
  activeCtx = ctx;
  messages = loadHistory();

  if (!document.getElementById('aiFabBtn')) {
    const ui = document.createElement('div');
    ui.innerHTML = `
      <button type="button" class="ai-fab no-print" id="aiFabBtn" aria-label="Open EduCore AI Assistant" title="Ask EduCore AI (Ctrl+J)">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.8L19 9.6l-4.2 3.2 1.3 5.2L12 15.2 7.9 18l1.3-5.2L5 9.6l5.2-1.8L12 3z"/></svg>
        <span>Ask AI</span>
      </button>

      <div class="ai-backdrop hidden no-print" id="aiBackdrop"></div>
      <aside class="ai-panel no-print" id="aiPanel" role="dialog" aria-modal="false" aria-label="EduCore AI Assistant">
        <div class="ai-header">
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="ai-logo" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3l1.8 4.8L19 9.6l-4.2 3.2 1.3 5.2L12 15.2 7.9 18l1.3-5.2L5 9.6l5.2-1.8L12 3z"/></svg>
            </div>
            <div>
              <div style="font-size:14px;font-weight:700;color:var(--text-primary);line-height:1.2;">EduCore AI Assistant</div>
              <div style="font-size:11px;color:var(--text-muted);display:flex;align-items:center;gap:5px;"><span class="dot-live" style="width:6px;height:6px;box-shadow:none;"></span>Ready to run tasks · Ctrl J</div>
            </div>
          </div>
          <div style="display:flex;gap:4px;">
            <button type="button" class="icon-btn" id="aiClearBtn" title="Clear chat" aria-label="Clear chat">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
            </button>
            <button type="button" class="icon-btn" id="aiCloseBtn" title="Close" aria-label="Close AI Assistant">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </div>

        <div class="ai-messages" id="aiChatMessages"></div>

        <form class="ai-composer" id="aiForm">
          <textarea id="aiInput" rows="1" placeholder="Write any task… e.g. Mark std 10-A present today"></textarea>
          <button type="submit" class="btn btn-primary ai-send-btn" aria-label="Send message">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
          </button>
        </form>
      </aside>
    `;
    document.body.appendChild(ui);
  }

  document.getElementById('aiFabBtn')?.addEventListener('click', openAssistant);
  document.getElementById('aiTopBtn')?.addEventListener('click', openAssistant);
  document.getElementById('aiCloseBtn')?.addEventListener('click', closeAssistant);
  document.getElementById('aiBackdrop')?.addEventListener('click', closeAssistant);
  document.getElementById('aiClearBtn')?.addEventListener('click', () => {
    messages = [{ role: 'assistant', text: 'Chat cleared. What task would you like me to perform?', chips: QUICK_PROMPTS.slice(0, 5) }];
    saveHistory();
    renderMessages();
  });

  const input = document.getElementById('aiInput');
  input?.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 110)}px`;
  });
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitFromAssistant();
    }
  });
  document.getElementById('aiForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    submitFromAssistant();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
      e.preventDefault();
      const open = document.getElementById('aiPanel')?.classList.contains('open');
      if (open) closeAssistant(); else openAssistant();
    } else if (e.key === 'Escape') {
      closeAssistant();
    }
  });

  renderMessages();
}
