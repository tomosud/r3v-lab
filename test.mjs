import assert from 'node:assert/strict';
import {trace,bk7} from './optics.js';
const scene={dispersion:8,samples:24,bounces:3,angle:23};
assert.ok(Math.abs(bk7(587.56)-1.5168)<.00001);
assert.ok(bk7(410)>bk7(550)&&bk7(550)>bk7(690));
const all=trace(scene);
for(const ray of all){
 assert.ok(Math.abs(Math.hypot(...ray.v)-1)<1e-9);
 assert.ok(ray.t>0&&ray.stop.every(x=>Math.abs(x)<=1.000001));
 assert.ok(ray.flux.every(x=>Number.isFinite(x)&&x>=0));
}
for(let i=0;i<3;i++){
 const sum=all.filter(r=>!r.key).reduce((s,r)=>s+r.flux[i],0);
 assert.ok(Math.abs(sum-1)<1e-8);
}
const out=d=>trace({...scene,dispersion:d}).filter(b=>b.key==='2t2t');
assert.ok(out(8).every(r=>r.id===1));
assert.equal(out(8).length,scene.samples);
assert.ok(out(8)[0].stop[2]-out(8).at(-1).stop[2]>.07);
assert.ok(out(0).every(r=>r.stop[2]===out(0)[0].stop[2]));
assert.ok(trace({...scene,bounces:0}).every(r=>!r.key.includes('r')));
assert.ok(all.some(r=>r.key.split('r').length===4));
console.log('BK7, ray bounds, input power, dispersion, prism, sphere and reflections OK');
