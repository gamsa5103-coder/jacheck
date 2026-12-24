/* 개정 법령 파일(국가법령정보센터 '한글' 저장 파일, HWPML)을 읽어 근거 조문을 새 조문으로 바꾸는 기능.
   관리 화면(index.html)과 시험(node)에서 함께 씁니다. */
(function(root){
'use strict';
const unesc=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;|&#160;/g,' ').replace(/&#(\d+);/g,(m,n)=>String.fromCharCode(+n)).replace(/&amp;/g,'&');
const norm=s=>String(s||'').replace(/[「」『』\s]/g,'').replace(/[·ㆍ‧∙]/g,'·').replace(/\(약칭:.*$/,'');

// 1. HWPML -> {name, eff, arts:{'제1조':'...'}}
function parseHwpml(xml){
  if(!/<HWPML|<P\b/i.test(xml))throw new Error('국가법령정보센터에서 "한글"로 저장한 파일이 아닙니다. 법령 화면의 저장 > 한글(HWP)로 받은 파일을 올리십시오.');
  const paras=[];
  for(const m of xml.matchAll(/<P\b[^>]*>([\s\S]*?)<\/P>/g)){
    let t='';for(const c of m[1].matchAll(/<CHAR[^>]*>([\s\S]*?)<\/CHAR>/g))t+=c[1];
    t=unesc(t.replace(/<[^>]+>/g,'')).replace(/\u00a0/g,' ').trim();if(t)paras.push(t);
  }
  const all=unesc(xml.replace(/<[^>]+>/g,' '));
  const em=all.match(/\[\s*시행\s*(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s*\]/);
  const eff=em?`${em[1]}. ${+em[2]}. ${+em[3]}.`:'';
  let name=(paras[0]||'').replace(/\(\s*약칭\s*:.*$/,'').trim();
  const arts={};let cur=null;
  for(const t of paras){
    const m=t.match(/^(제\d+조(?:의\d+)?)\s*\(/);
    if(m){cur=m[1];if(arts[cur]){cur=null;continue}arts[cur]=t;continue}
    if(/^부\s*칙/.test(t))break;
    if(cur)arts[cur]+='\n'+t;
  }
  return {name,eff,arts};
}

// 2. 조문 정리: 개정 표시·장 제목 빼기
function cleanArt(t){
  return t.split('\n').map(l=>l.replace(/\s*<(개정|신설|타법개정|전문개정|본조신설|제목개정|일부개정|종전)[^>]*>/g,'').replace(/\s*\[(전문개정|본조신설|제목개정|종전|시행일|타법개정|일부개정)[^\]]*\]/g,'').trimEnd())
    .filter(l=>l.trim()&&!/^제\d+(장|절|관)(\s|$)/.test(l.trim()));
}
// 제목 줄에 ①이 붙어 있으면 둘로 나눔
function splitTitle(lines){
  const out=[];for(const l of lines){const m=l.match(/^(제\d+조(?:의\d+)?\([^)]*\))\s*([①-⑳].*)$/);if(m){out.push({t:m[1],join:true});out.push({t:m[2]})}else out.push({t:l})}return out;
}
// 각 줄에 위치 이름 붙이기 (조제목 / ①항 / 1호 / 가목 / 1)
function keyed(lines){
  let h='',ho='',mok='';const res=[];
  for(const o of lines){const l=o.t.trim();let k;
    if(/^제\d+조(?:의\d+)?\(/.test(l)){k='T';h=ho=mok=''}
    else if(/^[①-⑳]/.test(l)){h=l[0];ho=mok='';k=h}
    else if(/^\d+(?:의\d+)?\./.test(l)){ho=l.match(/^\d+(?:의\d+)?/)[0];mok='';k=h+'|'+ho}
    else if(/^[가-하]\./.test(l)){mok=l[0];k=h+'|'+ho+'|'+mok}
    else if(/^\d+\)|^[가-하]\)/.test(l)){k=h+'|'+ho+'|'+mok+'|'+l.match(/^[^)]+\)/)[0]}
    else k=h+'|'+ho+'|'+mok+'|글';
    res.push({...o,k:k,t:l});}
  return res;
}
function dice(a,b){a=a.replace(/\s/g,'');b=b.replace(/\s/g,'');if(a===b)return 1;if(a.length<2||b.length<2)return 0;
  const m=new Map();for(let i=0;i<a.length-1;i++){const g=a.substr(i,2);m.set(g,(m.get(g)||0)+1)}
  let n=0;for(let i=0;i<b.length-1;i++){const g=b.substr(i,2);const c=m.get(g);if(c){n++;m.set(g,c-1)}}return 2*n/(a.length+b.length-2);}
const stripHL=s=>s.replace(/\[\[|\]\]/g,'');

// 3. 예전 근거 글(밑줄 포함, 일부 항만 남긴 것)을 새 조문으로 다시 만들기
function remap(oldText,newArt){
  const notes=[];
  const hls=[...new Set([...oldText.matchAll(/\[\[([\s\S]+?)\]\]/g)].map(m=>m[1]))];
  const tail=/\(이하 생략[^)]*\)\s*$/.test(oldText.trim())?oldText.trim().match(/⋯?\s*\(이하 생략[^)]*\)\s*$/)[0]:'';
  const junk=l=>!l.trim()||/^제\d+(장|절|관)(\s|$)/.test(l.trim())||/^\[(종전|전문개정|본조신설|제목개정|시행일|타법개정)/.test(l.trim());
  const oldLines=oldText.replace(/⋯?\s*\(이하 생략[^)]*\)\s*$/,'').split('\n').filter(l=>!junk(l));
  const oldK=keyed(splitTitle(oldLines.map(stripHL)));
  const newK=keyed(splitTitle(cleanArt(newArt)));
  const used=new Set();const out=[];let weak=0;
  for(const o of oldK){
    if(/^⋯$/.test(o.t)){out.push({t:'⋯'});continue}
    let i=newK.findIndex((n,j)=>!used.has(j)&&n.k===o.k);
    if(i<0||dice(newK[i].t,o.t)<0.35){const best=newK.map((n,j)=>[j,used.has(j)?0:dice(n.t,o.t)]).sort((a,b)=>b[1]-a[1])[0];if(best&&best[1]>=0.5)i=best[0];else i=-1;}
    if(i<0){notes.push('찾지 못한 줄: '+o.t.slice(0,40));out.push({t:o.t,join:o.join,miss:true});continue}
    used.add(i);if(dice(newK[i].t,o.t)<0.6)weak++;out.push({t:newK[i].t,join:o.join});
  }
  let lines=[];for(let i=0;i<out.length;i++){if(out[i].join&&out[i+1]){lines.push(out[i].t+' '+out[i+1].t);i++}else lines.push(out[i].t)}
  let text=lines.join('\n')+(tail?'\n'+tail.trim():'');
  for(const h of hls){const p=text.indexOf(h);if(p<0)notes.push('밑줄 문구가 새 조문에 없습니다: "'+h.slice(0,30)+'" → 새 조문 칸에서 바뀐 문구를 [[ ]]로 감싼 뒤 체크하십시오');else text=text.slice(0,p)+'[['+h+']]'+text.slice(p+h.length)}
  const extra=/⋯|이하 생략/.test(oldText)?0:newK.filter((n,j)=>!used.has(j)&&/^[①-⑳]$/.test(n.k)&&!oldK.some(o=>o.k===n.k)).length;
  if(weak)notes.push('많이 바뀐 줄 '+weak+'개: 확인 필요');
  const changed=stripHL(text).replace(/\s/g,'')!==stripHL(oldText.split('\n').filter(l=>!junk(l)).join('\n')).replace(/\s/g,'');
  return {text,changed,notes,extra};
}

// 4. 올린 법령으로 근거 목록 갱신안 만들기
function plan(law,refs){
  const res=[];const ln=norm(law.name);
  for(const [k,r] of Object.entries(refs)){
    if(norm(r.name)!==ln)continue;
    const art=(r.art||'').trim();
    if(!/^제\d+조(?:의\d+)?$/.test(art)){res.push({k,art,status:'manual',notes:['별표·여러 조문은 직접 고치십시오']});continue}
    const na=law.arts[art];
    if(!na){res.push({k,art,status:'missing',notes:['새 법령에 '+art+'가 없습니다 (삭제되었거나 번호가 바뀜)']});continue}
    if(/^제\d+조(?:의\d+)?\s*삭제/.test(na.trim())){res.push({k,art,status:'missing',notes:[art+'가 삭제되었습니다']});continue}
    const m=remap(r.text||'',na);
    res.push({k,art,status:m.notes.length?'check':(m.changed?'changed':'same'),text:m.text,notes:m.notes,extra:m.extra,eff:law.eff,old:r.text,oldEff:r.eff});
  }
  return res;
}
const api={parseHwpml,cleanArt,remap,plan,norm,dice};
if(typeof module!=='undefined')module.exports=api;else root.LawSync=api;
})(this);
