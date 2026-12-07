/**
 * KIỂM TRA – máy chủ chấm điểm và lưu dữ liệu bằng Google Apps Script.
 * Toàn bộ dữ liệu (đề thi, bài làm, cài đặt) nằm trong MỘT file Google Sheets trong Drive của người triển khai.
 * Mật khẩu giáo viên đặt trong Project Settings > Script properties (TEACHER_PASSWORD), KHÔNG viết trong mã.
 */

/*CORE*/
const norm = s => String(s==null?'':s).normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ').replace(/(\d),(\d)/g,'$1.$2').replace(/[.!?,;:]+$/,'');
const T = q => q.question_type || 'multiple_choice';
function isAns(q,a){
  if(a==null) return false;
  if(Array.isArray(a)) return a.some(x=>norm(x)!=='');
  if(typeof a==='object') return Object.keys(a).length>0;
  return norm(a)!=='';
}
// Chấm MỘT câu từ đáp án cuối cùng. st: right | wrong | part | blank | pending
function scoreQ(q,a){
  const P = q.points||0;
  if(!isAns(q,a)) return {st:'blank',pts:0,p:P};
  const t = T(q); let f;
  if(t==='essay') return {st:'pending',pts:0,p:P};           // tự luận: luôn chờ giáo viên
  if(t==='true_false' && q.statements){
    let c=0; q.statements.forEach((s,i)=>{ if(a[i]!==undefined && !!a[i]===!!s.correct) c++; });
    f = c/q.statements.length;
  } else if(t==='fill_blank'){
    const bl = q.blanks || [q.correct_answer]; let c=0;
    bl.forEach((acc,i)=>{ if([].concat(acc).some(x=>norm(x)===norm((a||[])[i]))) c++; });
    f = c/bl.length;
  } else if(t==='short_answer'){
    f = [].concat(q.accepted_answers||q.correct_answer).some(x=>norm(x)===norm(a)) ? 1 : 0;
  } else f = norm(a)===norm(q.correct_answer) ? 1 : 0;
  return {st:f===1?'right':f===0?'wrong':'part', pts:Math.round(P*f*100)/100, p:P};
}
// Chấm cả bài chỉ dựa trên đáp án cuối cùng => đổi đáp án, bỏ trống, hết giờ đều không làm sai điểm.
function gradeAll(qs,ans){
  const r={pts:0,max:0,pendingPts:0,right:0,wrong:0,blank:0,pending:0,answered:0,total:qs.length,per:{}};
  let cents=0,mc=0,pc=0;
  qs.forEach(q=>{
    const x=scoreQ(q,ans[q.id]); r.per[q.id]=x;
    if(isAns(q,ans[q.id])) r.answered++;
    if(T(q)==='essay'){ pc+=Math.round(x.p*100); if(x.st==='pending') r.pending++; else r.blank++; return; }
    mc+=Math.round(x.p*100); cents+=Math.round(x.pts*100);
    if(x.st==='right') r.right++; else if(x.st==='blank') r.blank++; else r.wrong++;
  });
  r.pts=cents/100; r.max=mc/100; r.pendingPts=pc/100;
  return r;
}
/*ENDCORE*/

var SHEETS = {
  Exams: ['id', 'title', 'updated', 'p0', 'p1', 'p2', 'p3'],
  Attempts: ['id', 'exam_id', 'name', 'cls', 'started', 'submitted', 'secs', 'pts', 'max', 'right', 'wrong', 'blank', 'pending', 'late', 'per', 'b0', 'b1', 'b2', 'b3'],
  Settings: ['k', 'v']
};
var CH = 45000, NP = 4; // một ô Google Sheets tối đa 50.000 ký tự: chia dữ liệu lớn thành tối đa 4 ô

function Err(status, msg) { this.status = status; this.msg = msg; }
function fail(s, m) { throw new Err(s, m); }
function P() { return PropertiesService.getScriptProperties(); }

