/* SignBridge v0.3: segmented motion matching, not language translation. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.SignBridgeMotion=api;})(typeof window==='undefined'?globalThis:window,function(){
'use strict';
const N=24;
function frame(hands,handedness,core){
 const pose=core.normalizePose(hands,handedness);if(!pose)return null;
 const sorted=hands.length===2?hands.map((p,i)=>({p,side:handedness[i]?.[0]?.categoryName})).sort((a,b)=>a.side.localeCompare(b.side)).map(h=>h.p):hands;
 const wrists=[],dirs=[],scales=[];
 for(const p of sorted){const dx=p[9].x-p[0].x,dy=p[9].y-p[0].y,s=Math.max(.025,Math.hypot(dx,dy));wrists.push(p[0].x,p[0].y);dirs.push(dx/s,dy/s);scales.push(s);}
 return {pose,wrists,dirs,scale:scales.reduce((a,b)=>a+b,0)/scales.length};
}
function validClip(c){return Array.isArray(c)&&c.length===N&&(c[0]?.length===67||c[0]?.length===140)&&c.every(v=>Array.isArray(v)&&v.length===c[0].length&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<100));}
function makeClip(frames){
 if(!Array.isArray(frames)||frames.length<12)return null;
 const first=frames[0],last=frames.at(-1),n=first.pose.length;
 if(![63,132].includes(n)||last.time-first.time<1000||frames.some((f,i)=>f.pose.length!==n||f.wrists.length!==first.wrists.length||!Number.isFinite(f.time)||(i&& (f.time<=frames[i-1].time||f.time-frames[i-1].time>450))))return null;
 const vecs=frames.map(f=>[...f.pose,...f.wrists.map((v,i)=>(v-first.wrists[i])/first.scale),...f.dirs]);
 const clip=[];let j=0;
 for(let i=0;i<N;i++){const t=first.time+(last.time-first.time)*i/(N-1);while(j<frames.length-2&&frames[j+1].time<t)j++;const a=frames[j].time,b=frames[j+1].time;const w=Math.min(1,Math.max(0,(t-a)/(b-a)));clip.push(vecs[j].map((x,k)=>+(x*(1-w)+vecs[j+1][k]*w).toFixed(5)));}
 return validClip(clip)?clip:null;
}
function distance(a,b){if(!a||!b||a.length!==b.length)return Infinity;const split=a.length===67?63:132;let p=0,m=0;for(let i=0;i<a.length;i++){const d=(a[i]-b[i])**2;if(i<split)p+=d;else m+=d;}return Math.sqrt(.55*p/split+.45*m/(a.length-split));}
function motionAmount(c){if(!validClip(c))return 0;return Math.max(...c.map(v=>distance(c[0],v)));}
function dtw(a,b){if(!validClip(a)||!validClip(b)||a[0].length!==b[0].length)return Infinity;let prev=Array(N+1).fill(Infinity),plen=Array(N+1).fill(0);prev[0]=0;for(let i=1;i<=N;i++){const cur=Array(N+1).fill(Infinity),clen=Array(N+1).fill(0);for(let j=Math.max(1,i-6);j<=Math.min(N,i+6);j++){const opts=[[prev[j-1],plen[j-1]],[prev[j],plen[j]],[cur[j-1],clen[j-1]]].sort((a,b)=>a[0]-b[0]);cur[j]=opts[0][0]+distance(a[i-1],b[j-1]);clen[j]=opts[0][1]+1;}prev=cur;plen=clen;}return prev[N]/plen[N];}
function predict(clip,classes,cutoff=.32){if(!validClip(clip)||motionAmount(clip)<.12)return null;const ranked=classes.map(g=>({g,d:Math.min(Infinity,...g.clips.map(c=>dtw(clip,c)))})).filter(x=>Number.isFinite(x.d)).sort((a,b)=>a.d-b.d);const best=ranked[0],second=ranked[1];if(!best||best.d>cutoff||(second&&second.d-best.d<.025))return null;return {label:best.g.label,phrase:best.g.phrase,distance:best.d,similarity:Math.max(0,Math.round((1-best.d/cutoff)*100))};}
function parse(raw){if(!Array.isArray(raw)||raw.length>30)throw Error('Invalid motion classes (max 30).');const out=[];for(const g of raw){if(!g||typeof g.label!=='string'||typeof g.phrase!=='string'||!Array.isArray(g.clips)||!g.clips.length||g.clips.length>10||!g.clips.every(c=>validClip(c)&&c[0].length===g.clips[0][0].length))throw Error('Invalid motion samples.');const label=g.label.trim().slice(0,38),phrase=g.phrase.trim().slice(0,180);if(!label||!phrase||out.some(x=>x.label.toLowerCase()===label.toLowerCase()))throw Error('Invalid or duplicate motion label.');out.push({label,phrase,clips:g.clips});}return out;}
return {frame,makeClip,validClip,motionAmount,dtw,predict,parse};});
