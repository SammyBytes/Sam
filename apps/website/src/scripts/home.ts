// The home page's drawings, its scroll story and its playground. Words and examples come in the page, in its language.
// @ts-nocheck: DOM drawing code carried over from the approved prototype
import { LOGOS } from "../../../studio/src/core/logos";
import { cases } from "../data/cases";
import { translator } from "../i18n";

// built from the same modules as the page: nothing drawn here is read back out of the document
const lang = document.documentElement.lang === "es" ? "es" : "en";
const t = translator(lang);
const CASES = cases[lang];
const list = (prefix: string, suffix = "") => [1, 2, 3].map((i) => t(`${prefix}-${i}${suffix}`));
const W = {
  stream: { ins: list("stream-in"), insShort: [t("stream-in-1"), t("stream-in-2"), t("stream-in-3-short")], mid: list("stream-mid"), outs: list("stream-out"), outsShort: list("stream-out", "-short") },
  journey: ["in", "write", "check", "fix", "ready"].map((n) => [t(`node-${n}`), t(`node-${n}-text`)]),
  check: { loading: t("check-loading"), problem: t("check-problem"), ok: t("check-ok") },
  art: {
    fanIn: t("fan-in"), fanItem: t("fan-item"), fanOut: t("fan-out"), swapStep: t("swap-step"), fileName: t("file-name"),
    fileOne: t("file-one"), fileTeam: t("file-team"), fileColleague: t("file-colleague"), homeComputer: t("home-computer"), homeAi: t("home-ai"),
  },
};
const $=id=>document.getElementById(id), calm=matchMedia('(prefers-reduced-motion: reduce)').matches, narrow=matchMedia('(max-width: 860px)');
const logo=(id,attr='')=>`<svg viewBox="0 0 24 24" ${attr} aria-hidden="true"><path fill-rule="evenodd" d="${LOGOS[id]}"/></svg>`;
// the checker is fetched only when the page has loaded
let problem: ((source: string) => string | null) | null | undefined;
const box=(x,y,w,h,t,s,attr='')=>`<g class="g" ${attr}><rect class="box" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/><text x="${x+14}" y="${y+(s?h/2-4:h/2+5)}">${t}</text>${s?`<text class="s" x="${x+14}" y="${y+h/2+15}">${s}</text>`:''}</g>`;
const curve=(x1,y1,x2,y2)=>Math.abs(x2-x1)>Math.abs(y2-y1)?`M${x1} ${y1}C${(x1+x2)/2} ${y1} ${(x1+x2)/2} ${y2} ${x2} ${y2}`:`M${x1} ${y1}C${x1} ${(y1+y2)/2} ${x2} ${(y1+y2)/2} ${x2} ${y2}`;
const wire=(d,attr='')=>`<path class="wire" d="${d}" ${attr}/>`;
// a dot travelling along a wire, forever
const packet=(d,dur,delay)=>calm?'':`<circle class="pkt" r="3" opacity="0"><animateMotion dur="${dur}s" begin="${delay}s" repeatCount="indefinite" path="${d}"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.1;.85;1" dur="${dur}s" begin="${delay}s" repeatCount="indefinite"/></circle>`;

/* hero stream: sideways on a wide screen, top to bottom on a phone */
function stream(){
  let w='',n='';
  const {ins,outs,mid}=W.stream;
  const svg=$('stream'), group=(x,y,width,height)=>`<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="8" fill="none" stroke="var(--v)" stroke-dasharray="3 5"/><text class="s" x="${x+12}" y="${y-9}" style="fill:var(--v)">sam</text>`;
  if(narrow.matches){
    const short=W.stream.insShort, done=W.stream.outsShort;
    short.forEach((t,i)=>{const x=60+i*110,d=curve(x,54,170,130);w+=wire(d)+packet(d,2.2,i*.6);n+=box(x-48,14,96,40,t)});
    mid.forEach((t,i)=>{const y=130+i*56;n+=box(105,y,130,40,t);if(i<2){const d=`M170 ${y+40}V${y+56}`;w+=wire(d)+packet(d,1,i*.5)}});
    done.forEach((t,i)=>{const x=60+i*110,d=curve(170,282,x,356);w+=wire(d)+packet(d,2.2,1+i*.6);n+=box(x-48,356,96,40,t)});
    svg.setAttribute('viewBox','0 0 340 410');svg.innerHTML=w+group(88,118,164,176)+n;return;
  }
  ins.forEach((t,i)=>{const y=45+i*80,d=curve(230,y,400,125);w+=wire(d)+packet(d,2.6,i*.7);n+=box(50,y-22,180,44,t)});
  mid.forEach((t,i)=>{const x=400+i*135;n+=box(x,103,110,44,t);if(i<2){const d=`M${x+110} 125H${x+135}`;w+=wire(d)+packet(d,1.2,i*.6)}});
  outs.forEach((t,i)=>{const y=45+i*80,d=curve(780,125,950,y);w+=wire(d)+packet(d,2.6,1.2+i*.7);n+=box(950,y-22,180,44,t)});
  svg.setAttribute('viewBox','0 0 1180 250');svg.innerHTML=w+group(384,78,412,94)+n;
}
stream();narrow.addEventListener('change',stream);

