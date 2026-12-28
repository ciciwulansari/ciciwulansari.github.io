(() => {
  const api = HRISApi;
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const labels = {
    dashboard: 'Dashboard', karyawan: 'Direktori Karyawan', cuti: 'Cuti & Izin',
    SUPER_ADMIN: 'Super Admin', HR_ADMIN: 'Admin HR', EMPLOYEE: 'Karyawan',
    PENDING: 'Menunggu', APPROVED: 'Disetujui', REJECTED: 'Ditolak', CANCELLED: 'Dibatalkan',
    ACTIVE: 'Aktif', PROBATION: 'Masa percobaan', RESIGNED: 'Mengundurkan diri', TERMINATED: 'Diberhentikan'
  };
  const modes = { demo: 'Mode Demo', checking: 'Memeriksa API', online: 'Terhubung API', offline: 'API belum terhubung' };
  const account = { actor: null, page: '', revision: 0 };
  const view = { employees: [], branches: [], departments: [], positions: [], companies: [], requests: [],
    people: [], types: [], decision: null, editId: null };
  const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const numberFormat = new Intl.NumberFormat('id-ID');
  function smallDate(value) {
    const date = new Date(value + 'T00:00:00Z');
    return Number.isNaN(+date) ? '—' : dateFormat.format(date);
  }
  const text = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const empty = message => '<p class="empty">' + text(message) + '</p>';
  const initials = name => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const badge = status => '<span class="badge ' + text(status?.toLowerCase()) + '">' + text(labels[status] || status) + '</span>';
  const get = async (action, params) => (await api.get(action, params)).data;
  const list = table => get('list', { table });
  const has = (module, capability = 'can_read') => Boolean(account.actor?.permissions?.[module]?.[capability]);
  const byId = (rows, id) => rows.find(row => row.id === id);
  const person = id => byId(view.people, id)?.full_name ||
    (id === account.actor?.employee_id ? account.actor.name : id || '—');
  const typeName = id => byId(view.types, id)?.name || id;
  const dateRange = row => smallDate(row.start_date) + (row.start_date === row.end_date ? '' : ' – ' + smallDate(row.end_date));

  function inform(element, message, error = false) {
    element.textContent = message || '';
    element.hidden = !message;
    element.classList.toggle('error', error);
  }

  function showLogin(message) {
    account.actor = null;
    account.page = '';
    account.revision++;
    closeDrawer();
    for (const dialog of $$('dialog[open]')) dialog.close();
    for (const selector of ['#kpis', '#pending-leaves', '#expiring-contracts', '#employee-list', '#balance-list', '#leave-list']) {
      $(selector).replaceChildren();
    }
    for (const key of ['employees', 'branches', 'departments', 'positions', 'companies', 'requests', 'people', 'types']) {
      view[key] = [];
    }
    $('#account-name').textContent = '';
    $('#account-role').textContent = '';
    $('#avatar').textContent = '';
    $('#welcome-title').textContent = 'Dashboard';
    $('#employee-count').textContent = '';
    for (const selector of ['#employee-search', '#branch-filter', '#department-filter', '#leave-filter']) {
      $(selector).value = '';
    }
    $('#employee-form').reset();
    $('#leave-form').reset();
    $('#workspace').hidden = true;
    $('#login-view').hidden = false;
    inform($('#login-error'), message, true);
    inform($('#notice'), '');
    const live = Boolean(api.endpoint());
    $('#demo-roles').hidden = live;
    $('#live-login').hidden = !live;
    $('#login-description').textContent = live ? 'Gunakan akun perusahaan yang terdaftar di HR-One Pro.' :
      'Pilih peran untuk mencoba ruang kerja dengan data fiktif.';
  }

  function showWorkspace(actor) {
    account.actor = actor;
    $('#login-view').hidden = true;
    $('#workspace').hidden = false;
    $('#account-name').textContent = actor.name;
    $('#account-role').textContent = labels[actor.role];
    $('#avatar').textContent = initials(actor.name);
    $('#welcome-title').textContent = 'Selamat datang, ' + actor.name.split(/\s+/)[0];
    $('#today').textContent = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' }).format(new Date());
    $('[data-page="karyawan"]').hidden = !has('core_hr');
    $('[data-page="cuti"]').hidden = !has('leave');
    $('#new-employee').hidden = !has('core_hr', 'can_write') || actor.role === 'EMPLOYEE';
    $('#new-leave').hidden = !has('leave', 'can_write') || (!actor.employee_id && !has('core_hr'));
    $('#dashboard-leave').hidden = !has('leave');
    $('#dashboard-contracts').hidden = !has('core_hr');
    return renderPage();
  }

  function sessionError(error, target) {
    if (error.code === 'UNAUTHENTICATED') showLogin(error.message);
    else inform(target, error.message, true);
  }

  async function refreshConnection() {
    const url = api.endpoint();
    const set = mode => $$('[data-mode]').forEach(element => {
      element.textContent = modes[mode];
      element.dataset.state = mode;
    });
    if (!url) {
      set('demo');
      return;
    }
    set('checking');
    try {
      await api.ping(url);
      if (url === api.endpoint()) set('online');
    } catch {
      if (url === api.endpoint()) set('offline');
    }
  }

  function routeName() {
    const requested = location.hash.slice(1);
    if (requested === 'karyawan' && has('core_hr')) return requested;
    if (requested === 'cuti' && has('leave')) return requested;
    return 'dashboard';
  }

  async function renderPage(focus = false, notice = '') {
    if (!account.actor) return;
    const page = routeName();
    if (location.hash && location.hash !== '#' + page) history.replaceState(null, '', '#' + page);
    account.page = page;
    const revision = ++account.revision;
    const current = () => revision === account.revision;
    for (const link of $$('[data-page]')) {
      if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    for (const screen of $$('[data-screen]')) screen.hidden = screen.dataset.screen !== page;
    $('#breadcrumb').textContent = labels[page];
    inform($('#notice'), notice);
    const loader = {
      dashboard: ['#kpis', '#pending-leaves', '#expiring-contracts'],
      karyawan: ['#employee-list'], cuti: ['#balance-list', '#leave-list']
    }[page];
    for (const selector of loader) $(selector).innerHTML = empty('Memuat data…');
    if (focus) $('#page-' + page + ' h1').focus();
    $('#main').setAttribute('aria-busy', 'true');
    const submit = { karyawan: $('#new-employee'), cuti: $('#new-leave') }[page];
    if (submit) submit.disabled = true;
    try {
      if (page === 'dashboard') await dashboard(current);
      if (page === 'karyawan') await directory(current);
      if (page === 'cuti') await leave(current);
      if (submit && current()) submit.disabled = false;
    } catch (error) {
      if (current()) {
        for (const selector of loader) $(selector).innerHTML = empty('Data belum tersedia.');
        sessionError(error, $('#notice'));
      }
    } finally {
      if (current()) $('#main').setAttribute('aria-busy', 'false');
    }
  }

  function entry(name, detail, status) {
    return '<li><span class="avatar" aria-hidden="true">' + text(initials(name)) + '</span><div class="entry-text"><strong>' +
      text(name) + '</strong><small>' + text(detail) + '</small></div>' + status + '</li>';
  }

  function entries(rows, message) {
    return rows.length ? '<ul class="entry-list">' + rows.join('') + '</ul>' : empty(message);
  }

  async function dashboard(current) {
    const [summary, requests, contracts, people, types] = await Promise.all([
      get('summary'), has('leave') ? list('leave_requests') : [],
      has('core_hr') ? list('employee_contracts') : [], has('core_hr') ? list('employees') : [],
      has('leave') ? list('leave_types') : []
    ]);
    if (!current()) return;
    view.people = people;
    view.types = types;
    const cards = [
      ['active_employees', 'Karyawan aktif', 'people', 'indigo', 'core_hr'],
      ['total_branches', 'Cabang', 'building', 'blue', 'core_hr'],
      ['total_departments', 'Divisi', 'department', 'teal', 'core_hr'],
      ['pending_leaves', 'Cuti menunggu', 'calendar', 'amber', 'leave'],
      ['total_attendances', 'Catatan kehadiran', 'clock', 'pink', 'attendance'],
      ['payroll_runs', 'Periode payroll', 'wallet', 'indigo', 'payroll']
    ].filter(card => has(card[4]));
    $('#kpis').innerHTML = cards.map(([key, label, symbol, tone]) =>
      '<article class="kpi"><span class="kpi-icon ' + tone + '">' + icon(symbol) +
      '</span><strong class="tabular-nums">' + numberFormat.format(summary[key] ?? 0) + '</strong><p>' + label + '</p></article>').join('');
    $('#pending-leaves').innerHTML = entries(requests.filter(row => row.status === 'PENDING')
      .sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(0, 5)
      .map(row => entry(person(row.employee_id), typeName(row.leave_type_id) + ' · ' + dateRange(row),
        '<span class="badge pending">' + text(row.id) + '</span>')), 'Belum ada pengajuan yang menunggu.');
    const today = HRISCore.todayInJakarta();
    const end = HRISCore.addDays(today, 30);
    $('#expiring-contracts').innerHTML = entries(contracts.filter(row => row.contract_type === 'PKWT' &&
      HRISCore.isTrue(row.is_active) && row.end_date >= today && row.end_date <= end)
      .sort((a, b) => a.end_date.localeCompare(b.end_date)).slice(0, 5)
      .map(row => entry(person(row.employee_id), row.contract_number || row.id,
        '<span class="badge pending">' + text(smallDate(row.end_date)) + '</span>')), 'Tidak ada kontrak PKWT yang segera berakhir.');
  }

  function options(select, rows, placeholder, key = 'name') {
    select.replaceChildren(new Option(placeholder, ''));
    for (const row of rows) select.add(new Option(row[key] || row.id, row.id));
  }

  function table(headers, rows, message) {
    if (!rows.length) return empty(message);
    return '<div class="table-wrap" tabindex="0" role="region" aria-label="Tabel data"><table><thead><tr>' +
      headers.map(title => '<th scope="col">' + text(title) + '</th>').join('') +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  }

  async function directory(current) {
    const [employees, companies, branches, departments, positions] = await Promise.all([
      get('active_employees'), list('companies'), list('branches'), list('departments'), list('positions')
    ]);
    if (!current()) return;
    Object.assign(view, { employees, companies, branches, departments, positions });
    for (const [selector, rows, label] of [
      ['#branch-filter', branches, 'Semua cabang'], ['#department-filter', departments, 'Semua divisi']
    ]) {
      const input = $(selector);
      const previous = input.value;
      options(input, rows, label);
      if (rows.some(row => row.id === previous)) input.value = previous;
    }
    renderEmployees();
  }

  function renderEmployees() {
    const query = $('#employee-search').value.trim().toLocaleLowerCase('id-ID');
    const branch = $('#branch-filter').value;
    const department = $('#department-filter').value;
    const editing = has('core_hr', 'can_write') && account.actor.role !== 'EMPLOYEE';
    const rows = view.employees.filter(row => (!branch || row.branch_id === branch) &&
      (!department || row.department_id === department) &&
      (row.full_name + ' ' + row.employee_code).toLocaleLowerCase('id-ID').includes(query))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id'));
    $('#employee-list').innerHTML = table([
      'Karyawan', 'Cabang', 'Divisi / Jabatan', 'Status', ...(editing ? ['Tindakan'] : [])
    ], rows.map(row => '<tr><td><strong>' + text(row.full_name) + '</strong><small>' + text(row.employee_code) +
      '</small></td><td>' + text(row.branch_name || '—') + '</td><td>' + text(row.department_name || '—') +
      '<small>' + text(row.position_name) + '</small></td><td>' + badge(row.employment_status) + '</td>' +
      (editing ? '<td><button class="btn secondary" type="button" data-edit="' + text(row.id) + '">Edit</button></td>' : '') +
      '</tr>'), 'Tidak ada karyawan yang cocok dengan pencarian.');
    $('#employee-count').textContent = numberFormat.format(rows.length) + ' dari ' + numberFormat.format(view.employees.length) + ' karyawan';
  }

  function placementOptions(form, employee = {}) {
    const company = form.elements.company_id.value;
    for (const [key, rows, label] of [
      ['branch_id', view.branches, 'Pilih cabang'], ['department_id', view.departments, 'Pilih divisi'], ['position_id', view.positions, 'Pilih jabatan']
    ]) {
      options(form.elements[key], rows.filter(row => row.company_id === company), label);
      form.elements[key].value = employee[key] || '';
    }
  }

  function openDialog(id) {
    const dialog = $(id);
    inform(dialog.querySelector('[data-feedback]'), '');
    if (!dialog.open) dialog.showModal();
  }

  function employeeDialog(employee) {
    const form = $('#employee-form');
    form.reset();
    view.editId = employee?.id || null;
    options(form.elements.company_id, view.companies, 'Pilih perusahaan');
    form.elements.company_id.value = employee?.company_id || (view.companies.length === 1 ? view.companies[0].id : '');
    form.elements.company_id.disabled = Boolean(employee);
    for (const field of ['full_name', 'employee_code', 'join_date', 'employment_status']) {
      if (employee) form.elements[field].value = employee[field];
    }
    if (!employee) form.elements.join_date.value = HRISCore.todayInJakarta();
    placementOptions(form, employee);
    $('#employee-title').textContent = employee ? 'Edit Karyawan' : 'Tambah Karyawan';
    openDialog('#employee-dialog');
  }

  async function leave(current) {
    const [requests, balances, types, people] = await Promise.all([
      list('leave_requests'), list('leave_balances'), list('leave_types'), has('core_hr') ? list('employees') : []
    ]);
    if (!current()) return;
    Object.assign(view, { requests, people, types });
    const sorted = [...balances].sort((a, b) => Number(b.period_year) - Number(a.period_year) ||
      person(a.employee_id).localeCompare(person(b.employee_id), 'id'));
    $('#balance-list').innerHTML = table(['Karyawan', 'Jenis cuti', 'Tahun', 'Kuota', 'Terpakai', 'Sisa'],
      sorted.map(row => '<tr><td><strong>' + text(person(row.employee_id)) + '</strong></td><td>' +
        text(typeName(row.leave_type_id)) + '</td><td>' + text(row.period_year) + '</td><td>' +
        numberFormat.format(Number(row.allocated_days) + Number(row.carried_over_days)) + ' hari</td><td>' +
        numberFormat.format(row.used_days || 0) + ' hari</td><td><strong>' +
        numberFormat.format(row.remaining_days || 0) + ' hari</strong></td></tr>'), 'Belum ada kuota cuti.');
    renderRequests();
  }

  function renderRequests() {
    const filter = $('#leave-filter').value;
    const approval = has('leave', 'can_approve');
    const rows = view.requests.filter(row => !filter || row.status === filter)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id.localeCompare(a.id));
    $('#leave-list').innerHTML = table(['Pengajuan', 'Periode', 'Alasan', 'Status', ...(approval ? ['Tindakan'] : [])],
      rows.map(row => '<tr><td><strong>' + text(person(row.employee_id)) + '</strong><small>' +
        text(typeName(row.leave_type_id) + ' · ' + row.id) + '</small></td><td>' + text(dateRange(row)) +
        '<small>' + text(row.total_days) + ' hari</small></td><td>' + text(row.reason) + '</td><td>' + badge(row.status) + '</td>' +
        (approval ? '<td>' + (row.status === 'PENDING' ? '<div class="table-actions">' +
          '<button class="btn secondary" type="button" data-approve="' + text(row.id) + '">Setujui</button>' +
          '<button class="btn danger" type="button" data-reject="' + text(row.id) + '">Tolak</button></div>' : '—') + '</td>' : '') +
        '</tr>'), 'Belum ada pengajuan cuti pada status ini.');
  }

  function leaveTypeOptions(form) {
    const single = $('#leave-employee-label').hidden;
    const company = single ? account.actor.company_id : byId(view.people, form.elements.employee_id.value)?.company_id;
    options(form.elements.leave_type_id, view.types.filter(row => row.company_id === company), 'Pilih jenis cuti');
    requiredAttachment(form);
  }

  function requiredAttachment(form) {
    const type = byId(view.types, form.elements.leave_type_id.value);
    const required = HRISCore.isTrue(type?.requires_attachment);
    form.elements.attachment_url.required = required;
    $('#attachment-title').textContent = required ? 'Tautan lampiran (wajib)' : 'Tautan lampiran (opsional)';
  }

  function leaveDialog() {
    const form = $('#leave-form');
    form.reset();
    const single = account.actor.role === 'EMPLOYEE' || !has('core_hr');
    $('#leave-employee-label').hidden = single;
    form.elements.employee_id.required = !single;
    form.elements.employee_id.disabled = single;
    if (!single) {
      options(form.elements.employee_id, view.people.filter(row =>
        ['ACTIVE', 'PROBATION'].includes(row.employment_status)), 'Pilih karyawan', 'full_name');
      form.elements.employee_id.value = account.actor.employee_id || '';
    }
    form.elements.start_date.value = HRISCore.todayInJakarta();
    form.elements.end_date.value = form.elements.start_date.value;
    form.elements.end_date.min = form.elements.start_date.value;
    leaveTypeOptions(form);
    openDialog('#leave-dialog');
  }

  function decisionDialog(id, approval) {
    const row = byId(view.requests, id);
    if (!row) return;
    view.decision = { action: approval ? 'approve_leave' : 'reject_leave', id };
    const verb = approval ? 'Setujui' : 'Tolak';
    $('#decision-title').textContent = verb + ' pengajuan cuti?';
    $('#decision-context').textContent = person(row.employee_id) + ' · ' + dateRange(row);
    $('#confirm-decision').textContent = verb + ' Pengajuan';
    openDialog('#decision-dialog');
  }

  async function formAction(form, action, button = form.querySelector('[type=submit]')) {
    const feedback = form.querySelector('[data-feedback]') || $('#login-error');
    inform(feedback, '');
    const dialog = form.closest('dialog');
    const controls = [...form.elements].filter(control => !control.disabled);
    for (const control of controls) control.disabled = true;
    if (dialog) dialog.dataset.busy = 'true';
    try {
      await action();
    } catch (error) {
      sessionError(error, feedback);
    } finally {
      for (const control of controls) control.disabled = false;
      if (button) button.disabled = false;
      if (dialog) delete dialog.dataset.busy;
    }
  }

  function closeDrawer(focus = false) {
    const wasOpen = $('#sidebar').classList.contains('open');
    $('#sidebar').classList.remove('open');
    $('#drawer-overlay').hidden = true;
    $('.workspace-body').inert = false;
    $('#open-menu').setAttribute('aria-expanded', 'false');
    if (focus && wasOpen) $('#open-menu').focus();
  }

  $('#open-menu').addEventListener('click', () => {
    if ($('#sidebar').classList.contains('open')) {
      closeDrawer(true);
      return;
    }
    $('#sidebar').classList.add('open');
    $('#drawer-overlay').hidden = false;
    $('#open-menu').setAttribute('aria-expanded', 'true');
    $('.workspace-body').inert = true;
    $('[data-page="' + (account.page || 'dashboard') + '"]').focus();
  });
  $('#drawer-overlay').addEventListener('click', () => closeDrawer(true));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('dialog[open]')) closeDrawer(true);
  });
  window.matchMedia('(max-width: 760px)').addEventListener('change', () => closeDrawer());
  window.addEventListener('hashchange', () => {
    closeDrawer();
    renderPage(true);
  });
  window.addEventListener('storage', event => {
    if (event.key === 'hr_one_pro_apps_script_url') {
      showLogin('Pengaturan API berubah. Silakan masuk kembali.');
      refreshConnection();
    }
  });

  $$('[data-page]').forEach(link => link.addEventListener('click', () => {
    if (link.hash === location.hash) closeDrawer(true);
  }));
  $$('[data-settings]').forEach(button => button.addEventListener('click', () => {
    closeDrawer();
    $('#settings-form').elements.url.value = api.endpoint();
    openDialog('#settings-dialog');
  }));
  $$('[data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
  $$('dialog').forEach(dialog => dialog.addEventListener('cancel', event => {
    if (dialog.dataset.busy) event.preventDefault();
  }));

  $('#test-api').addEventListener('click', () => {
    const form = $('#settings-form');
    const url = form.elements.url.value;
    formAction(form, async () => {
      await api.ping(url);
      inform(form.querySelector('[data-feedback]'), 'Endpoint Apps Script merespons.');
    }, null);
  });
  $('#settings-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const url = form.elements.url.value;
    formAction(form, async () => {
      const next = api.normalizeEndpoint(url);
      if (next !== api.endpoint()) {
        try { await api.logout(); } catch { /* Local session is cleared even if the old API is unavailable. */ }
        api.saveEndpoint(next);
        showLogin();
        refreshConnection();
      }
      $('#settings-dialog').close();
    });
  });

  async function signIn(credentials) {
    inform($('#login-error'), '');
    const actor = await api.login(credentials);
    await showWorkspace(actor);
  }

  $$('[data-role]').forEach(button => button.addEventListener('click', async () => {
    const buttons = $$('[data-role]');
    buttons.forEach(option => { option.disabled = true; });
    try {
      await signIn({ role: button.dataset.role });
    } catch (error) {
      sessionError(error, $('#login-error'));
    } finally {
      buttons.forEach(option => { option.disabled = false; });
    }
  }));
  $('#live-login').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const credentials = Object.fromEntries(new FormData(form));
    form.elements.password.value = '';
    formAction(form, () => signIn(credentials));
  });
  $('#logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    let message = '';
    try { await api.logout(); } catch (error) { message = error.message; }
    history.replaceState(null, '', location.pathname + location.search);
    showLogin(message);
    button.disabled = false;
  });

  $('#employee-search').addEventListener('input', renderEmployees);
  $('#branch-filter').addEventListener('change', renderEmployees);
  $('#department-filter').addEventListener('change', renderEmployees);
  $('#new-employee').addEventListener('click', () => employeeDialog());
  $('#employee-list').addEventListener('click', event => {
    const id = event.target.closest('[data-edit]')?.dataset.edit;
    if (id) employeeDialog(byId(view.employees, id));
  });
  $('#employee-form').elements.company_id.addEventListener('change', event => placementOptions(event.target.form));
  $('#employee-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    data.company_id = form.elements.company_id.value;
    const id = view.editId;
    const assignment = {};
    for (const key of ['branch_id', 'department_id', 'position_id']) {
      assignment[key] = data[key];
      delete data[key];
    }
    const values = Object.values(assignment);
    formAction(form, async () => {
      if (values.some(Boolean) && !values.every(Boolean)) throw new Error('Lengkapi cabang, divisi, dan jabatan.');
      await api.post(id ? 'update' : 'create', {
        table: 'employees', id, data, ...(values.every(Boolean) ? { assignment } : {})
      });
      $('#employee-dialog').close();
      await renderPage(false, id ? 'Perubahan karyawan tersimpan.' : 'Karyawan berhasil ditambahkan.');
    });
  });

  $('#leave-filter').addEventListener('change', renderRequests);
  $('#new-leave').addEventListener('click', leaveDialog);
  $('#leave-form').elements.employee_id.addEventListener('change', event => leaveTypeOptions(event.target.form));
  $('#leave-form').elements.leave_type_id.addEventListener('change', event => requiredAttachment(event.target.form));
  $('#leave-form').elements.start_date.addEventListener('change', event => {
    const end = event.target.form.elements.end_date;
    end.min = event.target.value;
    if (!end.value || end.value < event.target.value) end.value = event.target.value;
  });
  $('#leave-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (!data.employee_id) data.employee_id = account.actor.employee_id;
    formAction(form, async () => {
      await api.post('create', { table: 'leave_requests', data });
      $('#leave-dialog').close();
      $('#leave-filter').value = '';
      await renderPage(false, 'Pengajuan cuti berhasil dikirim.');
    });
  });
  $('#leave-list').addEventListener('click', event => {
    const button = event.target.closest('[data-approve], [data-reject]');
    if (button) decisionDialog(button.dataset.approve || button.dataset.reject, Boolean(button.dataset.approve));
  });
  $('#decision-form').addEventListener('submit', event => {
    event.preventDefault();
    const { action, id } = view.decision;
    formAction(event.currentTarget, async () => {
      await api.post(action, { leave_request_id: id });
      $('#decision-dialog').close();
      await renderPage(false, action === 'approve_leave' ? 'Pengajuan telah disetujui.' : 'Pengajuan telah ditolak.');
    });
  });

  async function start() {
    refreshConnection();
    if (!api.session()) {
      showLogin();
      return;
    }
    try {
      await showWorkspace((await api.post('session')).data);
    } catch (error) {
      showLogin(error.message);
    }
  }
  start();
})();
