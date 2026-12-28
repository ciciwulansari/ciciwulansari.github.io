/**
 * Web App reference for Google Apps Script V8.
 * Add hris-core.js as HrisCore.gs and enable the Advanced Sheets service.
 * Configuration comes from Script Properties. See README.md.
 */

const SESSION_SECONDS = 1800;
const DATE_FIELDS = /^(join_date|resign_date|start_date|end_date|effective_date|expiry_date|work_date|cutoff_start|cutoff_end|issued_date|valid_until)$/;
const FORMULA_FIELDS = {
  leave_balances: ['remaining_days'],
  payroll_items: ['gross_income', 'total_deduction', 'net_pay']
};

function doGet(e) {
  return respond_(() => {
    const data = e?.parameter || {};
    if (!['ping', 'summary', 'active_employees', 'list', 'get'].includes(data.action)) {
      HRISCore.fail('Aksi GET tidak dikenal.');
    }
    return handle_(data);
  });
}

function doPost(e) {
  return respond_(() => {
    let data;
    try {
      data = JSON.parse(e?.postData?.contents || '');
    } catch (error) {
      HRISCore.fail('Body harus berupa JSON yang valid.');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        !['login', 'session', 'logout', 'create', 'update', 'delete', 'approve_leave', 'reject_leave'].includes(data.action)) {
      HRISCore.fail('Aksi POST tidak dikenal.');
    }
    return handle_(data);
  });
}

function respond_(operation) {
  let result;
  try {
    result = operation();
  } catch (error) {
    result = error.code && typeof error.code === 'string'
      ? { ok: false, code: error.code, message: error.message }
      : { ok: false, code: 'SERVER_ERROR', message: 'Apps Script gagal memproses permintaan. Periksa konfigurasi backend.' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(payload) {
  const { action, token } = payload;
  const result = data => ({ ok: true, data });
  if (action === 'ping') return { ok: true, service: 'HR-One Pro', timestamp: new Date().toISOString() };

  const cache = CacheService.getScriptCache();
  if (action === 'logout') {
    if (validToken_(token)) cache.remove(tokenKey_(token));
    return { ok: true };
  }
  if (action === 'login') return login_(payload, cache);

  const userId = validToken_(token) ? cache.get(tokenKey_(token)) : null;
  if (!userId) HRISCore.fail('Sesi telah berakhir. Silakan masuk kembali.', 'UNAUTHENTICATED');

  if (['create', 'update', 'delete', 'approve_leave', 'reject_leave'].includes(action)) {
    return withLock_(() => {
      if (cache.get(tokenKey_(token)) !== userId) {
        HRISCore.fail('Sesi telah berakhir. Silakan masuk kembali.', 'UNAUTHENTICATED');
      }
      const db = database_();
      const actor = HRISCore.actorFor(db.read, HRISCore.find(db.read('users'), userId));
      const { data, mutations } = HRISCore.write(db.read, actor, payload, new Date().toISOString(), () => Utilities.getUuid());
      db.commit(mutations);
      return result(data);
    });
  }

  const db = database_();
  const actor = HRISCore.actorFor(db.read, HRISCore.find(db.read('users'), userId));
  switch (action) {
    case 'session': return result(actor);
    case 'summary': return result(HRISCore.summary(db.read, actor));
    case 'active_employees': return result(HRISCore.directory(db.read, actor, HRISCore.todayInJakarta()));
    case 'list': return result(HRISCore.list(db.read, actor, payload.table, payload.include_deleted === 'true'));
    case 'get': {
      const row = HRISCore.find(HRISCore.list(db.read, actor, payload.table), payload.id);
      if (!row) HRISCore.fail('Data tidak ditemukan.', 'NOT_FOUND');
      return result(row);
    }
    default: HRISCore.fail('Aksi tidak dikenal.');
  }
}

function validToken_(token) {
  return typeof token === 'string' && /^[0-9a-f]{64}$/i.test(token);
}

function tokenKey_(token) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token);
  return 'session:' + Utilities.base64EncodeWebSafe(digest);
}

function login_(payload, cache) {
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = payload.password;
  if (!email || email.length > 254 || typeof password !== 'string' || !password || password.length > 4096) {
    HRISCore.fail('Periksa email dan kata sandi.', 'INVALID_CREDENTIALS');
  }

  const db = database_();
  const accounts = HRISCore.active(db.read('users')).filter(row => HRISCore.isTrue(row.is_active) &&
    String(row.email).trim().toLowerCase() === email);
  if (accounts.length !== 1) HRISCore.fail('Email atau kata sandi tidak valid.', 'INVALID_CREDENTIALS');
  const actor = HRISCore.actorFor(db.read, accounts[0]);

  const credentials = identityRequest_('signInWithPassword', { email, password, returnSecureToken: true });
  const verified = identityRequest_('lookup', { idToken: credentials.idToken }).users?.[0];
  if (!verified?.emailVerified || verified.disabled || String(verified.email).toLowerCase() !== email) {
    HRISCore.fail('Verifikasi email perusahaan sebelum masuk.', 'INVALID_CREDENTIALS');
  }

  const user = withLock_(() => {
    const fresh = database_();
    const account = HRISCore.find(fresh.read('users'), actor.id);
    if (String(account?.email).trim().toLowerCase() !== email) {
      HRISCore.fail('Email atau kata sandi tidak valid.', 'INVALID_CREDENTIALS');
    }
    const currentActor = HRISCore.actorFor(fresh.read, account);
    fresh.commit([{ table: 'users', previous: account, current: { ...account, last_login_at: new Date().toISOString() } }]);
    return currentActor;
  });

  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put(tokenKey_(token), user.id, SESSION_SECONDS);
  return { ok: true, data: user, token, expires_in: SESSION_SECONDS };
}

function identityRequest_(operation, payload) {
  const key = setting_('FIREBASE_WEB_API_KEY');
  const response = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:' + operation +
    '?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) HRISCore.fail('Email atau kata sandi tidak valid.', 'INVALID_CREDENTIALS');
  return JSON.parse(response.getContentText());
}

function setting_(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) HRISCore.fail('Konfigurasi Apps Script belum lengkap.', 'CONFIGURATION');
  return value;
}