/* scroll story */
(function(){
  const at=[[150,20],[150,130],[150,240],[20,390],[290,390]].map((p,i)=>[...p,...W.journey[i]]);
  const paths=[['M260 84V130',0,1],['M260 194V240',1,2],['M220 304C220 350 130 340 130 390',2,3],['M20 422C-6 380 -6 162 150 162',3,1],['M300 304C300 350 390 340 390 390',2,4]];
  $('journey').innerHTML=paths.map((p,i)=>wire(p[0],`data-w="${i}"`)).join('')+at.map((a,i)=>box(a[0],a[1],a[0]===150?220:210,64,a[2],a[3],`data-n="${i}"`)).join('')+'<circle class="pkt" id="dot" r="5" opacity="0"/>';
  const svg=$('journey'), steps=[{node:0},{node:1,wire:0},{node:2,wire:1},{node:3,wire:2},{node:4,wire:4}], chaps=[...$('chapters').children];
  let now=-1,frame;
  const go=k=>{
    if(k===now)return; now=k;
    chaps.forEach((c,i)=>c.classList.toggle('on',i===k));
    svg.querySelectorAll('.g').forEach((g,i)=>{g.classList.toggle('on',i===steps[k].node);g.classList.toggle('was',steps.slice(0,k).some(s=>s.node===i))});
    svg.querySelectorAll('.wire').forEach((p,i)=>p.classList.toggle('on',i===steps[k].wire||(k===3&&i===3)));
    cancelAnimationFrame(frame); const dot=$('dot'), path=steps[k].wire===undefined?null:svg.querySelector(`[data-w="${steps[k].wire}"]`);
    if(!path||calm){dot.setAttribute('opacity',0);return}
    const len=path.getTotalLength(), t0=performance.now();
    const move=t=>{const q=Math.min(1,(t-t0)/700),e=1-(1-q)**3,p=path.getPointAtLength(len*e);dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);dot.setAttribute('opacity',q<1?1:0);if(q<1)frame=requestAnimationFrame(move)};
    frame=requestAnimationFrame(move);
  };
  const onScroll=()=>{
    const line=innerHeight*(narrow.matches?.75:.52);
    let k=0; chaps.forEach((c,i)=>{if(c.getBoundingClientRect().top<line)k=i}); go(k);
  };
  addEventListener('scroll',onScroll,{passive:true});addEventListener('resize',onScroll);onScroll();
})();