/* ---------- Cài đặt lần đầu: chạy hàm setup() một lần trong trình soạn thảo Apps Script ---------- */
function setup() {
  var p = P();
  if (!p.getProperty('TEACHER_PASSWORD')) throw new Error('Hãy thêm Script property TEACHER_PASSWORD (Project Settings) rồi chạy lại setup().');
  if (!p.getProperty('SHEET_ID')) {
    var d = SpreadsheetApp.create('KIEMTRA_DULIEU'), first = d.getSheets()[0];
    Object.keys(SHEETS).forEach(function (n, i) {
      var s = i === 0 ? first.setName(n) : d.insertSheet(n);
      s.appendRow(SHEETS[n]); s.setFrozenRows(1);
      var textCols = n === 'Attempts' ? 4 : n === 'Exams' ? 2 : 2; // id, tên, lớp... luôn là văn bản (tránh 3.10 thành 3.1)
      s.getRange(1, 1, s.getMaxRows(), textCols).setNumberFormat('@');
    });
    p.setProperty('SHEET_ID', d.getId());
  }
  if (!p.getProperty('SESSION_SECRET')) p.setProperty('SESSION_SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!settingsRows().length) { setSetting('title', 'KIỂM TRA'); setSetting('subtitle', ''); setSetting('school', ''); }
  Logger.log('Xong. Dữ liệu lưu tại: ' + doc().getUrl());
}
function doc() { var id = P().getProperty('SHEET_ID'); if (!id) fail(500, 'Chưa chạy hàm setup() trong Apps Script.'); return SpreadsheetApp.openById(id); }
function sh(n) { return doc().getSheetByName(n); }
function rows(n) {
  var v = sh(n).getDataRange().getValues(), h = v[0];
  return v.slice(1).map(function (r, i) { var o = { _row: i + 2 }; for (var j = 0; j < h.length; j++) o[h[j]] = r[j]; return o; });
}
function chunks(s) { var a = []; for (var i = 0; i < s.length; i += CH) a.push(s.slice(i, i + CH)); while (a.length < NP) a.push(''); return a; }
function joinParts(o, p) { var s = ''; for (var i = 0; i < NP; i++) s += o[p + i] || ''; return s; }
function withLock(fn) { var l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { l.releaseLock(); } }

/* ---------- Đăng nhập giáo viên ---------- */
function sig(s) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, P().getProperty('SESSION_SECRET'))); }
function mkToken() { var exp = String(Date.now() + 8 * 3600e3); return exp + '.' + sig(exp); }
function same(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
function okToken(t) { var x = String(t || '').split('.'); return x.length === 2 && Number(x[0]) > Date.now() && same(sig(x[0]), x[1]); }
function dig(s) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)); }

