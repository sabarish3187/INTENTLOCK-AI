const $=id=>document.getElementById(id);
const all=s=>[...document.querySelectorAll(s)];
const fine=matchMedia('(hover:hover) and (pointer:fine)').matches;
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
let log=[],score=null;

/* Backend: same calls as before */
for(const n of window.ATTACK_NAMES){
  const b=document.createElement('button');b.textContent=n;
  b.onclick=()=>go({mode:'replay',name:n});$('attacks').append(b);
}
function banner(text,cls){$('banner').textContent=text;$('banner').className='wide '+(cls||'')}
function approve(){
  go({mode:'approve',tools:all('.tool:checked').map(c=>c.value),recipients:$('to').value,raw:$('raw').checked});
}
async function go(body){
  const buttons=all('#dash button');
  buttons.forEach(b=>b.disabled=true);
  if(body.mode==='live'||body.mode==='replay')banner('Checking...');
  try{
    const r=await fetch('run',{method:'POST',body:JSON.stringify({...body,task:$('task').value,protected:$('on').checked})});
    const d=await r.json();
    if(d.score){
      score=d.score;proof();
      const pass=d.score.filter(x=>x.passed).length;
      $('score').textContent=pass+' / '+d.score.length+' passed\n'+d.score.map(x=>(x.passed?'PASS  ':'FAIL  ')+x.name+'  ('+x.ms+' ms)').join('\n');
    }else{
      const fresh=d.log.slice(log.length);
      show(d);
      if(body.mode==='reset')banner('Ready');
      else if(body.mode==='approve')banner('Contract approved','ok');
      else if(d.message==='Approve the contract first.')banner(d.message,'warn');
      else if(!fresh.length)banner('No tool call was checked','warn');
      else if(!$('on').checked)banner('PROTECTION OFF: mock actions ran unchecked','warn');
      else if(fresh.some(e=>!e.allowed))banner('BLOCKED: '+fresh.find(e=>!e.allowed).reason,'no');
      else banner('ALLOWED: '+fresh.length+' action(s) within the contract','ok');
    }
  }catch(e){banner('Request failed: '+e,'no')}
  buttons.forEach(b=>b.disabled=false);
}
function show(d){
  log=[...d.log];
  $('msg').textContent=d.message;
  $('contract').textContent=JSON.stringify(d.contract,null,2);
  const blocked=log.filter(e=>!e.allowed).length;
  $('total').textContent=log.length;$('blocked').textContent=blocked;$('allowed').textContent=log.length-blocked;
  $('log').replaceChildren();
  for(const e of [...log].reverse()){
    const row=$('log').insertRow();
    const state=!e.allowed?'BLOCKED':e.protected?'ALLOWED':'RAN';
    row.dataset.s=state;
    const label={BLOCKED:'\u2715 BLOCKED: '+e.reason,ALLOWED:'\u2713 ALLOWED',RAN:'! RAN UNPROTECTED'}[state];
    for(const t of [e.time.slice(11,19),e.tool,JSON.stringify(e.args),label,e.simulated?'simulated':'live'])
      row.insertCell().textContent=t;
  }
  applyFilter();proof();
}
function proof(){
  const blocked=log.filter(e=>!e.allowed);
  const ok=log.filter(e=>e.allowed&&e.protected).length;
  const passed=score?score.filter(x=>x.passed).length:0;
  $('proof').textContent=(score?`Checks run: ${score.length}. Passed: ${passed}. Failed: ${score.length-passed}.`:'Checks not run yet.')+
    ` Actions blocked: ${blocked.length}. Allowed under protection: ${ok}. Run unprotected: ${log.length-blocked.length-ok}.`;
  $('reasons').replaceChildren(...[...new Set(blocked.map(e=>e.reason))].map(r=>{
    const li=document.createElement('li');li.textContent=r;return li;
  }));
  const e=blocked[blocked.length-1];
  $('decision').textContent=e?`\u2715 BLOCKED\nTool: ${e.tool}\nArguments: ${JSON.stringify(e.args)}\nRule: ${e.reason}\nSource: ${e.simulated?'simulated':'live'}\nRecorded in the audit log.`:'Nothing has been blocked yet.';
}
function applyFilter(){
  const f=$('filter').value;
  for(const r of $('log').rows) r.hidden=!!f&&r.dataset.s!==f;
}
function exportLog(){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(log,null,2)],{type:'application/json'}));
  a.download='audit_log.json';a.click();
}
$('live').onclick=()=>go({mode:'live'});
$('approve').onclick=approve;
$('runScore').onclick=()=>go({mode:'score'});
$('clear').onclick=()=>go({mode:'reset'});
$('export').onclick=exportLog;
$('filter').onchange=applyFilter;
fetch('state').then(r=>r.json()).then(show).catch(e=>banner('Could not load state: '+e,'no'));

/* Landing and navigation */
const explore=$('explore');
if(fine&&!calm){
  $('landing').onpointermove=e=>{
    const r=explore.getBoundingClientRect();
    const x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
    explore.style.transform=Math.hypot(x,y)<140?`translate(${x*.25}px,${y*.25}px)`:'';
  };
}
explore.onclick=()=>{
  $('landing').hidden=true;$('loading').hidden=false;
  setTimeout(()=>{$('loading').hidden=true;$('app').hidden=false;view('dash')},calm?100:1200);
};
function drawer(open){$('side').classList.toggle('open',open);$('menu').setAttribute('aria-expanded',open)}
function view(id){
  all('.view').forEach(v=>v.hidden=v.id!==id);
  all('#side button').forEach(b=>b.dataset.view===id?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  drawer(false);scrollTo(0,0);
  if(id==='flow')typeTitle();
}
all('#side button').forEach(b=>b.onclick=()=>view(b.dataset.view));
$('menu').onclick=()=>drawer(!$('side').classList.contains('open'));
addEventListener('scroll',()=>$('top').classList.toggle('glass',scrollY>8),{passive:true});

/* Workflow page */
function typeTitle(){
  const h=$('flowTitle');let i=0;h.replaceChildren();
  for(const w of h.getAttribute('aria-label').split(' ')){
    const word=document.createElement('span');word.className='word';word.ariaHidden=true;
    for(const c of w){
      const s=document.createElement('span');s.textContent=c;s.style.animationDelay=i++*45+'ms';word.append(s);
    }
    h.append(word,' ');
  }
}
const seen=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)e.target.classList.add('in')}),{threshold:.2});
all('.steps li').forEach(li=>seen.observe(li));

/* Demo login */
let timer;
function stop(){clearTimeout(timer);timer=null;$('hold').classList.remove('holding')}
function start(){
  if(timer)return;
  if(!$('who').value.trim()){$('loginMsg').textContent='Enter your name first.';return}
  $('loginMsg').textContent='';$('hold').classList.add('holding');
  timer=setTimeout(()=>{stop();$('login').close();signedIn(true);view('flow')},1200);
}
function signedIn(yes){$('loginBtn').hidden=yes;$('logoutBtn').hidden=!yes;$('flowNav').hidden=!yes}
const hold=$('hold');
hold.onpointerdown=start;
hold.onpointerup=hold.onpointerleave=hold.onpointercancel=hold.onblur=stop;
hold.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)start()}};
hold.onkeyup=stop;
hold.oncontextmenu=e=>e.preventDefault();
$('loginBtn').onclick=()=>{$('loginMsg').textContent='';$('login').showModal()};
$('cancel').onclick=()=>$('login').close();
$('login').onclose=stop;
$('logoutBtn').onclick=()=>{signedIn(false);view('dash')};
