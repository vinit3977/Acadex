import { apiGet, apiSend, esc, fmtMoney, fmtMoneyFull, fmtPct, statusBadge, openModal, closeModal, toast, downloadExport, debounce } from '../api.js';
import { renderBarChart, renderDonutChart } from '../charts.js';

let activeTab = 'overview';

export async function renderFeesView(container, ctx) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Fees &amp; Financial Records</h1>
        <p class="page-subtitle">Fee structures, term invoices, pending dues, payment collection, and transaction history</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="feeExportBtn">Export Invoices CSV</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${activeTab === 'overview' ? 'active' : ''}" data-fee-tab="overview">Financial Overview</button>
      <button class="tab-btn ${activeTab === 'invoices' ? 'active' : ''}" data-fee-tab="invoices">Invoices &amp; Pending Fees</button>
      <button class="tab-btn ${activeTab === 'payments' ? 'active' : ''}" data-fee-tab="payments">Transaction History</button>
      <button class="tab-btn ${activeTab === 'structures' ? 'active' : ''}" data-fee-tab="structures">Fee Structures (Std 1–10)</button>
    </div>

    <div id="feeBody"></div>
  `;

  container.querySelector('#feeExportBtn').addEventListener('click', () => downloadExport('fees', ctx.getGlobalFilters()));
  container.querySelectorAll('[data-fee-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTab = b.dataset.feeTab;
      renderFeesView(container, ctx);
    });
  });

  const body = container.querySelector('#feeBody');
  if (activeTab === 'overview') await renderOverviewTab(body, ctx);
  else if (activeTab === 'invoices') await renderInvoicesTab(body, ctx);
  else if (activeTab === 'payments') await renderPaymentsTab(body, ctx);
  else await renderStructuresTab(body, ctx);
}

async function renderOverviewTab(body, ctx) {
  const data = await apiGet('/api/fees/summary', ctx.getGlobalFilters());
  const t = data.totals;

  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Total Billed</div><div class="kpi-value">${fmtMoney(t.total_due)}</div><div class="kpi-foot">${t.total_invoices} invoices generated</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Collected</div><div class="kpi-value" style="color:var(--success)">${fmtMoney(t.total_paid)}</div><div class="kpi-foot"><strong>${fmtPct(t.collection_rate)}</strong> collection rate</div></div>
      <div class="kpi-card"><div class="kpi-label">Pending Balance</div><div class="kpi-value" style="color:var(--warning)">${fmtMoney(t.total_pending)}</div><div class="kpi-foot">${t.partial_count} partial · ${t.pending_count} pending</div></div>
      <div class="kpi-card"><div class="kpi-label">Overdue Invoices</div><div class="kpi-value" style="color:var(--danger)">${t.overdue_count}</div><div class="kpi-foot">Past term due date</div></div>
    </div>

    <div class="grid-8-4">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Fee Collection by Standard (Std 1–10)</h3></div>
        <div class="card-pad"><div class="chart-box" id="feeStdChart"></div></div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Payment Methods</h3></div>
        <div class="card-pad"><div class="chart-box" id="feeMethodChart"></div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">Monthly Fee Collections</h3></div>
      <div class="card-pad"><div class="chart-box" id="feeMonthChart"></div></div>
    </div>
  `;

  renderBarChart(body.querySelector('#feeStdChart'), {
    labels: data.by_standard.map((s) => `S${s.standard}`),
    series: [
      { name: 'Collected', color: '#10b981', values: data.by_standard.map((s) => Math.round(s.amount_paid / 1000)) },
      { name: 'Pending', color: '#f59e0b', values: data.by_standard.map((s) => Math.round(s.balance / 1000)) },
    ],
    height: 245,
    yMin: 0,
    yMax: Math.max(...data.by_standard.map((s) => Math.round(s.amount_due / 1000)), 100),
    unit: 'k',
    formatVal: (v) => `₹${v}k`,
  });

  const mColors = ['#4f46e5', '#0284c7', '#10b981', '#d97706', '#7c3aed'];
  renderDonutChart(
    body.querySelector('#feeMethodChart'),
    data.by_method.map((m, i) => ({ label: m.method, value: m.total, color: mColors[i % mColors.length] })),
    { centerValue: fmtPct(t.collection_rate), centerLabel: 'Collected', size: 170 }
  );

  renderBarChart(body.querySelector('#feeMonthChart'), {
    labels: data.by_month.map((m) => m.month),
    series: [{ name: 'Collected (₹)', color: '#4f46e5', values: data.by_month.map((m) => Math.round(m.total / 1000)) }],
    height: 215,
    yMin: 0,
    yMax: Math.max(...data.by_month.map((m) => Math.round(m.total / 1000)), 100),
    unit: 'k',
    formatVal: (v) => `₹${v}k`,
  });
}

