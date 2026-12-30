import './upstream/player.js';
const $=s=>document.querySelector(s),toy=$('#water').toy;
let active,glass;
function timing(gl,node){
 const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),queue=[],values={};
 function poll(){
   const bad=gl.getParameter(ext.GPU_DISJOINT_EXT);
   while(queue.length&&(bad||gl.getQueryParameter(queue[0].q,gl.QUERY_RESULT_AVAILABLE))){
     const {q,k}=queue.shift();
     if(!bad)values[k]=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
     gl.deleteQuery(q);
   }
   report();if(queue.length)requestAnimationFrame(poll);
 }
 function report(){node.textContent=(ext?'GPU':'CPU送信')+' · ms\n'+Object.entries(values).map(([k,v])=>k+' '+v.toFixed(2)).join('\n')}
 function run(k,fn){
   if(!ext){let t=performance.now();fn();values[k]=performance.now()-t;report();return}
   if(queue.length>24){fn();return}
   const q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q);fn();gl.endQuery(ext.TIME_ELAPSED_EXT);
   queue.push({q,k});if(queue.length===1)requestAnimationFrame(poll);
 }
 run.cpu=(k,t)=>{values['CPU '+k]=performance.now()-t;report()};
 return run;
}
const draw=toy.draw.bind(toy),names={bufferA:'波動',bufferB:'光束',bufferC:'格子',bufferD:'散乱',image:'合成'};
let measure;
toy.draw=(name,target)=>{
 measure??=timing(toy.gl,$('#water .meter'));
 measure(names[name],()=>draw(name,target));
};
for(const [id,key] of [['drop','B'],['shine','N'],['freeze','P']]){
 const btn=$('#'+id);
 btn.onclick=()=>{
   if(!toy.ready)return;
   toy.play(true);
   toy.keys[key.charCodeAt(0)]=255;toy.uploadKeys();
   const now=toy.frame;
   function release(){
     if(toy.running&&toy.frame===now)return requestAnimationFrame(release);
     toy.keys[key.charCodeAt(0)]=0;toy.uploadKeys();
   }
   requestAnimationFrame(release);
 };
}
async function show(page){
 if(active===page)return;
 active=page;
 for(const section of document.querySelectorAll('section'))section.hidden=section.id!==page;
 for(const b of document.querySelectorAll('[data-page]'))b.classList.toggle('on',b.dataset.page===page);
 $('.toy-play').hidden=true;
 toy.play(page==='water');
 $('iframe').src=page==='original'?'https://www.shadertoy.com/embed/Ncjfzz?gui=true&paused=false&muted=true':'about:blank';
 if(page==='glass'){
   try{glass??=(await import('./glass.js')).init(timing);glass()}
   catch(e){$('#glass .meter').textContent=String(e);console.error(e)}
 }
}
for(const b of document.querySelectorAll('[data-page]'))b.onclick=()=>{history.pushState(null,'','#'+b.dataset.page);show(b.dataset.page)};
window.onhashchange=()=>show(['water','original'].includes(location.hash.slice(1))?location.hash.slice(1):'glass');
window.onhashchange();window.addEventListener('load',()=>window.scrollTo(0,0));

