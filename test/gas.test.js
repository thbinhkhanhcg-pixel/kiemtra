// Kiểm thử Code.gs bằng bản giả lập các dịch vụ Google (Sheets, Properties, Cache, Lock, Utilities).
// Lưu ý: kiểm tra LOGIC; hạn mức, độ trễ và CORS thật chỉ kiểm được sau khi triển khai lên Google.
const assert = require('assert'), vm = require('vm'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { ctx, call, docs, code } = require('./gas-mock');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const core = s => s.slice(s.indexOf('/*CORE*/'), s.indexOf('/*ENDCORE*/'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
ok(core(code) === core(html), 'lõi chấm điểm trong Code.gs trùng với trang web');

(function main() {
  ctx.setup(); ok(docs.doc1.getSheets().map(s => s.name).join() === 'Exams,Attempts,Settings', 'tạo đủ 3 bảng trong Google Sheets');
  // Đăng nhập
  ok(call('GET', '/api/teacher/exams').status === 401, 'API giáo viên cần đăng nhập');
  ok(call('GET', '/api/teacher/exams', {}, '999999999999999.giamao').status === 401, 'token giả bị từ chối');
  ok(call('POST', '/api/teacher/login', { password: 'sai' }).status === 401, 'sai mật khẩu');
  const tok = call('POST', '/api/teacher/login', { password: 'mat-khau-thu-nghiem' }).data.token; ok(tok, 'đăng nhập đúng');
  ok(!code.includes('mat-khau-thu-nghiem'), 'mật khẩu không nằm trong mã');
  const T = (m, p, b) => call(m, p, b, tok);
  // Đề: có ảnh lớn để thử chia ô
  const big = 'data:image/png;base64,' + 'A'.repeat(60000);
  const mc = (id, c, t, o = 3) => ({ id, question_type: 'multiple_choice', points: .5, content: 'Câu ' + id, topic: t, difficulty_level: 'Mức 1', correct_answer: c, options: 'ABCD'.slice(0, o).split('').map(l => ({ label: l, text: 'Đáp án ' + l + ' của ' + id })) });
  const exam = { id: 'e1', title: 'Đề thử', duration_min: 15, kind: 'exam', questions: [Object.assign(mc('q1', 'A', 'Bài 1: Thông tin'), { media: [{ data_uri: big }] }), mc('q2', 'B', 'Bài 2: Xử lí'), mc('q3', 'C', 'Bài 3 & 4: Vận dụng'), mc('q4', 'D', 'Bài 4: Mắt', 4),
    { id: 'q5', question_type: 'short_answer', points: 1, content: '1+2,5?', accepted_answers: ['3,5', '3.5'], topic: 'Bài 1: Thông tin', difficulty_level: 'Mức 2' },
    { id: 'q6', question_type: 'fill_blank', points: 1, content: 'Điền', blanks: [['máy tính'], ['chuột']], topic: 'Bài 3: Phần cứng', difficulty_level: 'Mức 2' },
    { id: 'q7', question_type: 'true_false', points: 1, content: 'Đúng sai', statements: [{ text: 'a', correct: true }, { text: 'b', correct: false }], topic: 'Bài 2: Xử lí', difficulty_level: 'Mức 2' },
    { id: 'q8', question_type: 'essay', points: 2, content: 'Tự luận', topic: 'Bài 2: Xử lí', difficulty_level: 'Mức 3' }] };
  ok(T('POST', '/api/teacher/import', exam).data.id === 'e1', 'nhập đề');
  ok(docs.doc1.getSheets()[0].rows[1].slice(3).filter(Boolean).length === 2, 'đề >45.000 ký tự được chia thành 2 ô');
  ok(T('POST', '/api/teacher/import', { title: 'x', duration_min: 5, questions: [] }).status === 400, 'từ chối đề rỗng');
  const bad = JSON.parse(JSON.stringify(exam)); bad.questions[1].correct_answer = 'Z'; ok(T('PUT', '/api/teacher/exams/e1', bad).status === 400, 'từ chối đáp án không tồn tại');
  // Học sinh
  const L = call('GET', '/api/exams').data; ok(L.length === 1 && L[0].kind === 'exam' && L[0].count === 8, 'danh sách đề công khai');
  ok(call('GET', '/api/exams/e1/practice').status === 403, 'đề thi không cho lấy bản có đáp án');
  ok(call('POST', '/api/exams/e1/start', { name: 'A' }).status === 400, 'thiếu lớp');
  ok(call('POST', '/api/exams/e1/start', { name: 'A', class: '<x>' }).status === 400, 'lớp có ký tự lạ');
  ok(call('POST', '/api/exams/e1/start', { name: ' ', class: '3.1' }).status === 400, 'thiếu tên');
  const st = call('POST', '/api/exams/e1/start', { name: 'HS thử <b>1', class: '3.10' });
  const raw = JSON.stringify(st); ok(st.status === 200 && !/correct_answer|accepted_answers|"correct":/.test(raw), 'không gửi đáp án xuống học sinh');
  ok(st.data.questions[0].media[0].data_uri.length > 60000, 'ảnh vẫn đến học sinh');
  const att = docs.doc1.getSheets()[1].rows[1]; ok(att[2] === 'HS thử b1' && att[3] === '3.10', 'tên làm sạch, lớp 3.10 giữ nguyên');
  // Chấm: q1 đúng, q2 sai, q3 bỏ, q4 đúng, q5 đúng, q6 nửa, q7 đúng, q8 tự luận
  const ans = { q1: 'B', q2: 'C', q4: 'D', q5: '3.5', q6: ['Máy  tính', 'sai'], q7: { 0: true, 1: false }, q8: 'bài viết', FAKE: 'A' };
  ans.q1 = 'A'; ans.q2 = 'A'; ans.q2 = 'C'; // đổi đáp án nhiều lần: chỉ lấy lần cuối
  const sub = call('POST', '/api/attempts/' + st.data.attempt + '/submit', { answers: ans }), r = sub.data.result;
  ok(r.pts === 3.5 && r.max === 5 && r.right === 4 && r.wrong === 2 && r.blank === 1 && r.pending === 1, 'điểm 3,5/5: ' + JSON.stringify(r));
  ok(sub.data.questions[0].correct_answer === 'A' && sub.data.questions[0].media[0].data_uri.length > 60000, 'sau khi nộp có đáp án và ảnh');
  ok(call('POST', '/api/attempts/' + st.data.attempt + '/submit', { answers: { q1: 'B' } }).data.result.pts === 3.5, 'nộp lại không đổi điểm');
  ok(docs.doc1.getSheets()[1].rows[1][5] > 0, 'bài nộp được ghi vào Sheets');
  // Giáo viên xem
  const det = T('GET', '/api/teacher/attempts/' + st.data.attempt).data; ok(det.questions.length === 8 && det.answers.q5 === '3.5', 'xem chi tiết bài');
  const s1 = T('GET', '/api/teacher/stats?exam=e1').data; ok(s1.n === 1 && s1.avg_pct === 70, 'điểm trung bình 70%');
  ok(s1.per_question.find(q => q.id === 'q2').rate === 0 && s1.per_question.find(q => q.id === 'q1').rate === 100 && !s1.per_question.some(q => q.id === 'q8'), 'tỷ lệ đúng từng câu, loại tự luận');
  ok(s1.lessons.some(l => l.key === 'Bài 3'), 'thống kê theo chuyên đề'); ok(T('GET', '/api/teacher/stats?exam=e1&class=3.10').data.n === 1 && T('GET', '/api/teacher/stats?exam=e1&class=5A').data.n === 0, 'lọc theo lớp');
  const csv = T('GET', '/api/teacher/export.csv?exam=e1').csv; ok(csv.includes('Lớp') && csv.includes('3.10') && csv.includes('HS thử b1'), 'xuất CSV');
  ok(T('GET', '/api/teacher/export.csv?exam=e1&type=questions').csv.includes('Tỷ lệ đúng'), 'xuất CSV theo câu');
  // Đảo câu + đảo phương án + chọn 4 câu: nộp đúng theo nhãn của chính lượt thi thì đủ điểm
  const ex2 = T('GET', '/api/teacher/exams/e1').data; Object.assign(ex2, { shuffle_options: true, shuffle_questions: true, pick_count: 4 }); ex2.questions = ex2.questions.filter(q => q.question_type === 'multiple_choice');
  ok(T('PUT', '/api/teacher/exams/e1', ex2).status === 200, 'lưu cấu hình đảo');
  for (let k = 0; k < 12; k++) {
    const a = call('POST', '/api/exams/e1/start', { name: 'HS' + k, class: '3.1' }); ok(a.data.questions.length === 4 && a.data.questions.every(q => q.options.every((o, i) => o.label === 'ABCD'[i])), 'nhãn luôn theo thứ tự');
    const right = {}; T('GET', '/api/teacher/attempts/' + a.data.attempt).data.questions.forEach(q => right[q.id] = q.correct_answer);
    const res = call('POST', '/api/attempts/' + a.data.attempt + '/submit', { answers: right }).data.result; ok(res.pts === 2 && res.right === 4, 'đủ điểm sau khi đảo');
  }
  // Nộp muộn
  const lt = call('POST', '/api/exams/e1/start', { name: 'Muộn', class: '3.1' }); const arow = docs.doc1.getSheets()[1].rows.find(r => r[0] === lt.data.attempt); arow[4] = Date.now() - 3600e3;
  const late = call('POST', '/api/attempts/' + lt.data.attempt + '/submit', { answers: {} }).data.result; ok(late.late === true && late.secs <= 900, 'nộp muộn bị đánh dấu, thời gian bị giới hạn');
  // Loại đề, cài đặt, sao lưu, xóa dữ liệu
  const pr = JSON.parse(JSON.stringify(ex2)); pr.id = 'op1'; pr.kind = 'practice'; T('POST', '/api/teacher/import', pr);
  ok(call('GET', '/api/exams/op1/practice').data.questions[0].correct_answer, 'đề ôn tập trả đáp án'); ok(call('POST', '/api/exams/op1/start', { name: 'A', class: '3.1' }).status === 400, 'đề ôn tập không ghi kết quả');
  ok(call('PUT', '/api/teacher/settings', { title: 'x' }).status === 401, 'học sinh không sửa được cài đặt');
  T('PUT', '/api/teacher/settings', { title: 'THI HỌC KÌ', subtitle: 'Môn <b>Tin', school: 'Trường A' }); const cfg = call('GET', '/api/settings').data; ok(cfg.title === 'THI HỌC KÌ' && cfg.subtitle === 'Môn bTin' && cfg.school === 'Trường A', 'cài đặt chung');
  const bk = T('GET', '/api/teacher/backup').data; T('DELETE', '/api/teacher/exams/op1'); ok(T('GET', '/api/teacher/exams').data.length === 1, 'xóa đề');
  ok(T('POST', '/api/teacher/restore', bk).data.restored === 2 && T('GET', '/api/teacher/exams').data.length === 2, 'khôi phục từ sao lưu');
  ok(T('DELETE', '/api/teacher/attempts?name=' + encodeURIComponent('HS thử b1')).data.deleted === 1, 'xóa dữ liệu theo học sinh');
  ok(T('GET', '/api/teacher/info').data.data_file.includes('docs.google.com'), 'hiện nơi lưu dữ liệu (Google Sheets)');
  const before = T('GET', '/api/teacher/results?exam=e1').data.length; T('DELETE', '/api/teacher/exams/e1'); ok(before > 10 && T('GET', '/api/teacher/results?exam=e1').data.length === 0, 'xóa đề xóa luôn bài làm');
  // Khóa đăng nhập sai nhiều lần
  let last; for (let i = 0; i < 9; i++) last = call('POST', '/api/teacher/login', { password: 'doan' + i }); ok(last.status === 429, 'khóa sau nhiều lần sai');
  console.log('Apps Script: ' + n + ' kiểm tra đạt');
})();