async function renderInvoicesTab(body, ctx) {
  const meta = ctx.state.meta;
  body.innerHTML = `
    <div class="filter-bar">
      <div class="field grow"><label>Search</label><input type="text" id="invSearch" placeholder="Invoice no, student name, adm no…" /></div>
      <div class="field"><label>Standard</label><select id="invStd"><option value="">All (1–10)</option>${meta.standards.map((n) => `<option value="${n}">Std ${n}</option>`).join('')}</select></div>
      <div class="field"><label>Term</label><select id="invTerm"><option value="">All Terms</option><option>Term 1</option><option>Term 2</option><option>Term 3</option></select></div>
      <div class="field"><label>Status</label><select id="invStatus"><option value="">All</option><option>Overdue</option><option>Pending</option><option>Partial</option><option>Paid</option></select></div>
    </div>
    <div class="card"><div id="invTable"><div class="loading-state"><div class="spinner"></div></div></div></div>
  `;

  async function loadInvoices() {
    const rows = await apiGet('/api/fees/invoices', {
      ...ctx.getGlobalFilters(),
      search: body.querySelector('#invSearch').value.trim(),
      standard: body.querySelector('#invStd').value,
      term: body.querySelector('#invTerm').value,
      status: body.querySelector('#invStatus').value,
    });
    const wrap = body.querySelector('#invTable');
    wrap.innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>Invoice</th><th>Student</th><th>Class</th><th>Term</th><th>Due Date</th><th class="num">Due</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.length ? rows.map((inv) => `
          <tr>
            <td class="num cell-primary">${esc(inv.invoice_no)}</td>
            <td class="clickable" data-sid="${inv.student_id}"><div class="cell-primary">${esc(inv.student_name)}</div><div class="cell-sub">${esc(inv.admission_no)}</div></td>
            <td>Std ${inv.standard}-${esc(inv.division)}</td>
            <td>${esc(inv.term)}</td>
            <td class="num">${esc(inv.due_date)}</td>
            <td class="num">${fmtMoneyFull(inv.amount_due)}</td>
            <td class="num">${fmtMoneyFull(inv.amount_paid)}</td>
            <td class="num"><strong>${fmtMoneyFull(inv.balance)}</strong></td>
            <td>${statusBadge(inv.status)}</td>
            <td>${inv.balance > 0 ? `<button class="btn btn-primary btn-xs" data-pay-inv='${esc(JSON.stringify({ id: inv.id, invoice_no: inv.invoice_no, student_name: inv.student_name, term: inv.term, balance: inv.balance }))}'>Record Payment</button>` : ''}</td>
          </tr>`).join('') : '<tr><td colspan="10" class="center" style="padding:24px;">No invoices match filters.</td></tr>'}</tbody>
      </table></div>
    `;
    wrap.querySelectorAll('[data-sid]').forEach((el) => el.addEventListener('click', () => ctx.openStudentProfile(Number(el.dataset.sid), ctx)));
    wrap.querySelectorAll('[data-pay-inv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inv = JSON.parse(btn.dataset.payInv);
        openModal(`Record Fee Payment — ${inv.invoice_no}`, `
          <form id="payForm">
            <div class="profile-kv-grid" style="grid-template-columns:1fr 1fr;">
              <div class="profile-kv"><div class="k">Student</div><div class="v">${esc(inv.student_name)}</div></div>
              <div class="profile-kv"><div class="k">Pending Balance (${esc(inv.term)})</div><div class="v" style="color:var(--danger)">${fmtMoneyFull(inv.balance)}</div></div>
            </div>
            <div class="form-grid">
              <div class="field"><label>Amount (₹) *</label><input type="number" name="amount" min="1" max="${inv.balance}" value="${inv.balance}" required /></div>
              <div class="field"><label>Payment Date *</label><input type="date" name="payment_date" value="2026-12-30" required /></div>
              <div class="field"><label>Method</label><select name="method"><option>UPI</option><option>Bank Transfer</option><option>Card</option><option>Cash</option><option>Cheque</option></select></div>
              <div class="field"><label>Reference No</label><input name="reference_no" placeholder="Optional UTR / txn ID" /></div>
              <div class="field full"><label>Remarks</label><input name="remarks" placeholder="Fee settlement note" /></div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" id="cPayBtn">Cancel</button>
              <button type="submit" class="btn btn-success">Confirm Payment &amp; Generate Receipt</button>
            </div>
          </form>
        `);
        document.getElementById('cPayBtn')?.addEventListener('click', closeModal);
        document.getElementById('payForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const payload = Object.fromEntries(new FormData(e.target).entries());
          payload.invoice_id = inv.id;
          try {
            const res = await apiSend('POST', '/api/fees/payments', payload);
            closeModal();
            toast(`Payment recorded! Receipt #${res.receipt_no} (${res.new_status})`, 'success');
            loadInvoices();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    });
  }

  ['#invStd', '#invTerm', '#invStatus'].forEach((s) => body.querySelector(s).addEventListener('change', loadInvoices));
  body.querySelector('#invSearch').addEventListener('input', debounce(loadInvoices, 220));
  await loadInvoices();
}