function withLock_(operation) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) HRISCore.fail('Server sedang memproses perubahan lain. Coba kembali.', 'BUSY');
  try {
    return operation();
  } finally {
    lock.releaseLock();
  }
}

function database_() {
  const spreadsheetId = setting_('SPREADSHEET_ID');
  const book = SpreadsheetApp.openById(spreadsheetId);
  const timezone = book.getSpreadsheetTimeZone();
  const tables = new Map();

  function tableInfo(table) {
    if (tables.has(table)) return tables.get(table);
    const columns = HRISCore.schema[table];
    const sheet = book.getSheetByName(table);
    if (!sheet || !sheet.getLastColumn()) HRISCore.fail('Tab ' + table + ' belum tersedia.', 'SCHEMA');
    const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
    const header = values.shift();
    const indices = Object.fromEntries(columns.map(column => [column, header.indexOf(column)]));
    if (columns.some(column => indices[column] < 0 || header.indexOf(column) !== header.lastIndexOf(column))) {
      HRISCore.fail('Header tab ' + table + ' tidak sesuai skema.', 'SCHEMA');
    }
    const rows = [];
    const rowIndices = new Map();
    values.forEach((cells, index) => {
      if (!cells[indices.id]) return;
      const row = Object.fromEntries(columns.map(column => [column, normalizeCell_(cells[indices[column]], column, timezone)]));
      if (rowIndices.has(row.id)) HRISCore.fail('ID duplikat pada tab ' + table + '.', 'SCHEMA');
      rows.push(row);
      rowIndices.set(row.id, index + 1);
    });
    const info = { sheetId: sheet.getSheetId(), header, indices, rows, rowIndices };
    tables.set(table, info);
    return info;
  }

  return {
    read: table => tableInfo(table).rows,
    commit(mutations) {
      const requests = [];
      for (const { table, previous, current } of mutations) {
        const info = tableInfo(table);
        const formula = FORMULA_FIELDS[table] || [];
        if (!previous) {
          const values = info.header.map(column => formula.includes(column) ? {} : cell_(current[column]));
          requests.push({ appendCells: { sheetId: info.sheetId, rows: [{ values }], fields: 'userEnteredValue' } });
          continue;
        }
        for (const [column, value] of Object.entries(current)) {
          if (formula.includes(column) || value === previous[column]) continue;
          requests.push({
            updateCells: {
              start: { sheetId: info.sheetId, rowIndex: info.rowIndices.get(previous.id), columnIndex: info.indices[column] },
              rows: [{ values: [cell_(value)] }], fields: 'userEnteredValue'
            }
          });
        }
      }
      if (requests.length) Sheets.Spreadsheets.batchUpdate({ requests }, spreadsheetId);
    }
  };
}

function normalizeCell_(value, column, timezone) {
  if (!(value instanceof Date)) return value;
  if (DATE_FIELDS.test(column)) return Utilities.formatDate(value, timezone, 'yyyy-MM-dd');
  if (column === 'start_time' || column === 'end_time') return Utilities.formatDate(value, timezone, 'HH:mm');
  return value.toISOString();
}

function cell_(value) {
  if (value === '' || value === undefined || value === null) return {};
  if (typeof value === 'number') return { userEnteredValue: { numberValue: value } };
  if (typeof value === 'boolean') return { userEnteredValue: { boolValue: value } };
  return { userEnteredValue: { stringValue: String(value) } };
}
