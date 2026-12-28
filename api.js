/* Browser client for Apps Script and the local, fictional demo. */
const HRISApi = (() => {
  const { schema, roles, active, actorFor, find, fail, todayInJakarta, addDays } = HRISCore;
  const endpointKey = 'hr_one_pro_apps_script_url';
  const sessionKey = 'hr_one_pro_session_v1';
  const demoKey = 'hr_one_pro_demo_v1';
  const memory = new Map();
  const prefix = {
    employees: 'EMP', employee_job_histories: 'JOB', attendances: 'ATT',
    leave_requests: 'LVR', audit_logs: 'AUD'
  };

  function storage(area, key, value) {
    try {
      const store = window[area];
      if (value === undefined) return store.getItem(key);
      if (value === null) store.removeItem(key);
      else store.setItem(key, value);
    } catch {
      if (value === undefined) return memory.get(key) ?? null;
      if (value === null) memory.delete(key);
      else memory.set(key, value);
    }
  }

  function readJSON(area, key) {
    try {
      return JSON.parse(storage(area, key));
    } catch {
      return null;
    }
  }

  function normalizeEndpoint(value) {
    if (!value.trim()) return '';
    let url;
    try {
      url = new URL(value.trim());
    } catch {
      fail('Masukkan URL Web App Google Apps Script yang valid.');
    }
    if (url.origin !== 'https://script.google.com' || url.username || url.password ||
      url.search || url.hash ||
      !/^\/(?:a\/[a-z0-9.-]+\/)?macros\/(?:[a-z0-9.-]+\/)?s\/[\w-]+\/exec\/?$/i.test(url.pathname)) {
      fail('Gunakan URL HTTPS script.google.com yang berakhiran /exec.');
    }
    return url.origin + url.pathname.replace(/\/$/, '');
  }

  function endpoint() {
    return storage('localStorage', endpointKey) || '';
  }

  function session() {
    const saved = readJSON('sessionStorage', sessionKey);
    if (!saved || saved.endpoint !== endpoint() || saved.expiresAt <= Date.now()) return null;
    return saved;
  }

  async function http(url, method, payload) {
    const target = new URL(url);
    const options = {
      method, redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      signal: AbortSignal.timeout(25000)
    };
    if (method === 'GET') {
      for (const [key, value] of Object.entries(payload)) {
        if (value !== undefined) target.searchParams.set(key, value);
      }
    } else {
      options.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
      options.body = JSON.stringify(payload);
    }

    let result;
    try {
      const response = await fetch(target, options);
      if (!response.ok) fail('Apps Script mengembalikan HTTP ' + response.status + '.', 'CONNECTION');
      result = await response.json();
    } catch (error) {
      if (error.code) throw error;
      fail('Endpoint Apps Script tidak mengembalikan respons JSON yang dapat dibaca.', 'CONNECTION');
    }
    if (!result?.ok) fail(result?.message || 'Permintaan ditolak oleh Apps Script.', result?.code);
    return result;
  }

  function seed() {
    const date = todayInJakarta();
    const now = new Date().toISOString();
    const company = 'CMP-001';
    const employees = ['EMP-001', 'EMP-002', 'EMP-003', 'EMP-004', 'EMP-005', 'EMP-006'];
    const departments = ['DEP-001', 'DEP-002', 'DEP-003', 'DEP-004'];
    const branches = ['BRC-001', 'BRC-002'];
    const positions = ['POS-001', 'POS-002', 'POS-003', 'POS-004', 'POS-005', 'POS-006'];
    const [budi, siti, andi, dewi, rizky, nadia] = employees;
    const annual = 'LVT-001';
    const year = Number(date.slice(0, 4));
    const db = Object.fromEntries(Object.keys(schema).map(table => [table, []]));
    function add(table, id, values) {
      db[table].push(Object.fromEntries(schema[table].map(key =>
        [key, ({ created_at: now, updated_at: now, ...values, id })[key] ?? ''])));
    }

    add('companies', company, { name: 'PT Nusantara Jaya Makmur', timezone: 'Asia/Jakarta' });
    ['Kantor Pusat Jakarta', 'Cabang Bandung'].forEach((name, index) =>
      add('branches', branches[index], { company_id: company, name, geofence_radius_m: 150 }));
    ['Operasional', 'Human Resources', 'Keuangan', 'Teknologi'].forEach((name, index) =>
      add('departments', departments[index], { company_id: company, code: 'DIV-' + (index + 1), name }));
    ['Manajer Operasional', 'HR Specialist', 'Analis Keuangan', 'Staf Operasional', 'Software Engineer', 'HR Associate']
      .forEach((name, index) => add('positions', positions[index], { company_id: company, name, grade_level: index < 3 ? 'G3' : 'G2' }));

    ['Budi Santoso', 'Siti Rahmawati', 'Andi Pratama', 'Dewi Lestari', 'Rizky Ramadhan', 'Nadia Putri']
      .forEach((full_name, index) => {
        const employee_id = employees[index];
        const join_date = addDays(date, -(index + 2) * 55);
        add('employees', employee_id, {
          company_id: company, employee_code: employee_id, full_name, join_date, employment_status: 'ACTIVE'
        });
        add('employee_job_histories', 'JOB-00' + (index + 1), {
          employee_id, branch_id: branches[index === 3 || index === 4 ? 1 : 0],
          department_id: departments[[0, 1, 2, 0, 3, 1][index]], position_id: positions[index],
          effective_date: join_date, reason: 'HIRE'
        });
        const fixedTerm = [2, 3, 5].includes(index);
        add('employee_contracts', 'CTR-00' + (index + 1), {
          employee_id, contract_type: fixedTerm ? 'PKWT' : 'PKWTT', contract_number: 'HR/CTR/00' + (index + 1),
          start_date: join_date, end_date: fixedTerm ? addDays(date, index * 4 + 4) : '', is_active: true
        });
      });

    add('employee_documents', 'DOC-001', { employee_id: budi, doc_type: 'SERTIFIKAT', uploaded_at: now });
    add('shifts', 'SFT-001', { company_id: company, name: 'Reguler', start_time: '09:00', end_time: '17:00',
      grace_period_mins: 10, is_overnight: false });
    employees.forEach((employee_id, index) => {
      add('employee_schedules', 'SCH-00' + (index + 1), { employee_id, shift_id: 'SFT-001', work_date: date, is_day_off: false });
      add('attendances', 'ATT-00' + (index + 1), {
        employee_id, shift_id: 'SFT-001', work_date: date, status: index === 1 ? 'LATE' : 'PRESENT',
        clock_in_at: date + 'T02:00:00.000Z', clock_out_at: date + 'T10:00:00.000Z', work_minutes: 480
      });
    });
    add('overtimes', 'OVT-001', {
      employee_id: andi, work_date: date, start_at: date + 'T10:00:00.000Z', end_at: date + 'T12:00:00.000Z',
      duration_minutes: 120, rate_multiplier: 1.5, status: 'PENDING'
    });

    add('leave_types', annual, {
      company_id: company, code: 'CT', name: 'Cuti Tahunan', is_paid: true,
      deducts_annual_quota: true, default_annual_days: 12, requires_attachment: false
    });
    add('leave_types', 'LVT-002', {
      company_id: company, code: 'SK', name: 'Izin Sakit', is_paid: true,
      deducts_annual_quota: false, default_annual_days: 0, requires_attachment: true
    });
    employees.forEach((employee_id, index) => {
      for (const period_year of [year, year + 1]) {
        add('leave_balances', 'LVB-' + period_year + '-' + (index + 1), {
          employee_id, leave_type_id: annual, period_year, allocated_days: 12, carried_over_days: 0,
          used_days: 0, remaining_days: 12
        });
      }
    });
    [
      [andi, 2, 3, 'Keperluan keluarga'],
      [dewi, 4, 4, 'Acara keluarga'],
      [nadia, 6, 7, 'Perjalanan pribadi']
    ].forEach(([employee_id, start, end, reason], index) =>
      add('leave_requests', 'LVR-00' + (index + 3), {
        employee_id, leave_type_id: annual, start_date: addDays(date, start), end_date: addDays(date, end),
        total_days: end - start + 1, reason, status: 'PENDING'
      }));

    add('salary_components', 'CMP-SAL-001', {
      company_id: company, code: 'GAPOK', name: 'Gaji Pokok', type: 'EARNING', is_taxable: true, is_fixed: true
    });
    add('employee_salaries', 'SAL-001', { employee_id: budi, component_id: 'CMP-SAL-001', amount: 6000000,
      effective_date: db.employees[0].join_date });
    const previous = addDays(date.slice(0, 8) + '01', -1);
    add('payroll_runs', 'PRUN-001', {
      company_id: company, run_type: 'REGULAR', period_year: Number(previous.slice(0, 4)),
      period_month: Number(previous.slice(5, 7)), cutoff_start: previous.slice(0, 8) + '01',
      cutoff_end: previous, status: 'PAID', paid_at: now
    });
    add('payroll_items', 'PIT-001', {
      payroll_run_id: 'PRUN-001', employee_id: budi, gross_income: 6000000, total_deduction: 0,
      pph21_amount: 0, bpjs_employee: 0, bpjs_company: 0, net_pay: 6000000
    });
    add('payroll_item_details', 'PID-001', { payroll_item_id: 'PIT-001', component_id: 'CMP-SAL-001',
      component_name_snapshot: 'Gaji Pokok', component_type_snapshot: 'EARNING', amount: 6000000 });
    add('disciplinary_actions', 'DAC-001', { employee_id: rizky, action_type: 'TEGURAN',
      issued_date: addDays(date, -15), valid_until: addDays(date, 15), reason: 'Contoh pencatatan internal' });

    roles.forEach((name, index) => {
      const role_id = 'ROL-00' + (index + 1);
      add('roles', role_id, { name, description: ['Super Administrator', 'Admin HR', 'Karyawan'][index] });
      add('users', 'USR-00' + (index + 1), {
        role_id, employee_id: employees[index], email: ['admin', 'hr', 'andi'][index] + '@example.invalid', is_active: true
      });
      ['core_hr', 'attendance', 'leave', 'payroll'].forEach((module, moduleIndex) => {
        const read = index === 0 || (index === 1 && module !== 'payroll') || module === 'leave';
        const write = index === 0 || module === 'leave' || (index === 1 && module === 'core_hr');
        add('permissions', 'PER-' + (index + 1) + '-' + (moduleIndex + 1), { role_id, module, can_read: read,
          can_write: write, can_approve: index === 0 || (index === 1 && module === 'leave') });
      });
    });
    add('audit_logs', 'AUD-001', { actor_user_id: 'USR-001', action: 'CREATE',
      table_name: 'leave_requests', record_id: 'LVR-003' });
    return db;
  }

  function demoData() {
    let db = readJSON('localStorage', demoKey);
    if (!db || !Object.keys(schema).every(table => Array.isArray(db[table]))) {
      db = seed();
      storage('localStorage', demoKey, JSON.stringify(db));
    }
    return db;
  }

  function demoRequest(payload) {
    const db = demoData();
    const read = table => db[table];
    const { action } = payload;
    const result = data => ({ ok: true, data });
    if (action === 'login') {
      const role = db.roles.find(row => row.name === payload.role);
      if (!role) fail('Pilih peran demo.');
      const user = db.users.find(row => row.role_id === role.id);
      return { ...result(actorFor(read, user)), token: user.id, expires_in: 8 * 3600 };
    }

    const actor = actorFor(read, find(active(db.users), payload.token));
    switch (action) {
      case 'session': return result(actor);
      case 'logout': return { ok: true };
      case 'summary': return result(HRISCore.summary(read, actor));
      case 'active_employees': return result(HRISCore.directory(read, actor, todayInJakarta()));
      case 'list': return result(HRISCore.list(read, actor, payload.table, String(payload.include_deleted) === 'true'));
      case 'get': {
        const row = find(HRISCore.list(read, actor, payload.table), payload.id);
        if (!row) fail('Data tidak ditemukan.', 'NOT_FOUND');
        return result(row);
      }
      case 'create': case 'update': case 'delete': case 'approve_leave': case 'reject_leave': {
        const id = table => (prefix[table] || 'ROW') + '-' + crypto.randomUUID().slice(0, 8).toUpperCase();
        const { data, mutations } = HRISCore.write(read, actor, payload, new Date().toISOString(), id);
        for (const { table, previous, current } of mutations) {
          if (table === 'leave_balances') {
            current.remaining_days = Number(current.allocated_days) + Number(current.carried_over_days) - current.used_days;
          }
          if (previous) db[table][db[table].findIndex(row => row.id === previous.id)] = current;
          else db[table].push(current);
        }
        storage('localStorage', demoKey, JSON.stringify(db));
        return result(data);
      }
      default: fail('Aksi tidak dikenal.');
    }
  }

  async function request(method, action, data = {}) {
    const saved = session();
    const url = saved?.endpoint ?? normalizeEndpoint(endpoint());
    const payload = { ...data, action, ...(saved ? { token: saved.token } : {}) };
    try {
      if (url) return await http(url, method, payload);
      if (method === 'POST' && navigator.locks) {
        return await navigator.locks.request(demoKey, () => demoRequest(payload));
      }
      return demoRequest(payload);
    } catch (error) {
      if (error.code === 'UNAUTHENTICATED' && session()?.token === saved?.token) {
        storage('sessionStorage', sessionKey, null);
      }
      throw error;
    }
  }

  async function login(credentials) {
    const url = endpoint();
    const response = await request('POST', 'login', credentials);
    if (url !== endpoint()) fail('Koneksi berubah. Silakan masuk kembali.');
    if (!response.token || !roles.includes(response.data?.role) || !Number.isFinite(response.expires_in)) {
      fail('Respons sesi dari API tidak lengkap.');
    }
    storage('sessionStorage', sessionKey, JSON.stringify({
      token: response.token, endpoint: url, expiresAt: Date.now() + response.expires_in * 1000
    }));
    return response.data;
  }

  async function logout() {
    try {
      if (session()) await request('POST', 'logout');
    } finally {
      storage('sessionStorage', sessionKey, null);
    }
  }

  function saveEndpoint(value) {
    const next = normalizeEndpoint(value);
    if (next !== endpoint()) {
      storage('localStorage', endpointKey, next || null);
      storage('sessionStorage', sessionKey, null);
    }
    return next;
  }

  function ping(value) {
    const url = normalizeEndpoint(value);
    if (!url) fail('Masukkan URL Apps Script untuk menguji koneksi.');
    return http(url, 'GET', { action: 'ping' });
  }

  return {
    endpoint, session, normalizeEndpoint, saveEndpoint, ping, login, logout,
    get: (action, params) => request('GET', action, params),
    post: (action, params) => request('POST', action, params)
  };
})();