async function renderPaymentsTab(body, ctx) {
  body.innerHTML = `
    <div class="filter-bar">
      <div class="field grow"><label>Search</label><input type="text" id="paySearch" placeholder="Receipt no, invoice no, student name…" /></div>
      <div class="field"><label>Method</label><select id="payMethod"><option value="">All Methods</option><option>UPI</option><option>Bank Transfer</option><option>Card</option><option>Cash</option><option>Cheque</option></select></div>
    </div>
    <div class="card"><div id="payTable"><div class="loading-state"><div class="spinner"></div></div></div></div>
  `;

  async function loadPayments() {
    const rows = await apiGet('/api/fees/payments', {
      ...ctx.getGlobalFilters(),
      search: body.querySelector('#paySearch').value.trim(),
      method: body.querySelector('#payMethod').value,
    });
    body.querySelector('#payTable').innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>Receipt No</th><th>Invoice</th><th>Student</th><th>Class</th><th>Term</th><th>Date</th><th>Method</th><th>Reference</th><th class="num">Amount</th></tr></thead>
        <tbody>${rows.length ? rows.map((p) => `
          <tr>
            <td class="num cell-primary">${esc(p.receipt_no)}</td>
            <td class="num">${esc(p.invoice_no)}</td>
            <td class="clickable" data-sid="${p.student_id}">${esc(p.student_name)}</td>
            <td>Std ${p.standard}-${esc(p.division)}</td>
            <td>${esc(p.term)}</td>
            <td class="num">${esc(p.payment_date)}</td>
            <td><span class="badge badge-neutral">${esc(p.method)}</span></td>
            <td class="num cell-sub">${esc(p.reference_no || '—')}</td>
            <td class="num"><strong style="color:var(--success)">${fmtMoneyFull(p.amount)}</strong></td>
          </tr>`).join('') : '<tr><td colspan="9" class="center" style="padding:24px;">No payments found.</td></tr>'}</tbody>
      </table></div>
    `;
    body.querySelectorAll('[data-sid]').forEach((el) => el.addEventListener('click', () => ctx.openStudentProfile(Number(el.dataset.sid), ctx)));
  }

  body.querySelector('#payMethod').addEventListener('change', loadPayments);
  body.querySelector('#paySearch').addEventListener('input', debounce(loadPayments, 220));
  await loadPayments();
}

async function renderStructuresTab(body, ctx) {
  const rows = await apiGet('/api/fees/structures', ctx.getGlobalFilters());
  body.innerHTML = `
    <div class="card">
      <div class="card-header"><h3 class="card-title">Annual Fee Structures (Standards 1 to 10)</h3></div>
      <div class="table-wrap"><table>
        <thead><tr><th>School</th><th>Session</th><th>Standard</th><th class="num">Tuition</th><th class="num">Lab</th><th class="num">Library</th><th class="num">Sports</th><th class="num">Transport</th><th class="num">Misc</th><th class="num">Annual Total</th></tr></thead>
        <tbody>${rows.map((r) => `
          <tr>
            <td class="cell-primary">${esc(r.school_name)}</td>
            <td>${esc(r.session_name)}</td>
            <td><strong>Std ${r.standard}</strong></td>
            <td class="num">${fmtMoneyFull(r.tuition_fee)}</td>
            <td class="num">${fmtMoneyFull(r.lab_fee)}</td>
            <td class="num">${fmtMoneyFull(r.library_fee)}</td>
            <td class="num">${fmtMoneyFull(r.sports_fee)}</td>
            <td class="num">${fmtMoneyFull(r.transport_fee)}</td>
            <td class="num">${fmtMoneyFull(r.misc_fee)}</td>
            <td class="num"><strong style="color:var(--primary)">${fmtMoneyFull(r.total_annual)}</strong></td>
          </tr>`).join('')}</tbody>
      </table></div>
    </div>
  `;
}
