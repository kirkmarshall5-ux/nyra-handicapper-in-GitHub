// Shadow-only coordinate decoder. No assumptions about unused shape, post, start or margin values.
const names=['first','second','stretch','finish'],labels=['1C','2C','Str','Fin'];
const glyph='[§¨©ª«¬®¯°¦\\x81‚ƒ²³±\\xad]';
const positionToken=new RegExp('^(\\d{1,2})('+glyph+'*)$');
const marginToken=new RegExp('^'+glyph+'+$');
const clean=s=>String(s??'').trim();
export function extractPositionedCalls(row,heading){
 const h=heading?.items??[],items=row?.items??[];
 const unique=name=>{const a=h.filter(i=>clean(i.str)===name);return a.length===1?a[0].x:null;};
 const anchors=labels.map(unique),jockey=unique('JOCKEY');
 if(!anchors.every((v,i)=>Number.isFinite(v)&&Math.abs(v-[317,332.96,347.55,362.12][i])<2)||!Number.isFinite(jockey)||Math.abs(jockey-378)>2)return null;
 // Historical field size must be a separately positioned numeric token at the printed right edge.
 const f=items.filter(i=>/^\d{1,2}$/.test(clean(i.str))&&Number.isFinite(i.width)&&Math.abs(i.x+i.width-608)<1.2&&i.x>599);
 if(f.length!==1||+f[0].str<2)return null;
 const field=+f[0].str,found=Array(4).fill(null),proof=Array(4).fill(null);
 let secondInvalid=false;
 for(const item of [...items].sort((a,b)=>a.x-b.x)){
  const x=item.x,end=x+item.width;
  if(!Number.isFinite(x)||!Number.isFinite(end)||x<anchors[0]-2||x>=jockey-2)continue;
  // Position number begins within the known ink alignment for its column; later
  // superscript margin fragments do not count as a runner position.
  const col=anchors.findIndex(a=>Math.abs(x-a)<2.1);
  if(col<0)continue;
  const t=clean(item.str).split(/\s+/),tokens=[];
  let valid=true;
  for(let i=0;i<t.length;i++){
   const v=t[i],m=v.match(positionToken);
   if(m){tokens.push({n:+m[1],text:v});continue;}
   if(marginToken.test(v)&&tokens.length){tokens[tokens.length-1].text+=' '+v;continue;}
   if(/^[A-Za-z]/.test(v)&&end>=jockey&&col+tokens.length===4)break; // combined finish+jockey; only after last explicit call
   valid=false;break;
  }
  if(!valid||!tokens.length||col+tokens.length>4)continue;
  const last=col+tokens.length-1;
  // Merged items may have one token for each adjacent call only if the span
  // actually reaches the last column, and does not reach an extra call column.
  if(end<anchors[last]-1||last<3&&end>=anchors[last+1]-1||last===3&&end>jockey+80)continue;
  for(let i=0;i<tokens.length;i++){
   const k=col+i,n=tokens[i].n;
   if(k===1&&(secondInvalid||n<1||n>field||found[k]!==null)){secondInvalid=true;found[k]=null;proof[k]=null;continue;}
   if(n<1||n>field||found[k]!==null)return null;
   found[k]=n;proof[k]={text:tokens[i].text,sourceX:x,sourceEnd:end,anchor:anchors[k]};
  }
 }
 if([0,2,3].some(k=>!Number.isInteger(found[k])))return null;
 return {status:'POSITIONED_CALLS_VERIFIED',positions:found,fieldSize:field,proof:Object.fromEntries(names.map((n,k)=>[n,proof[k]])),fieldProof:{text:f[0].str,x:f[0].x,end:f[0].x+f[0].width}};
}
