// Research prototype only. Caller must supply the unchanged existing gate and recomputed active-field rankings.
export const ID='CA2-SURFACE-ROUTER-SHADOW-v1';
export function select({provider,surface,distance,field,existingGate,picks}){
 const pass=reason=>({id:ID,decision:'PASS',reason,order:[]});
 if(provider!=='BRISNET')return pass('Brisnet source required; DRF unchanged');
 if(existingGate!=='RATEABLE')return pass('Existing PASS or unknown gate retained');
 if(!Array.isArray(field)||field.length<4||new Set(field).size!==field.length||!Number.isFinite(distance)||distance<=0)return pass('Invalid active field or distance');
 const full=z=>Array.isArray(z)&&z.length===field.length&&new Set(z).size===field.length&&z.every(h=>field.includes(h));
 if(!full(picks?.CA2))return pass('CA-2 missing or incomplete; no fallback');
 const normalized=['Synth','Synthetic','Tapeta'].includes(surface)?'Synthetic':surface;
 if(!['Dirt','Turf','Synthetic'].includes(normalized))return pass('Unsupported surface');
 const segment=normalized+' '+(distance>=8?'route':'sprint');
 const z=picks.CA2;let order,roles;
 if(['Dirt sprint','Turf route'].includes(segment)){
  if(!full(picks.RR)||!full(picks.PP))return pass('Required RR or Prime Power ranking incomplete');
  order=[picks.RR[0],...picks.PP.filter(h=>h!==picks.RR[0])];roles=['RR winner','Prime Power companions'];
 }else if(segment==='Dirt route'){
  if(!full(picks.Contender))return pass('Required Contender ranking incomplete');
  order=[...picks.Contender.filter(h=>z.slice(0,4).includes(h)),...z.slice(4)];roles=['CA-2 contender pool','Contender ranking within pool'];
 }else{order=[...z];roles=['CA-2 winner and companions'];}
 if(!full(order))return pass('Composite order failed active-field check');
 return {id:ID,decision:'SHADOW_ONLY',segment,roles,order,exactaFieldResearchFlag:field.length>=6&&field.length<=10};
}
