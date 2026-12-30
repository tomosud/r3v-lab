export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const mul=(a,t)=>a.map(x=>x*t),add=(a,b,t)=>a.map((x,i)=>x+t*b[i]);
const unit=a=>mul(a,1/Math.hypot(...a));
export const center=[-.565,.139,.308],rad=.237;
// Half spaces n dot x <= h. Equilateral base, vertical extrusion.
export const planes=[[.8660254,0,-.5,.34],[-.8660254,0,-.5,-.04],[0,0,1,.15],[0,1,0,.39],[0,-1,0,.39]];
export function bk7(nm){
 const s=nm*nm*1e-6;
 return Math.sqrt(1+1.03961212*s/(s-.00600069867)+.231792344*s/(s-.0200179144)+1.01046945*s/(s-103.560653));
}
function hit(o,v,inside){
 let t=Infinity,N,id=0;
 for(let i=0;i<3;i++){
   const d=((v[i]>0?1:-1)-o[i])/v[i];
   if(d>0&&d<t)t=d;
 }
 const q=add(o,center,-1),b=dot(q,v),disc=b*b-dot(q,q)+rad*rad;
 if(disc>0){
   const d=-b+(inside===1?1:-1)*Math.sqrt(disc);
   if(d>1e-5&&d<t){t=d;id=1;N=unit(add(q,v,t))}
 }
 let lo=-Infinity,hi=Infinity,inN,outN;
 for(const f of planes){
   const k=dot(f,v),h=f[3]-dot(f,o);
   if(Math.abs(k)<1e-9){if(h<0)lo=Infinity;continue}
   if(k<0&&h/k>lo){lo=h/k;inN=f.slice(0,3)}
   if(k>0&&h/k<hi){hi=h/k;outN=f.slice(0,3)}
 }
 const d=inside===2?hi:lo;
 if(lo<hi&&d>1e-5&&d<t){t=d;id=2;N=inside?outN:inN}
 return {t,id,N:inside&&N?mul(N,-1):N};
}
// Smooth spectral basis, normalized so the unsplit beam is white.
function spectrum(nm){
 const g=(c,w)=>Math.exp(-.5*((nm-c)/w)**2);
 return [g(618,35)+.15*g(413,19),g(538,32),g(455,29)];
}
export function trace({dispersion,bounces,angle,samples}){
 const result=[],white=[0,0,0],groups=new Map();
 const base=bk7(550);
 for(let i=0;i<samples;i++){
   const nm=410+280*i/(samples-1),color=spectrum(nm);
   color.forEach((x,c)=>white[c]+=x);
   const n=base+dispersion*(bk7(nm)-base);
   function follow(o,v,inside,power,left,key){
     const {t,id,N}=hit(o,v,inside);
     if(!(t>0&&t<5))return;
     const stop=add(o,v,t);
     const beam={o,v,t,stop,flux:mul(color,power),key,nm,inside,id};
     result.push(beam);
     const prev=groups.get(key);
     if(prev&&prev.id===id&&prev.index===i-1){
       prev.beam.next=beam;beam.prev=prev.beam;
     }
     groups.set(key,{id,index:i,beam});
     if(!id||key.length>40)return;
     const eta=inside?n:1/n,cos=-dot(v,N),k=1-eta*eta*(1-cos*cos);
     const ct=Math.sqrt(Math.max(0,k));
     const F=k<0?1:.5*(((eta*cos-ct)/(eta*cos+ct))**2+((eta*ct-cos)/(eta*ct+cos))**2);
     if(k>=0&&power*(1-F)>1e-5)follow(stop,unit(add(mul(v,eta),N,eta*cos-ct)),inside?0:id,power*(1-F),left,key+id+'t');
     if(left>0&&power*F>1e-5)follow(stop,unit(add(v,N,2*cos)),inside,power*F,left-1,key+id+'r');
   }
   const v=unit([-1,.025,-Math.tan(angle*Math.PI/180)]);
   follow(add([.39,.01,0],v,-.609/Math.abs(v[0])),v,0,1,bounces,'');
 }
 for(const b of result)b.flux=b.flux.map((c,i)=>c/white[i]);
 return result;
}