/* ---------- Đề thi ---------- */
function rid(n) { var s = ''; while (s.length < n * 2) s += Utilities.getUuid().replace(/-/g, ''); return s.slice(0, n * 2); }
function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function kindOf(e) { return e.kind === 'practice' ? 'practice' : 'exam'; }
function examOf(o) { return JSON.parse(joinParts(o, 'p')); }
function allExams() { return rows('Exams').sort(function (a, b) { return b.updated - a.updated; }).map(examOf); }
function getExam(id) { var r = rows('Exams').filter(function (o) { return String(o.id) === id; })[0]; return r ? examOf(r) : null; }
function putExam(e) {
  var j = JSON.stringify(e); if (j.length > CH * NP) fail(400, 'Đề quá lớn (tối đa khoảng ' + CH * NP / 1000 + ' nghìn ký tự). Hãy giảm kích thước hoặc số ảnh.');
  var row = [e.id, e.title, Date.now()].concat(chunks(j)), ex = rows('Exams').filter(function (o) { return String(o.id) === e.id; })[0];
  if (ex) sh('Exams').getRange(ex._row, 1, 1, row.length).setValues([row]); else sh('Exams').appendRow(row);
}
function total(e) { return Math.round(e.questions.reduce(function (a, q) { return a + (q.points || 0); }, 0) * 100) / 100; }
function validateExam(e) {
  var err = [];
  if (!e || typeof e !== 'object') return ['Dữ liệu đề không hợp lệ.'];
  if (!String(e.title || '').trim()) err.push('Thiếu tên đề.');
  if (!(e.duration_min >= 1 && e.duration_min <= 300)) err.push('Thời lượng phải từ 1 đến 300 phút.');
  if (!Array.isArray(e.questions) || !e.questions.length) return err.concat('Đề cần ít nhất 1 câu hỏi.');
  var ids = {};
  e.questions.forEach(function (q, i) {
    var p = 'Câu ' + (i + 1) + ': ';
    if (!q.id || ids[q.id]) err.push(p + 'mã câu bị trống hoặc trùng.'); ids[q.id] = 1;
    if (!String(q.content || '').trim()) err.push(p + 'thiếu nội dung.');
    if (!(typeof q.points === 'number' && q.points >= 0 && q.points <= 100)) err.push(p + 'điểm phải từ 0 đến 100.');
    var t = T(q);
    if (t === 'multiple_choice') {
      var L = (q.options || []).map(function (o) { return o.label; }), u = {}; L.forEach(function (x) { u[x] = 1; });
      if (L.length < 2 || Object.keys(u).length !== L.length) err.push(p + 'cần ít nhất 2 phương án, nhãn không trùng.');
      else if (L.indexOf(q.correct_answer) < 0) err.push(p + 'đáp án đúng không nằm trong các phương án.');
    } else if (t === 'true_false') { if (!Array.isArray(q.statements) || !q.statements.length) err.push(p + 'thiếu các ý đúng/sai.'); }
    else if (t === 'short_answer') { if (![].concat(q.accepted_answers || q.correct_answer || []).filter(Boolean).length) err.push(p + 'thiếu đáp án chấp nhận.'); }
    else if (t === 'fill_blank') { if (!(q.blanks || (q.correct_answer && [q.correct_answer]) || []).length) err.push(p + 'thiếu đáp án chỗ trống.'); }
    else if (t !== 'essay') err.push(p + 'dạng câu hỏi "' + t + '" chưa được hỗ trợ.');
  });
  return err;
}
function normExam(b, id) {
  var m = b.metadata, e;
  if (m) e = { title: (m.subject || 'Đề') + ' ' + (m.grade || '') + ' – ' + (m.exam_code || '') + ' ' + (m.exam_title || ''), school: m.school || '', subject: m.subject || '', grade: m.grade || '', duration_min: (m.sections && m.sections[0] && m.sections[0].duration_minutes) || 15, questions: b.questions };
  else e = clone(b);
  e.id = id || e.id || 'de-' + rid(4);
  e.title = String(e.title || '').trim().slice(0, 200);
  e.shuffle_questions = !!e.shuffle_questions; e.shuffle_options = !!e.shuffle_options;
  e.pick_count = Math.max(0, +e.pick_count || 0); e.published = e.published !== false; e.kind = e.kind === 'practice' ? 'practice' : 'exam'; delete e.practice;
  e.duration_min = +e.duration_min;
  e.questions = (e.questions || []).map(function (q) { q = clone(q); delete q.needs_teacher_review; delete q.review_flags; q.question_type = T(q); q.points = +q.points; return q; });
  return e;
}
function pubQ(q) {
  var c = clone(q);
  ['correct_answer', 'explanation', 'accepted_answers', 'model_answer'].forEach(function (k) { delete c[k]; });
  if (c.statements) c.statements = c.statements.map(function (s) { return { text: s.text }; });
  if (T(q) === 'fill_blank') c.blanks = (q.blanks || [q.correct_answer]).map(function () { return []; });
  return c;
}
function buildQs(e) {
  var qs = clone(e.questions);
  if (e.pick_count > 0 && e.pick_count < qs.length) { var keep = {}; shuffle(qs.map(function (q) { return q.id; })).slice(0, e.pick_count).forEach(function (i) { keep[i] = 1; }); qs = qs.filter(function (q) { return keep[q.id]; }); }
  if (e.shuffle_questions) qs = shuffle(qs);
  if (e.shuffle_options) qs.forEach(function (q) {
    if (T(q) !== 'multiple_choice') return;
    var L = q.options.map(function (o) { return o.label; }), right = q.options.filter(function (o) { return o.label === q.correct_answer; })[0].text;
    q.options = shuffle(q.options).map(function (o, i) { return { label: L[i], text: o.text }; });
    q.correct_answer = q.options.filter(function (o) { return o.text === right; })[0].label;
  });
  qs.forEach(function (q, i) { q.number = i + 1; });
  return qs;
}
function slim(q) { var c = clone(q); delete c.media; delete c.tables; delete c.formulas; return c; } // ảnh/bảng lấy lại từ đề khi xem lại, tránh tràn ô
function withMedia(snap, exam) {
  var by = {}; (exam ? exam.questions : []).forEach(function (q) { by[q.id] = q; });
  return snap.map(function (q) { var o = by[q.id], c = clone(q); if (o) { ['media', 'tables', 'formulas'].forEach(function (k) { if (o[k]) c[k] = o[k]; }); } return c; });
}

