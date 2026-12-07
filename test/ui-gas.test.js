// Chạy trang học sinh và trang giáo viên THẬT (jsdom) với KT_API trỏ tới Code.gs giả lập: kiểm tra toàn bộ đường đi từ giao diện đến "Google Sheets".
const { JSDOM } = require('jsdom'), fs = require('fs'), path = require('path');
const { ctx, call, docs, props } = require('./gas-mock');
const pub = f => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
const gasFetch = async (url, o) => ({ ok: true, json: async () => JSON.parse(ctx.doPost({ postData: { contents: o.body } }).getContent()) });
const open = async (f) => { const d = new JSDOM(pub(f), { runScripts: 'dangerously', url: 'https://thay.github.io/kiemtra/' + f, pretendToBeVisual: true, beforeParse(w) { w.KT_API = 'https://script.google.com/macros/s/ABC/exec'; w.fetch = gasFetch; w.AbortController = AbortController; w.scrollTo = () => {}; w.confirm = () => true; } }); await wait(500); return d.window; };
(async () => {
  ctx.setup(); const out = [];
  const tw = await open('teacher.html'), td = tw.document, $t = id => td.getElementById(id);
  $t('pw').value = props.TEACHER_PASSWORD; $t('lgo').click(); await wait(500);
  const bank = { metadata: { exam_code: 'Đề A', exam_title: 'KTĐK', subject: 'Tin học', grade: '3', school: 'Trường A', sections: [{ duration_minutes: 15 }] },
    questions: [1, 2, 3].map(i => ({ id: 'Q' + i, question_type: 'multiple_choice', points: 1, content: 'Câu hỏi ' + i, topic: 'Bài ' + i + ': Chủ đề ' + i, difficulty_level: 'Mức 1', correct_answer: 'A', options: [{ label: 'A', text: 'Đúng' }, { label: 'B', text: 'Sai' }, { label: 'C', text: 'Sai' }] })) };
  $t('jt').value = JSON.stringify(bank); $t('ji').click(); await wait(500);
  out.push('Giáo viên nhập đề → danh sách: ' + [...td.querySelectorAll('#view table tr')].slice(1).map(r => r.cells[0].textContent).join('|'));
  out.push('Hiện liên kết Google Sheets: ' + !!td.querySelector('#view a[href*="docs.google.com"]'));
  const sw = await open('index.html'), sd = sw.document, $s = id => sd.getElementById(id); await wait(500);
  out.push('Học sinh thấy đề từ Drive: ' + $s('examSel').options.length + ' | mode khóa: ' + $s('m-practice').disabled);
  $s('name').value = 'Minh An'; $s('cls').value = '3.1'; $s('start').click(); await wait(600);
  out.push('Vào bài: ' + !sd.getElementById('s-exam').classList.contains('hidden') + ' | ' + $s('who').textContent);
  const pick = l => sd.querySelector('.opt[data-l="' + l + '"]').click(); pick('A'); $s('next').click(); pick('B'); $s('next').click(); pick('A');
  $s('submit').click(); $s('yes').click(); await wait(700);
  out.push('Kết quả: ' + $s('s-result').textContent.replace(/\s+/g, ' ').slice(0, 60));
  const rows = docs.doc1.getSheets()[1].rows; out.push('Hàng trong Google Sheets (Attempts): ' + (rows.length - 1) + ' | điểm ghi: ' + rows[1][7] + '/' + rows[1][8] + ' | lớp: ' + rows[1][3]);
  $t('tabs').querySelector('[data-t=results]').click(); await wait(700);
  out.push('Giáo viên xem kết quả: ' + $t('view').textContent.replace(/\s+/g, ' ').match(/Bài đã nộp.{0,3}/)?.[0] + ' | có Minh An: ' + $t('view').textContent.includes('Minh An'));
  console.log(out.join('\n')); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
