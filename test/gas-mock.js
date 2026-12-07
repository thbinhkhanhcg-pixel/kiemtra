// Bản giả lập các dịch vụ Google để chạy Code.gs trong Node (chỉ dùng cho kiểm thử).
const assert = require('assert'), vm = require('vm'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const code = fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8');
function mkSheet(name) {
  const rows = [], chk = v => (typeof v === 'string' && v.length > 50000 && assert.fail('ô vượt 50.000 ký tự'), v);
  const sh = { name, rows, getName: () => sh.name, setName(x) { sh.name = x; return sh; }, setFrozenRows() {}, getMaxRows: () => 1000,
    appendRow(r) { rows.push(r.map(chk)); }, deleteRow(i) { rows.splice(i - 1, 1); },
    getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }),
    getRange: (r, c, nr = 1, nc = 1) => ({ setNumberFormat() { return this; }, getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? '')),
      setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = chk(x); })); } }) };
  return sh;
}
const store = {}, props = { TEACHER_PASSWORD: 'mat-khau-thu-nghiem' }, cache = {}; let docs = {};
const ctx = vm.createContext({
  console, Logger: { log() {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType() { return this; }, getContent: () => s }) },
  Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, getUuid: () => crypto.randomUUID(),
    computeHmacSha256Signature: (s, k) => crypto.createHmac('sha256', k).update(s).digest(), computeDigest: (a, s) => crypto.createHash('sha256').update(s).digest(),
    base64Encode: b => Buffer.from(b).toString('base64'), base64EncodeWebSafe: b => Buffer.from(b).toString('base64url') },
  SpreadsheetApp: { create(name) { const sheets = [mkSheet('Sheet1')], d = { id: 'doc1', getId: () => 'doc1', getUrl: () => 'https://docs.google.com/spreadsheets/d/doc1', getSheets: () => sheets,
    insertSheet(nm) { const s = mkSheet(nm); sheets.push(s); return s; }, getSheetByName: nm => sheets.find(s => s.name === nm) }; docs.doc1 = d; return d; }, openById: id => docs[id] },
});
vm.runInContext(code, ctx);
const call = (method, p, body, token) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ method, path: p, body: body || {}, token: token || '' }) } }).getContent());


module.exports = { ctx, call, docs, props, code };