/* explorer */
let current=CASES[0],timers=[];
const win=$('win'), said=$('said');
const isCode=()=>win.classList.contains('code');
function board(){
  const c=current, m=narrow.matches, W=m?340:848, H=m?c.nodes.length*78:380, w=m?300:180, h=58;
  const pos=c.nodes.map((n,i)=>m?[20,8+i*78]:[n[2]*8.4,n[3]*3.8-h/2]);
  $('pane').innerHTML=`<svg viewBox="0 0 ${W} ${H}" style="max-height:100%">`+c.links.map(([a,z])=>{const [x1,y1]=pos[a],[x2,y2]=pos[z];
    // stacked: a branch that skips a card goes round its side
    const d=m?(z-a>1?`M${x1+w} ${y1+h/2}C${W+4} ${y1+h/2} ${W+4} ${y2+h/2} ${x2+w} ${y2+h/2}`:`M${x1+w/2} ${y1+h}V${y2}`):curve(x1+w,y1+h/2,x2,y2+h/2);
    return wire(d,`data-l="${a}-${z}"`)}).join('')+c.nodes.map((n,i)=>box(...pos[i],w,h,n[0],n[1],`data-n="${i}"`)).join('')+'</svg>';
  // long descriptions are squeezed to fit their card rather than spill out of it
  $('pane').querySelectorAll('text').forEach(t=>{if(t.getComputedTextLength()>w-24){t.setAttribute('textLength',w-24);t.setAttribute('lengthAdjust','spacingAndGlyphs')}});
}
function check(){
  if(problem===undefined)return;
  const found=problem?problem($('src').value):null;
  said.className='said '+(problem&&!found?'ok':'bad');
  said.textContent=!problem?W.check.loading:found?`${W.check.problem} ${found}`:W.check.ok;
}
function rest(){timers.forEach(clearTimeout);timers=[];if(isCode())return check();said.className='said';said.textContent=current.story;}
function run(){
  board();rest();
  const c=current,p=$('pane');
  c.path.forEach((i,k)=>{const step=()=>{
    p.querySelectorAll('.g.on').forEach(g=>g.classList.replace('on','was'));
    p.querySelector(`[data-n="${i}"]`).classList.add('on');
    if(k)p.querySelector(`[data-l="${c.path[k-1]}-${i}"]`)?.classList.add('on');
    said.textContent=c.lines[k];
  };timers.push(setTimeout(step,calm?0:250+k*1300))});
}
function pick(i){
  current=CASES[i];
  [...$('list').children].forEach((el,k)=>{el.classList.toggle('on',k===i);el.firstChild.setAttribute('aria-expanded',k===i)});
  $('pane').classList.add('fade');
  setTimeout(()=>{$('src').value=current.code;$('src').scrollTop=0;board();rest();$('pane').classList.remove('fade');if(!isCode())run()},calm?0:220);
}
[...$('list').children].forEach((el,i)=>el.firstChild.onclick=()=>pick(i));
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
  win.classList.toggle('code',b.dataset.view==='code');
  document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',x===b));rest();
});
$('go').onclick=run;$('src').oninput=check;narrow.addEventListener('change',board);
pick(0);

/* small drawings */
const art={
  fan:()=>{let w='',n=box(10,63,90,44,W.art.fanIn);[1,2,3].map(i=>`${W.art.fanItem} ${i}`).forEach((t,i)=>{const y=30+i*55,a=curve(100,85,170,y),b=curve(260,y,320,85);w+=wire(a)+wire(b)+packet(a,1.8,i*.2)+packet(b,1.8,.9+i*.2);n+=box(170,y-19,90,38,t)});return w+n+box(320,63,90,44,W.art.fanOut)},
  swap:()=>{const who=[['claude','Claude','#e8956a'],['openai','OpenAI','#5fd39a'],['ollama','Ollama','#ece9f4']], step=6/who.length;
    return box(10,63,150,44,W.art.swapStep)+wire('M160 85H250')+packet('M160 85H250',1,0)+who.map(([id,name,colour],i)=>`<g opacity="${i?0:1}">${box(250,55,160,60,'')}${logo(id,`x="268" y="72" width="26" height="26" style="fill:${colour}"`)}<text x="306" y="90">${name}</text>${calm?'':`<animate attributeName="opacity" values="${who.map((_,k)=>k===i?1:0).join(';')}" dur="${step*who.length}s" calcMode="discrete" repeatCount="indefinite"/>`}</g>`).join('')},
  file:()=>{const a=curve(150,85,260,45),b=curve(150,85,260,125);return wire(a)+wire(b)+packet(a,2,0)+packet(b,2,1)+box(10,55,140,60,W.art.fileName,W.art.fileOne)+box(260,20,150,50,W.art.fileTeam)+box(260,100,150,50,W.art.fileColleague)},
  home:()=>{const d='M190 85H300';return `<rect x="6" y="22" width="204" height="126" rx="8" fill="none" stroke="var(--v)" stroke-dasharray="3 5"/><text class="s" x="18" y="42">${W.art.homeComputer}</text>`+wire(d)+packet(d,1.8,0)+box(30,63,160,44,'Sam')+box(300,63,110,44,W.art.homeAi)}
};
document.querySelectorAll('[data-art]').forEach(s=>s.innerHTML=art[s.dataset.art]());
import("./check").then((m) => { problem = m.problem; if (isCode()) check(); }, () => { problem = null; if (isCode()) check(); });
