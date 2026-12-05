// Frozen V0.1 research scoring core. Input: active runners, prevalidated features.
export const MODEL_ID='BRISNET-TAPETA-NATIVE-0.1';
export function scoreNative({surface,distance,runners}) {
 if(surface!=='Synth') return {decision:'UNAVAILABLE',rankings:[]};
 if(!Number.isFinite(distance)||distance<=0||!Array.isArray(runners)||new Set(runners.map(h=>String(h.n))).size!==runners.length) throw Error('Invalid field or distance');
 const rated=runners.filter(h=>[h.speed,h.e2,h.lp].every(Number.isFinite));
 const missing=runners.filter(h=>!rated.includes(h)).map(h=>String(h.n));
 if(rated.length<2)return {decision:'PASS',rankings:[],missing};
 const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const z=k=>{const a=rated.map(h=>h[k]),m=mean(a),sd=Math.sqrt(mean(a.map(v=>(v-m)**2)));return a.map(v=>sd?(v-m)/sd:0)};
 const [s,e,l]=['speed','e2','lp'].map(z);
 const rows=rated.map((h,i)=>({...h,n:String(h.n),winnerScore:s[i]+e[i]+(distance>=8?l[i]:0),companionScore:s[i]+l[i]}));
 const sort=k=>(a,b)=>b[k]-a[k]||(a.n<b.n?-1:a.n>b.n?1:0);
 rows.sort(sort('winnerScore'));
 const winner=rows.shift(),winnerTie=Math.abs(winner.winnerScore-rows[0].winnerScore)<=1e-9;
 rows.sort(sort('companionScore'));
 const secondTie=rows.length>1&&Math.abs(rows[0].companionScore-rows[1].companionScore)<=1e-9;
 return {model_id:MODEL_ID,decision:missing.length||winnerTie||secondTie?'PASS':'RATEABLE',missing,winnerTie,secondTie,first:winnerTie?null:winner.n,second:winnerTie||secondTie?null:rows[0].n,rankings:[winner,...rows].map((h,i)=>({...h,rank:i+1,score:i===0?h.winnerScore:h.companionScore}))};
}