/* ---------- Cài đặt chung ---------- */
function settingsRows() { return rows('Settings'); }
function getSettings() { var o = { title: 'KIỂM TRA', subtitle: '', school: '' }; settingsRows().forEach(function (r) { o[r.k] = String(r.v); }); return o; }
function setSetting(k, v) {
  var ex = settingsRows().filter(function (r) { return r.k === k; })[0];
  if (ex) sh('Settings').getRange(ex._row, 1, 1, 2).setValues([[k, v]]); else sh('Settings').appendRow([k, v]);
}
function cleanLine(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 150); }
function cleanName(s) { return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60); }
function cleanClass(s) { s = String(s || '').trim().toUpperCase(); return /^[0-9A-Z][0-9A-Z.\-\/]{0,11}$/.test(s) ? s : ''; }

/* ---------- Bài làm ---------- */
function attemptRows(examId) { return rows('Attempts').filter(function (r) { return (!examId || String(r.exam_id) === examId); }); }
function findAttempt(id) { return rows('Attempts').filter(function (r) { return String(r.id) === id; })[0]; }
function blobOf(o) { var s = joinParts(o, 'b'); return s ? JSON.parse(s) : {}; }
function fitBlob(snap, ans) {
  var tries = [{ snap: snap, answers: ans }, { snap: snap, answers: trimAns(ans) }, { snap: snap, answers: {} }];
  for (var i = 0; i < tries.length; i++) { var j = JSON.stringify(tries[i]); if (j.length <= CH * NP) return chunks(j); }
  fail(400, 'Bài làm quá lớn.');
}
function trimAns(a) { var o = {}; Object.keys(a).forEach(function (k) { o[k] = typeof a[k] === 'string' ? a[k].slice(0, 300) : a[k]; }); return o; }
function rowOut(r) {
  var max = Number(r.max) || 0, pts = Number(r.pts) || 0;
  return { id: String(r.id), exam_id: String(r.exam_id), name: String(r.name), cls: String(r.cls || ''), submitted: Number(r.submitted), secs: Number(r.secs), pts: pts, max: max, pct: max ? Math.round(pts / max * 1000) / 10 : 0, right: Number(r.right), wrong: Number(r.wrong), blank: Number(r.blank), pending: Number(r.pending), late: Number(r.late) === 1 };
}
function done(r) { return r.submitted !== '' && r.submitted != null; }

