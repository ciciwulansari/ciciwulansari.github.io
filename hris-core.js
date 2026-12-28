/* Shared by the browser demo and Apps Script (paste as HrisCore.gs). */
const HRISCore = (() => {
  const base = 'id ';
  const timestamps = ' created_at updated_at deleted_at';
  const fields = {
    companies: 'name npwp bpjs_code timezone',
    branches: 'company_id name latitude longitude geofence_radius_m',
    departments: 'company_id parent_id code name',
    positions: 'company_id name grade_level',
    employees: 'company_id employee_code full_name nik_ktp npwp ptkp_status bpjs_kes_no bpjs_tk_no bank_name bank_account_no join_date resign_date employment_status',
    employee_contracts: 'employee_id contract_type contract_number start_date end_date document_url is_active',
    employee_job_histories: 'employee_id branch_id department_id position_id manager_id effective_date end_date reason',
    employee_documents: 'employee_id doc_type file_url expiry_date uploaded_at',
    shifts: 'company_id name start_time end_time grace_period_mins is_overnight',
    employee_schedules: 'employee_id shift_id work_date is_day_off',
    attendances: 'employee_id shift_id work_date clock_in_at clock_out_at lat_in lng_in status work_minutes',
    overtimes: 'employee_id work_date start_at end_at duration_minutes rate_multiplier status approved_by',
    leave_types: 'company_id code name is_paid deducts_annual_quota default_annual_days requires_attachment',
    leave_balances: 'employee_id leave_type_id period_year allocated_days carried_over_days used_days remaining_days',
    leave_requests: 'employee_id leave_type_id start_date end_date total_days reason attachment_url status approved_by approved_at',
    salary_components: 'company_id code name type is_taxable is_fixed',
    employee_salaries: 'employee_id component_id amount effective_date end_date',
    payroll_runs: 'company_id run_type period_year period_month cutoff_start cutoff_end status paid_at',
    payroll_items: 'payroll_run_id employee_id gross_income total_deduction pph21_amount bpjs_employee bpjs_company net_pay',
    payroll_item_details: 'payroll_item_id component_id component_name_snapshot component_type_snapshot amount',
    disciplinary_actions: 'employee_id action_type issued_date valid_until reason document_url',
    roles: 'name description',
    users: 'employee_id email password_hash role_id is_active last_login_at',
    permissions: 'role_id module can_read can_write can_approve'
  };
  const schema = Object.fromEntries(Object.entries(fields).map(([table, columns]) =>
    [table, (base + columns + timestamps).split(' ')]));
  schema.audit_logs = 'id actor_user_id action table_name record_id old_data new_data ip_address created_at'.split(' ');

  const groups = {
    core_hr: 'companies branches departments positions employees employee_contracts employee_job_histories employee_documents',
    attendance: 'shifts employee_schedules attendances overtimes',
    leave: 'leave_types leave_balances leave_requests',
    payroll: 'salary_components employee_salaries payroll_runs payroll_items payroll_item_details'
  };
  const tableModule = Object.fromEntries(Object.entries(groups).flatMap(([module, tables]) =>
    tables.split(' ').map(table => [table, module])));
  const roles = ['SUPER_ADMIN', 'HR_ADMIN', 'EMPLOYEE'];
  const employeeStatuses = ['ACTIVE', 'RESIGNED', 'PROBATION', 'TERMINATED'];
  const sensitiveEmployeeFields = [
    'nik_ktp', 'npwp', 'ptkp_status', 'bpjs_kes_no', 'bpjs_tk_no', 'bank_name', 'bank_account_no'
  ];
  const dayMs = 86400000;
  const isTrue = value => value === true || String(value).toLowerCase() === 'true';
  const active = rows => rows.filter(row => !row.deleted_at);
  const without = (row, columns) => Object.fromEntries(Object.entries(row)
    .filter(([column]) => !columns.includes(column)));
  function clean(table, row) {
    if (table === 'users') return without(row, ['password_hash']);
    if (table === 'audit_logs' && row.table_name === 'users') return { ...row, old_data: '', new_data: '' };
    return row;
  }

  function auditData(table, row) {
    if (table === 'employees') return without(row, sensitiveEmployeeFields);
    if (table === 'leave_balances') return without(row, ['remaining_days']);
    return clean(table, row);
  }
  const find = (rows, id) => rows.find(row => row.id === id);
  const todayInJakarta = (date = new Date()) => new Date(+date + 7 * 3600000).toISOString().slice(0, 10);
  const addDays = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * dayMs)
    .toISOString().slice(0, 10);

  function fail(message, code = 'INVALID_REQUEST') {
    throw Object.assign(new Error(message), { code });
  }

  function actorFor(read, user) {
    const role = find(active(read('roles')), user?.role_id)?.name;
    const employee = find(active(read('employees')), user?.employee_id);
    if (!user || user.deleted_at || !isTrue(user.is_active) || !roles.includes(role) ||
        (role !== 'SUPER_ADMIN' && !employee?.company_id)) {
      fail('Sesi tidak aktif. Silakan masuk kembali.', 'UNAUTHENTICATED');
    }

    const permissions = Object.fromEntries(Object.keys(groups).map(module => {
      const row = active(read('permissions')).find(entry => entry.role_id === user.role_id && entry.module === module);
      const grant = column => role === 'SUPER_ADMIN' || isTrue(row?.[column]);
      return [module, {
        can_read: grant('can_read'),
        can_write: grant('can_write'),
        can_approve: role !== 'EMPLOYEE' && grant('can_approve')
      }];
    }));

    return {
      id: user.id, employee_id: user.employee_id, role, permissions, company_id: employee?.company_id || '',
      name: employee?.full_name || user.email
    };
  }

  function access(actor, module, capability = 'can_read') {
    return Boolean(actor.permissions[module]?.[capability]);
  }

  function requireAccess(allowed) {
    if (!allowed) fail('Anda tidak memiliki akses untuk tindakan ini.', 'FORBIDDEN');
  }

  function checkTable(table) {
    if (!Object.prototype.hasOwnProperty.call(schema, table)) fail('Tabel tidak dikenal.');
  }

  function inScope(read, actor, table, row) {
    if (actor.role === 'SUPER_ADMIN') return true;
    if (table === 'companies') return row.id === actor.company_id;
    if (row.company_id) return row.company_id === actor.company_id &&
      (table !== 'employees' || actor.role !== 'EMPLOYEE' || row.id === actor.employee_id);
    if (row.employee_id) {
      const employee = find(read('employees'), row.employee_id);
      return employee?.company_id === actor.company_id &&
        (actor.role !== 'EMPLOYEE' || row.employee_id === actor.employee_id);
    }
    if (table === 'payroll_item_details') {
      const item = find(read('payroll_items'), row.payroll_item_id);
      return Boolean(item && inScope(read, actor, 'payroll_items', item));
    }
    return false;
  }

  function list(read, actor, table, includeDeleted = false) {
    checkTable(table);
    const module = tableModule[table];
    requireAccess(module ? access(actor, module) : actor.role === 'SUPER_ADMIN');
    requireAccess(!includeDeleted || actor.role === 'SUPER_ADMIN');
    const rows = includeDeleted ? read(table) : active(read(table));
    return rows.filter(row => inScope(read, actor, table, row)).map(row => {
      if (table === 'employees' && actor.role === 'EMPLOYEE') return without(row, sensitiveEmployeeFields);
      return clean(table, row);
    });
  }

  function directory(read, actor, date) {
    const employees = list(read, actor, 'employees');
    const histories = list(read, actor, 'employee_job_histories').filter(row =>
      row.effective_date <= date && (!row.end_date || row.end_date >= date));
    const names = Object.fromEntries(['branches', 'departments', 'positions'].map(table =>
      [table, new Map(list(read, actor, table).map(row => [row.id, row.name]))]));
    return employees.filter(row => row.employment_status === 'ACTIVE' || row.employment_status === 'PROBATION')
      .map(row => {
        const current = histories.filter(history => history.employee_id === row.id)
          .sort((a, b) => b.effective_date.localeCompare(a.effective_date))[0];
        return {
          ...row,
          branch_id: current?.branch_id || '', branch_name: names.branches.get(current?.branch_id) || '',
          department_id: current?.department_id || '', department_name: names.departments.get(current?.department_id) || '',
          position_id: current?.position_id || '', position_name: names.positions.get(current?.position_id) || ''
        };
      });
  }

  function summary(read, actor) {
    const count = (table, predicate = () => true) => access(actor, tableModule[table])
      ? list(read, actor, table).filter(predicate).length : 0;
    return {
      active_employees: count('employees', row => row.employment_status === 'ACTIVE'),
      total_branches: count('branches'), total_departments: count('departments'),
      pending_leaves: count('leave_requests', row => row.status === 'PENDING'),
      total_attendances: count('attendances'), payroll_runs: count('payroll_runs')
    };
  }

  function project(data, columns) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail('Data permintaan tidak valid.');
    return Object.fromEntries(columns.filter(column => Object.prototype.hasOwnProperty.call(data, column)).map(column => {
      if (typeof data[column] !== 'string') fail('Kolom ' + column + ' harus berupa teks.');
      const value = data[column].trim();
      if (value.length > 2000) fail('Kolom ' + column + ' terlalu panjang.');
      return [column, value];
    }));
  }

  function requireDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || !Number.isFinite(Date.parse(value + 'T00:00:00Z')) ||
        addDays(value, 0) !== value) {
      fail('Gunakan tanggal yang valid.');
    }
  }

  function leaveDays(start, end) {
    requireDate(start);
    requireDate(end);
    const count = (Date.parse(end) - Date.parse(start)) / dayMs + 1;
    if (count < 1 || count > 366) fail('Rentang cuti harus antara 1 dan 366 hari kalender.');
    return Array.from({ length: count }, (_, index) => addDays(start, index));
  }

  function scopedRecord(read, actor, table, id) {
    const row = find(active(read(table)), id);
    if (!row || !inScope(read, actor, table, row)) fail('Data tidak ditemukan.', 'NOT_FOUND');
    return row;
  }

  function overlap(a, b) {
    return a.start_date <= b.end_date && b.start_date <= a.end_date;
  }

  function leaveDraft(read, actor, input, prior = {}) {
    const data = { ...prior, ...project(input, ['employee_id', 'leave_type_id', 'start_date', 'end_date', 'reason', 'attachment_url']) };
    if (actor.role === 'EMPLOYEE') data.employee_id = actor.employee_id;
    const employee = scopedRecord(read, actor, 'employees', data.employee_id);
    const type = scopedRecord(read, actor, 'leave_types', data.leave_type_id);
    if (employee.company_id !== type.company_id) fail('Jenis cuti harus berasal dari perusahaan karyawan.');
    const days = leaveDays(data.start_date, data.end_date);
    if (!data.reason) fail('Isi alasan pengajuan cuti.');
    if (isTrue(type.requires_attachment) && !data.attachment_url) fail('Lampiran diperlukan untuk jenis cuti ini.');
    if (data.attachment_url && !/^https:\/\/[^\s]+$/i.test(data.attachment_url)) {
      fail('Gunakan tautan HTTPS untuk lampiran.');
    }
    if (active(read('leave_requests')).some(row => row.id !== prior.id && row.employee_id === data.employee_id &&
      ['PENDING', 'APPROVED'].includes(row.status) && overlap(row, data))) {
      fail('Karyawan sudah memiliki pengajuan cuti pada rentang tersebut.', 'CONFLICT');
    }
    return { ...data, total_days: days.length, status: 'PENDING', approved_by: '', approved_at: '' };
  }

  function newRow(table, data, now, id) {
    const defaults = Object.fromEntries(schema[table].map(column => [column, '']));
    return { ...defaults, ...data, id: id(table), created_at: now, ...(table === 'audit_logs' ? {} : { updated_at: now }) };
  }

  function write(read, actor, payload, now, id) {
    const { action } = payload;
    const mutations = [];
    function stage(table, previous, current, auditAction = action) {
      mutations.push({ table, previous, current });
      mutations.push({
        table: 'audit_logs',
        current: newRow('audit_logs', {
          actor_user_id: actor.id, action: auditAction.toUpperCase(), table_name: table, record_id: current.id,
          old_data: previous ? JSON.stringify(auditData(table, previous)) : '',
          new_data: JSON.stringify(auditData(table, current))
        }, now, id)
      });
    }

    function decideLeave() {
      requireAccess(access(actor, 'leave', 'can_approve'));
      const request = scopedRecord(read, actor, 'leave_requests', payload.leave_request_id);
      const status = action === 'approve_leave' ? 'APPROVED' : 'REJECTED';
      if (request.status === status) return request;
      if (request.status !== 'PENDING') fail('Pengajuan sudah diproses.', 'CONFLICT');

      let totalDays = request.total_days;
      if (status === 'APPROVED') {
        const data = leaveDraft(read, actor, {}, request);
        const type = scopedRecord(read, actor, 'leave_types', request.leave_type_id);
        const days = leaveDays(data.start_date, data.end_date);
        if (isTrue(type.deducts_annual_quota)) {
          const counts = {};
          for (const day of days) {
            const year = day.slice(0, 4);
            counts[year] = (counts[year] || 0) + 1;
          }
          for (const [year, count] of Object.entries(counts)) {
            const matches = active(read('leave_balances')).filter(row => row.employee_id === request.employee_id &&
              row.leave_type_id === request.leave_type_id && String(row.period_year) === year);
            const balance = matches[0];
            if (matches.length !== 1 || !Number.isFinite(Number(balance.used_days)) ||
                !Number.isFinite(Number(balance.remaining_days)) || Number(balance.remaining_days) < count) {
              fail('Saldo cuti tidak tersedia atau tidak cukup untuk tahun ' + year + '.', 'CONFLICT');
            }
            stage('leave_balances', balance, { ...balance, used_days: Number(balance.used_days) + count, updated_at: now });
          }
        }

        const attendance = active(read('attendances')).filter(row => row.employee_id === data.employee_id);
        const schedules = active(read('employee_schedules')).filter(row => row.employee_id === data.employee_id);
        for (const workDate of days) {
          const matches = attendance.filter(row => row.work_date === workDate);
          const prior = matches[0];
          if (matches.length > 1 || (prior && (prior.status !== 'ABSENT' || prior.clock_in_at || prior.clock_out_at))) {
            fail('Kehadiran pada ' + workDate + ' sudah tercatat.', 'CONFLICT');
          }
          const shift = schedules.find(row => row.work_date === workDate)?.shift_id || '';
          const row = { employee_id: data.employee_id, shift_id: prior?.shift_id || shift, work_date: workDate,
            status: 'LEAVE', work_minutes: 0 };
          stage('attendances', prior, prior ? { ...prior, ...row, updated_at: now } :
            newRow('attendances', row, now, id));
        }
        totalDays = data.total_days;
      }
      const updated = { ...request, total_days: totalDays, status, approved_by: actor.id, approved_at: now, updated_at: now };
      stage('leave_requests', request, updated);
      return updated;
    }

    function saveEmployee(prior) {
      const data = {
        ...prior,
        ...project(payload.data, fields.employees.split(' '))
      };
      if (prior && data.company_id !== prior.company_id) fail('Perusahaan karyawan tidak dapat diubah.');
      scopedRecord(read, actor, 'companies', data.company_id);
      if (!data.full_name || !data.employee_code) fail('Nama dan kode karyawan wajib diisi.');
      requireDate(data.join_date);
      if (data.resign_date) {
        requireDate(data.resign_date);
        if (data.resign_date < data.join_date) fail('Tanggal keluar mendahului tanggal bergabung.');
      }
      if (!employeeStatuses.includes(data.employment_status)) fail('Status karyawan tidak valid.');
      if (active(read('employees')).some(row => row.id !== prior?.id && row.company_id === data.company_id &&
        String(row.employee_code).toLowerCase() === data.employee_code.toLowerCase())) {
        fail('Kode karyawan sudah digunakan.', 'CONFLICT');
      }

      const current = prior ? { ...data, updated_at: now } : newRow('employees', data, now, id);
      stage('employees', prior, current);
      if (payload.assignment) {
        const assignment = project(payload.assignment, ['branch_id', 'department_id', 'position_id']);
        for (const [key, table] of Object.entries({ branch_id: 'branches', department_id: 'departments', position_id: 'positions' })) {
          const row = scopedRecord(read, actor, table, assignment[key]);
          if (row.company_id !== data.company_id) fail('Penempatan harus berasal dari perusahaan karyawan.');
        }
        const date = todayInJakarta(new Date(now));
        const histories = active(read('employee_job_histories')).filter(row => row.employee_id === current.id);
        if (histories.some(row => row.effective_date > date)) fail('Karyawan memiliki penempatan terjadwal.', 'CONFLICT');
        const open = histories.filter(row => row.effective_date <= date && (!row.end_date || row.end_date >= date));
        if (open.length > 1) fail('Ada lebih dari satu penempatan aktif.', 'CONFLICT');
        const previous = open[0];
        if (!previous || Object.keys(assignment).some(key => previous[key] !== assignment[key])) {
          if (previous?.effective_date === date) {
            stage('employee_job_histories', previous, { ...previous, ...assignment, updated_at: now });
          } else {
            if (previous) stage('employee_job_histories', previous, { ...previous, end_date: addDays(date, -1), updated_at: now });
            stage('employee_job_histories', null, newRow('employee_job_histories', {
              ...assignment, employee_id: current.id, manager_id: previous?.manager_id || '',
              effective_date: prior ? date : data.join_date, reason: prior ? 'MUTATION' : 'HIRE'
            }, now, id));
          }
        }
      }
      return current;
    }

    let data;
    if (action === 'approve_leave' || action === 'reject_leave') {
      data = decideLeave();
    } else {
      const table = payload.table;
      checkTable(table);
      const module = tableModule[table];
      requireAccess(access(actor, module, 'can_write'));
      requireAccess(table === 'leave_requests' || (table === 'employees' && actor.role !== 'EMPLOYEE'));
      const prior = action === 'create' ? null : scopedRecord(read, actor, table, payload.id);
      if (table === 'leave_requests' && prior && prior.status !== 'PENDING') {
        fail('Pengajuan yang telah diproses tidak dapat diubah.', 'CONFLICT');
      }
      if (action === 'delete') {
        data = { ...prior, deleted_at: now, updated_at: now };
        stage(table, prior, data);
      } else if (table === 'employees') {
        data = saveEmployee(prior);
      } else {
        const draft = leaveDraft(read, actor, payload.data, prior || {});
        data = prior ? { ...draft, updated_at: now } : newRow(table, draft, now, id);
        stage(table, prior, data);
      }
    }
    return { data, mutations };
  }

  return {
    schema, roles, active, clean, isTrue, fail, find, actorFor, list, directory, summary, write, todayInJakarta, addDays
  };
})();
