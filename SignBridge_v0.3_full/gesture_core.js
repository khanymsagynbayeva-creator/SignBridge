/* SignBridge educational prototype. Static hand-pose feature normalization
   and nearest-neighbour matching; not sign-language translation. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SignBridgeCore = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function normalizeHand(points) {
    if (!Array.isArray(points) || points.length !== 21) throw new Error('Expected 21 hand landmarks.');
    const p0 = points[0], palm = points[9];
    if (!points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) throw new Error('Invalid landmark coordinates.');
    const ux = palm.x - p0.x, uy = palm.y - p0.y;
    const norm = Math.max(0.025, Math.hypot(ux, uy));
    // Rotate the vector wrist -> middle-knuckle so pose orientation is normalized.
    const theta = Math.atan2(ux, -uy);
    const c = Math.cos(theta), s = Math.sin(theta);
    const output=[];
    for (const p of points) {
      const x=(p.x-p0.x)/norm, y=(p.y-p0.y)/norm;
      output.push(+((x*c-y*s)).toFixed(5), +((x*s+y*c)).toFixed(5), +((p.z-p0.z)/norm).toFixed(5));
    }
    return output;
  }
  // Keep the legacy 63-feature representation for single-hand samples.
  // For two hands, use handedness order rather than detector array order.
  // Add relative wrist displacement and both palm directions to preserve
  // inter-hand geometry that independent hand normalization would lose.
  function normalizePose(hands, handedness) {
    if (!Array.isArray(hands) || hands.length < 1 || hands.length > 2) return null;
    if (hands.length === 1) return normalizeHand(hands[0]);
    if (!Array.isArray(handedness) || handedness.length !== 2) return null;
    const ordered = hands.map((points,i) => ({points, side: handedness[i]?.[0]?.categoryName}));
    const left = ordered.find(h => h.side === 'Left');
    const right = ordered.find(h => h.side === 'Right');
    if (!left || !right) return null;
    const l=left.points, r=right.points;
    const lf=normalizeHand(l), rf=normalizeHand(r);
    const palm = p => [p[9].x-p[0].x, p[9].y-p[0].y];
    const ld=palm(l), rd=palm(r);
    const ls=Math.max(0.025,Math.hypot(...ld)), rs=Math.max(0.025,Math.hypot(...rd));
    const scale=(ls+rs)/2;
    const geometry=[(r[0].x-l[0].x)/scale,(r[0].y-l[0].y)/scale,
      ld[0]/ls,ld[1]/ls,rd[0]/rs,rd[1]/rs];
    return [...lf,...rf,...geometry.map(v=>+v.toFixed(5))];
  }
  function validVector(v) {
    return Array.isArray(v) && (v.length===63 || v.length===132) && v.every(Number.isFinite);
  }
  function poseDistance(a,b) {
    if (!validVector(a) || !validVector(b) || a.length !== b.length) return Infinity;
    let sum=0;
    for(let i=0;i<a.length;i++){const d=a[i]-b[i];sum+=d*d;}
    return Math.sqrt(sum/a.length);
  }
  // A label must be explicitly trained by the user. Similarity is not probability.
  function predict(vector, gestures, cutoff=0.22) {
    if (!validVector(vector) || !Array.isArray(gestures) || !gestures.length) return null;
    const ranked=[];
    for(const entry of gestures){
      if(!entry || typeof entry.label!=='string' || !Array.isArray(entry.samples))continue;
      for(const s of entry.samples) {
        const d=poseDistance(vector,s);
        if(Number.isFinite(d))ranked.push({entry,d});
      }
    }
    if(!ranked.length)return null;
    ranked.sort((a,b)=>a.d-b.d);
    const closest=ranked.slice(0,Math.min(5,ranked.length));
    const weights=new Map();
    for(const r of closest){weights.set(r.entry.label,(weights.get(r.entry.label)||0)+1/Math.max(0.015,r.d));}
    const winningLabel=[...weights.entries()].sort((a,b)=>b[1]-a[1])[0][0];
    const candidates=closest.filter(p=>p.entry.label===winningLabel);
    const distance=candidates.reduce((sum,v)=>sum+v.d,0)/candidates.length;
    if(distance>cutoff)return null;
    const entry=gestures.find(g=>g.label===winningLabel);
    return {label:winningLabel, phrase:entry.phrase, distance, similarity:Math.max(0,Math.round((1-distance/cutoff)*100))};
  }
  return {normalizeHand,normalizePose,validVector,poseDistance,predict};
});
