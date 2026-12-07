const fs=require('fs'),path=require('path');
const h=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const core=h.slice(h.indexOf('/*CORE*/'),h.indexOf('/*ENDCORE*/'));
const {norm,T,isAns,scoreQ,gradeAll}=new Function(core+';return {norm,T,isAns,scoreQ,gradeAll};')();
const assert=require('assert');
const mc=(id,c,p=.5)=>({id,question_type:'multiple_choice',correct_answer:c,points:p});
const qs=[mc('a','A'),mc('b','B'),mc('c','C'),mc('d','D'),
 {id:'e',question_type:'short_answer',accepted_answers:['3,5','3.5'],points:1},
 {id:'f',question_type:'fill_blank',blanks:[['máy tính'],['chuột','con chuột']],points:1},
 {id:'g',question_type:'true_false',statements:[{text:'x',correct:true},{text:'y',correct:false}],points:1},
 {id:'h',question_type:'essay',points:2}];
let g=gradeAll(qs,{});assert.equal(g.pts,0);assert.equal(g.blank,8);assert.equal(g.max,5);assert.equal(g.pendingPts,2);
// đổi đáp án nhiều lần: chỉ lấy đáp án cuối
let ans={a:'B'};ans.a='C';ans.a='A';g=gradeAll(qs,ans);assert.equal(g.pts,.5);assert.equal(g.right,1);
// bỏ qua câu: không âm điểm, không trừ
g=gradeAll(qs,{a:'A',c:'C'});assert.equal(g.pts,1);assert.equal(g.blank,6);assert.equal(g.wrong,0);
// sai không bị trừ
g=gradeAll(qs,{a:'B'});assert.equal(g.pts,0);assert.equal(g.wrong,1);
// chuẩn hoá chữ: hoa/thường, khoảng trắng, dấu phẩy thập phân, dấu chấm cuối
g=gradeAll(qs,{e:'  3.5. '});assert.equal(g.pts,1);g=gradeAll(qs,{e:'3,5'});assert.equal(g.pts,1);
assert.equal(scoreQ(qs[4],'4').st,'wrong');
// giữ dấu tiếng Việt: thiếu dấu là sai
assert.equal(scoreQ(qs[5],['may tinh','chuot']).st,'wrong');
assert.equal(scoreQ(qs[5],['Máy  tính','chuột']).st,'right');
assert.equal(scoreQ(qs[5],['máy tính','xx']).pts,.5);assert.equal(scoreQ(qs[5],['máy tính','xx']).st,'part');
// đúng/sai nhiều ý
assert.equal(scoreQ(qs[6],{0:true,1:false}).pts,1);assert.equal(scoreQ(qs[6],{0:true,1:true}).pts,.5);assert.equal(scoreQ(qs[6],{0:true}).pts,.5);
// tự luận: luôn chờ chấm, không có điểm tự động dù có từ khoá
g=gradeAll(qs,{h:'đáp án đúng đầy đủ'});assert.equal(g.pts,0);assert.equal(g.pending,1);assert.equal(g.max,5);
// hết giờ: chấm đúng phần đã lưu
g=gradeAll(qs,{a:'A',b:'B',c:'',e:'3.5'});assert.equal(g.pts,2);assert.equal(g.answered,3);
// sai số thực: 20 x 0,5
const many=Array.from({length:20},(_,i)=>mc('q'+i,'A'));const al={};many.forEach(q=>al[q.id]='A');assert.equal(gradeAll(many,al).pts,10);
// dữ liệu thật
const D=[];

const wrong={};D.forEach(q=>wrong[q.id]=q.correct_answer==='A'?'B':'A');assert.equal(gradeAll(D,wrong).pts,[...D].filter(q=>false).length);
console.log('TẤT CẢ KIỂM THỬ ĐẠT',g.max);
