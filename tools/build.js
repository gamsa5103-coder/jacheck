// 자체점검 도우미 만들기: data/*.json + template/app.html -> dist/자체점검도우미.html
// 사용: node tools/build.js   (Node.js만 있으면 됨, 추가 설치 없음)
const fs=require('fs'),path=require('path');
const R=p=>path.join(__dirname,'..',p);
function makeDataJS(d){
  const s=d.settings;
  const items=d.items.map(it=>Object.assign({},it,{n:(d.cases[it.id]||[]).length}));
  const V={VERSION:s.VERSION,ROLES:d.roles,WHEN:s.WHEN,ITEMS:items,REFS:d.refs,CASES:d.cases,HOLIDAYS:s.HOLIDAYS,HOLNAME:s.HOLNAME,DEPTS:s.DEPTS};
  return '/* 자체점검 도우미 기준 데이터 (자동 생성: tools/build.js) */\n'+Object.entries(V).map(([k,v])=>`const ${k} = ${JSON.stringify(v)};`).join('\n')+'\n';
}
function check(d){
  const err=[],ids=new Set(),roles=new Set(d.roles.map(r=>r.id)),whens=new Set((d.settings.WHEN||[]).map(w=>w.id));
  for(const it of d.items){
    if(!it.id||ids.has(it.id))err.push('항목 번호가 비었거나 겹칩니다: '+it.id);ids.add(it.id);
    if(!roles.has(it.role))err.push(`${it.id}: 없는 업무(${it.role})`);
    if(whens.size&&!whens.has(it.when))err.push(`${it.id}: 없는 주기(${it.when})`);
    if(!it.t)err.push(`${it.id}: 제목이 없습니다`);
    for(const r of it.refs||[])if(!d.refs[r])err.push(`${it.id}: 없는 근거(${r})`);
  }
  return err;
}
function build(d,tpl){return tpl.replace('/*DATAJS*/',()=>makeDataJS(d));}
if(typeof module!=='undefined')module.exports={makeDataJS,check,build};
if(require.main===module){
  const d={settings:JSON.parse(fs.readFileSync(R('data/settings.json'))),roles:JSON.parse(fs.readFileSync(R('data/roles.json'))),items:JSON.parse(fs.readFileSync(R('data/items.json'))),refs:JSON.parse(fs.readFileSync(R('data/refs.json'))),cases:JSON.parse(fs.readFileSync(R('data/cases.json')))};
  const e=check(d);if(e.length){console.error('오류:\n'+e.join('\n'));process.exit(1);}
  fs.mkdirSync(R('dist'),{recursive:true});
  const out=build(d,fs.readFileSync(R('template/app.html'),'utf8'));
  fs.writeFileSync(R('dist/자체점검도우미.html'),out);
  console.log('만들었습니다: dist/자체점검도우미.html',d.items.length+'개 항목',Buffer.byteLength(out)+' bytes');
}