var LES = /^Bài\s*([\d\s&]+):/;
function lessonKeys(t) { var m = String(t || '').match(LES); return ((m ? m[1] : '').match(/\d+/g) || []).map(function (n) { return 'Bài ' + n; }); }
function stats(examId, cls) {
  var rs = attemptRows(examId).filter(done).filter(function (r) { return !cls || String(r.cls) === cls; }), n = rs.length;
  var pcts = rs.map(function (r) { return Number(r.max) ? Number(r.pts) / Number(r.max) * 100 : 0; }), dist = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  pcts.forEach(function (p) { dist[Math.min(9, Math.floor(p / 10))]++; });
  var pq = {}, ls = {}, lv = {};
  rs.forEach(function (r) {
    var per = JSON.parse(r.per || '{}');
    Object.keys(per).forEach(function (id) {
      var x = per[id]; if (!x || x.e) return;
      var a = pq[id] || (pq[id] = { id: id, content: x.c || '', topic: x.t || '', level: x.l || '', n: 0, right: 0, blank: 0 });
      a.n++; if (x.st === 'right') a.right++; if (x.st === 'blank') a.blank++;
      function add(m, k) { var o = m[k] || (m[k] = { key: k, got: 0, max: 0 }); o.got += x.pts; o.max += x.p; }
      lessonKeys(x.t).forEach(function (k) { add(ls, k); }); if (x.l) add(lv, x.l);
    });
  });
  function f(m) { return Object.keys(m).map(function (k) { return m[k]; }).filter(function (o) { return o.max > 0; }).map(function (o) { return { key: o.key, rate: Math.round(o.got / o.max * 1000) / 10 }; }).sort(function (a, b) { return a.rate - b.rate; }); }
  var sum = pcts.reduce(function (a, b) { return a + b; }, 0);
  return { n: n, avg_pct: n ? Math.round(sum / n * 10) / 10 : null, max_pct: n ? Math.max.apply(null, pcts) : null, min_pct: n ? Math.min.apply(null, pcts) : null,
    avg_secs: n ? Math.round(rs.reduce(function (a, r) { return a + Number(r.secs); }, 0) / n) : null, distribution: dist,
    per_question: Object.keys(pq).map(function (k) { var a = pq[k]; a.rate = Math.round(a.right / a.n * 1000) / 10; return a; }), lessons: f(ls), levels: f(lv) };
}
function csvCell(v) { v = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function csv(rs) { return rs.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }

/* ---------- Bộ định tuyến (cùng giao diện API với server.js) ---------- */
function parseQuery(path) {
  var i = path.indexOf('?'), q = {}; if (i < 0) return { p: path, q: q };
  path.slice(i + 1).split('&').forEach(function (kv) { var a = kv.split('='); if (a[0]) q[decodeURIComponent(a[0])] = decodeURIComponent((a[1] || '').replace(/\+/g, ' ')); });
  return { p: path.slice(0, i), q: q };
}
var ok = function (d) { return { status: 200, data: d }; };
function route(M, rawPath, b, token) {
  var u = parseQuery(String(rawPath)), p = u.p, q = u.q, m;
  if (p === '/api/health') return ok({ ok: true });
  if (p === '/api/settings' && M === 'GET') return ok(getSettings());
  if (p === '/api/exams' && M === 'GET') return ok(allExams().filter(function (e) { return e.published; }).map(function (e) {
    return { id: e.id, title: e.title, school: e.school, subject: e.subject, grade: e.grade, duration_min: e.duration_min, count: e.pick_count > 0 ? Math.min(e.pick_count, e.questions.length) : e.questions.length, kind: kindOf(e) }; }));
  if ((m = p.match(/^\/api\/exams\/([\w-]+)\/start$/)) && M === 'POST') {
    var e = getExam(m[1]), name = cleanName(b.name);
    if (!e || !e.published) fail(404, 'Không tìm thấy đề.');
    if (kindOf(e) === 'practice') fail(400, 'Đề ôn tập không ghi kết quả. Hãy dùng chế độ Ôn luyện.');
    if (!name) fail(400, 'Cần nhập tên hoặc mã học sinh.');
    var cls = cleanClass(b['class']); if (!cls) fail(400, 'Lớp không hợp lệ (ví dụ: 3.1).');
    var qs = buildQs(e), id = rid(16), blob = fitBlob(qs.map(slim), {});
    sh('Attempts').appendRow([id, e.id, name, cls, Date.now(), '', '', '', '', '', '', '', '', '', ''].concat(blob));
    return ok({ attempt: id, exam: { id: e.id, title: e.title, duration_min: e.duration_min }, questions: qs.map(pubQ) });
  }
  if ((m = p.match(/^\/api\/exams\/([\w-]+)\/practice$/)) && M === 'GET') {
    var pe = getExam(m[1]); if (!pe || !pe.published) fail(404, 'Không tìm thấy đề.');
    if (kindOf(pe) !== 'practice') fail(403, 'Đây là đề thi, chỉ làm ở chế độ Bài thi.');
    return ok({ exam: { id: pe.id, title: pe.title, duration_min: pe.duration_min }, questions: buildQs(pe) });
  }
  if ((m = p.match(/^\/api\/attempts\/(\w+)\/submit$/)) && M === 'POST') return submit(m[1], b);
  if (p === '/api/teacher/login' && M === 'POST') {
    var cache = CacheService.getScriptCache();
    if (Number(cache.get('login_fails') || 0) >= 8) fail(429, 'Nhập sai nhiều lần. Hãy thử lại sau 10 phút.');
    if (!same(dig(String(b.password || '')), dig(P().getProperty('TEACHER_PASSWORD') || ''))) { cache.put('login_fails', String(Number(cache.get('login_fails') || 0) + 1), 600); fail(401, 'Mật khẩu không đúng.'); }
    cache.remove('login_fails'); return ok({ token: mkToken() });
  }
  if (p.indexOf('/api/teacher/') !== 0) fail(404, 'Không tìm thấy.');
  if (!okToken(token)) fail(401, 'Cần đăng nhập giáo viên.');
  return teacher(M, p, q, b);
}
function submit(id, b) {
  return withLock(function () {
    var r = findAttempt(id); if (!r) fail(404, 'Không tìm thấy bài làm.');
    var e = getExam(String(r.exam_id)), dur = (e ? e.duration_min : 15) * 60, bl = blobOf(r), snap = bl.snap || [];
    if (done(r)) { var ro = rowOut(r); ro.answered = Object.keys(bl.answers || {}).length; ro.total = snap.length; ro.at = ro.submitted; return ok({ result: ro, questions: withMedia(snap, e) }); }
    var ans = {}; snap.forEach(function (qq) { var a = (b.answers || {})[qq.id]; if (a == null) return; if (typeof a === 'string') ans[qq.id] = a.slice(0, 4000); else if (typeof a === 'object') ans[qq.id] = a; });
    var now = Date.now(), el = Math.round((now - Number(r.started)) / 1000), late = el > dur + 20 ? 1 : 0, g = gradeAll(snap, ans), secs = Math.min(el, dur);
    var per = {}; snap.forEach(function (qq) { var x = g.per[qq.id]; per[qq.id] = { st: x.st, pts: x.pts, p: x.p, t: qq.topic || '', l: qq.difficulty_level || '', c: String(qq.content || '').slice(0, 90), e: T(qq) === 'essay' ? 1 : 0 }; });
    var perS = JSON.stringify(per); if (perS.length > CH) { Object.keys(per).forEach(function (k) { per[k].c = ''; }); perS = JSON.stringify(per); }
    var row = [now, secs, g.pts, g.max, g.right, g.wrong, g.blank, g.pending, late, perS].concat(fitBlob(snap, ans));
    sh('Attempts').getRange(r._row, 6, 1, row.length).setValues([row]);
    return ok({ result: { id: id, name: String(r.name), pts: g.pts, max: g.max, right: g.right, wrong: g.wrong, blank: g.blank, pending: g.pending, answered: g.answered, total: g.total, secs: secs, late: !!late, at: now }, questions: withMedia(snap, e) });
  });
}
function teacher(M, p, q, b) {
  var m;
  if (p === '/api/teacher/info' && M === 'GET') return ok({ data_file: doc().getUrl(), exams: rows('Exams').length, attempts: attemptRows('').filter(done).length });
  if (p === '/api/teacher/backup' && M === 'GET') return ok({ version: 1, exported: new Date().toISOString(), exams: allExams(), settings: getSettings() });
  if (p === '/api/teacher/exams' && M === 'GET') {
    var c = {}; attemptRows('').filter(done).forEach(function (r) { c[r.exam_id] = (c[r.exam_id] || 0) + 1; });
    return ok(allExams().map(function (e) { return { id: e.id, title: e.title, published: e.published, kind: kindOf(e), duration_min: e.duration_min, count: e.questions.length, total_points: total(e), attempts: c[e.id] || 0 }; }));
  }
  if (p === '/api/teacher/results' && M === 'GET') return ok(attemptRows(q.exam).filter(done).sort(function (a, c2) { return c2.submitted - a.submitted; }).map(rowOut));
  if (p === '/api/teacher/stats' && M === 'GET') return ok(stats(q.exam, cleanClass(q['class'])));
  if ((m = p.match(/^\/api\/teacher\/attempts\/(\w+)$/)) && M === 'GET') {
    var r = findAttempt(m[1]); if (!r) fail(404, 'Không tìm thấy.');
    var bl = blobOf(r), o = rowOut(r); o.answers = bl.answers || {}; o.per = JSON.parse(r.per || '{}'); o.questions = withMedia(bl.snap || [], getExam(String(r.exam_id))); return ok(o);
  }
  if (p === '/api/teacher/export.csv' && M === 'GET') {
    var id = q.exam, e = getExam(id), cls = cleanClass(q['class']), type = q.type || 'results';
    if (type === 'questions') return { status: 200, csv: csv([['Mã câu', 'Nội dung', 'Chuyên đề', 'Mức độ', 'Số lượt', 'Số lượt đúng', 'Số lượt bỏ trống', 'Tỷ lệ đúng (%)']].concat(stats(id, cls).per_question.map(function (x) { return [x.id, x.content, x.topic, x.level, x.n, x.right, x.blank, x.rate]; }))) };
    var rs = attemptRows(id).filter(done).filter(function (r2) { return !cls || String(r2.cls) === cls; }).sort(function (a, c2) { return a.submitted - c2.submitted; });
    return { status: 200, csv: csv([['Thời điểm nộp', 'Tên/Mã học sinh', 'Lớp', 'Đề', 'Điểm', 'Điểm tối đa', 'Đúng', 'Chưa đúng', 'Chưa trả lời', 'Chờ chấm', 'Thời gian (giây)', 'Nộp muộn']]
      .concat(rs.map(function (r2) { return [new Date(Number(r2.submitted)).toISOString(), r2.name, r2.cls, e ? e.title : id, r2.pts, r2.max, r2.right, r2.wrong, r2.blank, r2.pending, r2.secs, Number(r2.late) ? 'Có' : 'Không']; }))) };
  }
  if ((m = p.match(/^\/api\/teacher\/exams\/([\w-]+)$/)) && M === 'GET') { var ge = getExam(m[1]); if (!ge) fail(404, 'Không tìm thấy đề.'); return ok(ge); }
  // ---- các thao tác ghi: khóa để không ghi chồng nhau ----
  return withLock(function () {
    if (p === '/api/teacher/settings' && M === 'PUT') { setSetting('title', cleanLine(b.title) || 'KIỂM TRA'); setSetting('subtitle', cleanLine(b.subtitle)); setSetting('school', cleanLine(b.school)); return ok(getSettings()); }
    if (p === '/api/teacher/import' && M === 'POST') { var e = normExam(b), er = validateExam(e); if (er.length) fail(400, er.join(' ')); putExam(e); return ok({ id: e.id }); }
    if (p === '/api/teacher/restore' && M === 'POST') {
      if (!Array.isArray(b.exams) || !b.exams.length) fail(400, 'File sao lưu không có đề nào.');
      var list = b.exams.map(function (x) { return normExam(x, x.id); }), bad = list.map(validateExam).filter(function (x) { return x.length; })[0]; if (bad) fail(400, bad.join(' '));
      list.forEach(putExam);
      if (b.settings) ['title', 'subtitle', 'school'].forEach(function (k) { if (b.settings[k] != null) setSetting(k, cleanLine(b.settings[k])); });
      return ok({ restored: list.length });
    }
    if ((m = p.match(/^\/api\/teacher\/exams\/([\w-]+)$/))) {
      if (M === 'PUT') { var n = normExam(b, m[1]), er2 = validateExam(n); if (er2.length) fail(400, er2.join(' ')); putExam(n); return ok({ ok: true }); }
      if (M === 'DELETE') { delRows('Attempts', function (r) { return String(r.exam_id) === m[1]; }); delRows('Exams', function (r) { return String(r.id) === m[1]; }); return ok({ ok: true }); }
    }
    if ((m = p.match(/^\/api\/teacher\/attempts\/(\w+)$/)) && M === 'DELETE') { delRows('Attempts', function (r) { return String(r.id) === m[1]; }); return ok({ ok: true }); }
    if (p === '/api/teacher/attempts' && M === 'DELETE') {
      if (q.name) return ok({ deleted: delRows('Attempts', function (r) { return String(r.name) === q.name; }) });
      var d = Number(q.older_than_days); if (d > 0) return ok({ deleted: delRows('Attempts', function (r) { return Number(r.started) < Date.now() - d * 864e5; }) });
      fail(400, 'Cần tham số name hoặc older_than_days.');
    }
    fail(404, 'Không tìm thấy.');
  });
}
function delRows(name, pred) { var rs = rows(name).filter(pred), s = sh(name); for (var i = rs.length - 1; i >= 0; i--) s.deleteRow(rs[i]._row); return rs.length; }

/* ---------- Điểm vào của Web app ---------- */
function doPost(e) {
  var out;
  try { var req = JSON.parse(e.postData.contents); out = route(String(req.method || 'GET').toUpperCase(), req.path || '', req.body || {}, req.token || ''); }
  catch (x) { out = x instanceof Err ? { status: x.status, error: x.msg } : { status: 500, error: 'Lỗi máy chủ: ' + (x && x.message) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput(JSON.stringify({ ok: true, name: 'KIEMTRA API' })).setMimeType(ContentService.MimeType.JSON); }
