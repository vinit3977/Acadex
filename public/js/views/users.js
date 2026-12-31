import { apiGet, apiSend, esc, statusBadge, avatarHtml, openModal, closeModal, toast, debounce } from '../api.js';

const ROLES = ['Superintendent', 'Admin', 'Principal', 'Finance Officer', 'Counselor', 'Teacher'];
const viewState = { search: '', role: '', status: '' };

export async function renderUsersView(container, ctx) {
  const meta = ctx.state.meta;
  const users = await apiGet('/api/users', viewState);
  const activeCnt = users.filter((u) => u.status === 'Active').length;
  const invitedCnt = users.filter((u) => u.status === 'Invited').length;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">User Management</h1>
        <p class="page-subtitle">Manage platform accounts, role assignments, school scope, and access status</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" id="usrAddBtn">+ Invite User</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Total Accounts</div><div class="kpi-value">${users.length}</div><div class="kpi-foot">Across ${ROLES.length} RBAC roles</div></div>
      <div class="kpi-card"><div class="kpi-label">Active Users</div><div class="kpi-value" style="color:var(--success)">${activeCnt}</div><div class="kpi-foot">Verified access</div></div>
      <div class="kpi-card"><div class="kpi-label">Pending Invites</div><div class="kpi-value" style="color:var(--warning)">${invitedCnt}</div><div class="kpi-foot">Awaiting onboarding</div></div>
    </div>

    <div class="filter-bar">
      <div class="field grow"><label>Search</label><input id="usrSearch" type="text" placeholder="Name, email, department…" value="${esc(viewState.search)}" /></div>
      <div class="field"><label>Role</label><select id="usrRole"><option value="">All Roles</option>${ROLES.map((r) => `<option ${viewState.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="field"><label>Status</label><select id="usrStatus"><option value="">All</option><option ${viewState.status === 'Active' ? 'selected' : ''}>Active</option><option ${viewState.status === 'Invited' ? 'selected' : ''}>Invited</option><option ${viewState.status === 'Inactive' ? 'selected' : ''}>Inactive</option></select></div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>User</th><th>Role</th><th>Department</th><th>School Scope</th><th>Last Active</th><th>Status</th><th class="num">Actions</th></tr></thead>
          <tbody>
            ${users.length ? users.map((u) => `
              <tr>
                <td><div class="person-cell">${avatarHtml(u.full_name)}<div><div class="cell-primary">${esc(u.full_name)}</div><div class="cell-sub">${esc(u.email)}</div></div></div></td>
                <td><span class="badge badge-primary">${esc(u.role)}</span></td>
                <td>${esc(u.department || '—')}</td>
                <td>${esc(u.school_name || 'All District Schools')}</td>
                <td class="num cell-sub">${esc((u.last_active || '').slice(0, 16))}</td>
                <td>${statusBadge(u.status)}</td>
                <td class="num">
                  <button class="btn btn-secondary btn-xs" data-toggle-uid="${u.id}" data-cur-status="${u.status}">${u.status === 'Active' ? 'Disable' : 'Activate'}</button>
                  <button class="btn btn-danger-ghost btn-xs" data-del-uid="${u.id}">Remove</button>
                </td>
              </tr>`).join('') : '<tr><td colspan="7" class="center" style="padding:24px;">No users match filters.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const inp = container.querySelector('#usrSearch');
  inp.addEventListener('input', debounce(async () => {
    viewState.search = inp.value;
    const pos = inp.selectionStart;
    await renderUsersView(container, ctx);
    const next = container.querySelector('#usrSearch');
    if (next) { next.focus(); next.setSelectionRange(pos, pos); }
  }, 240));
  container.querySelector('#usrRole').addEventListener('change', (e) => { viewState.role = e.target.value; renderUsersView(container, ctx); });
  container.querySelector('#usrStatus').addEventListener('change', (e) => { viewState.status = e.target.value; renderUsersView(container, ctx); });

  container.querySelectorAll('[data-toggle-uid]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextStatus = btn.dataset.curStatus === 'Active' ? 'Inactive' : 'Active';
      try {
        await apiSend('PATCH', `/api/users/${btn.dataset.toggleUid}`, { status: nextStatus });
        toast(`User status updated to ${nextStatus}`, 'success');
        renderUsersView(container, ctx);
      } catch (err) { toast(err.message, 'error'); }
    });
  });
  container.querySelectorAll('[data-del-uid]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Remove this user account?')) return;
      try {
        await apiSend('DELETE', `/api/users/${btn.dataset.delUid}`);
        toast('User removed', 'success');
        renderUsersView(container, ctx);
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelector('#usrAddBtn').addEventListener('click', () => {
    openModal('Invite Platform User', `
      <form id="inviteUserForm">
        <div class="form-grid">
          <div class="field full"><label>Full Name *</label><input name="full_name" required placeholder="e.g. Dr. Rachel Lin" /></div>
          <div class="field full"><label>Email *</label><input type="email" name="email" required placeholder="name@educore.edu" /></div>
          <div class="field"><label>Role *</label><select name="role">${ROLES.map((r) => `<option>${r}</option>`).join('')}</select></div>
          <div class="field"><label>Department</label><input name="department" placeholder="e.g. Student Success" /></div>
          <div class="field full"><label>School Scope</label><select name="school_id"><option value="">All District Schools</option>${meta.schools.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="cUsrBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Send Invite &amp; Create Account</button>
        </div>
      </form>
    `);
    document.getElementById('cUsrBtn')?.addEventListener('click', closeModal);
    document.getElementById('inviteUserForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiSend('POST', '/api/users', Object.fromEntries(new FormData(e.target).entries()));
        closeModal();
        toast('User account created & invited', 'success');
        renderUsersView(container, ctx);
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}
