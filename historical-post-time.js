// Research only. Caller must establish official chart identity and track timezone.
export function normalizeActualPostTime(date,raw,zone,sourceRef){
 const unavailable=reason=>({verified:false,raw,zone,sourceRef,reason});
 const m=String(raw??'').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
 if(!m||!sourceRef||!/^\d{4}-\d{2}-\d{2}$/.test(date))return unavailable('Missing or ambiguous chart time');
 const h=Number(m[1]),min=Number(m[2]),sec=Number(m[3]||0);
 if(h<1||h>12||min>59||sec>59)return unavailable('Invalid chart time');
 const hour=h%12+(m[4].toUpperCase()==='PM'?12:0);
 const target=date+'T'+[hour,min,sec].map(n=>String(n).padStart(2,'0')).join(':');
 let fmt;try{if(!zone)throw Error();fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});}catch{return unavailable('Unknown timezone');}
 const base=Date.parse(target+'Z'),matches=[];
 if(!Number.isFinite(base))return unavailable('Invalid date');
 for(let offset=-14*60;offset<=14*60;offset+=15){
 const t=base-offset*60000,p=Object.fromEntries(fmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));
 if(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second===target)matches.push(t);
 }
 if(matches.length!==1)return unavailable('Nonexistent or ambiguous local time');
 const offset=(base-matches[0])/60000,abs=Math.abs(offset);
 const suffix=(offset<0?'-':'+')+String(Math.floor(abs/60)).padStart(2,'0')+':'+String(abs%60).padStart(2,'0');
 return {verified:true,raw,zone,sourceRef,utc:new Date(matches[0]).toISOString(),local:target,localWithOffset:target+suffix};
}
