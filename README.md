# EduCore — Analytical Data Management System (Standards 1–10)

A complete, zero-dependency, full-stack **Analytical Data Management System for the Education Sector** covering **Standards 1 to 10**, backed by a centralized **SQLite** database (`node:sqlite` + **FTS5** full-text search).

## Features

- **Centralized SQLite Database** (`data/edu_analytics.db`): Normalized schema covering schools, academic sessions, classes/divisions (Std 1–10), subjects, teachers, students, multi-year enrollments, exams, subject-wise marks, assignments & submissions, daily student & teacher attendance, fee structures, invoices, and payment receipts.
- **Comprehensive Global Search (`Ctrl+K`)**: Live grouped typeahead dropdown in the top bar plus a dedicated **Global Search & Data Explorer** supporting combined filters for academic year, standard, division, student name, roll number, teacher name, subject, and record type.
- **Class-wise & Standard-wise Analytics**: Std 1–10 grouped benchmarks, division comparisons, **Standard × Subject performance heatmap**, Year-over-Year trends (`2025-26` vs `2026-27`), **Attendance vs Academic Score scatter plot** with Pearson correlation, and school/gender/house breakdowns.
- **360° Student & Teacher Profiles**: Full admission/personal records, enrollment history across sessions, marks & exam trends, attendance logs, assignments, fee invoices & payment history.
- **Academic Records & Printable Report Cards**: Interactive marks entry editor, official printable Report Cards (`@media print`), assignment creation & submission grading.
- **Daily Attendance Management**: Fast bulk P/A/L/E attendance marking for students & teachers plus trend charts and `<80%` low-attendance watchlist.
- **Fees & Financial Management**: Fee structures (Std 1–10), invoice tracking (Paid/Partial/Pending/Overdue), live payment recording with instant receipt generation, and transaction history.
- **CSV Exports**: One-click CSV export for students, teachers, standard-wise analytics, and fee invoices.

## Quick Start

Requires **Node.js 22+** (uses built-in `node:sqlite`, no `npm install` needed).

```powershell
node server.js
```

Then open **http://localhost:3000** in your browser.

To reset and re-seed the database with fresh sample data:

```powershell
node db/seed.js --force
```

## Deploy on Render

This repo includes a `render.yaml` blueprint, `.node-version` (`22.14.0` for unflagged built-in `node:sqlite`), and a `/healthz` health check endpoint.

1. Push this folder to GitHub: `https://github.com/vinit3977/Acadex.git`
2. On [Render](https://render.com), click **New → Blueprint** (or **New → Web Service**) and select `vinit3977/Acadex`.
3. Render automatically reads `render.yaml` (`buildCommand: node --version`, `startCommand: node server.js`, `healthCheckPath: /healthz`, `NODE_VERSION=22.14.0`).
4. **Optional persistent storage:** On a paid Render plan, attach a Persistent Disk (e.g. `/var/data`) and set `DATA_DIR=/var/data` so SQLite changes persist across redeploys. On the free plan, the database auto-seeds cleanly on every startup.
