// Isolated research-side payout storage. Never writes the historical archive.
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export function createPayoutStore(storage,kind,index){
 if(!['vertical','horizontal'].includes(kind))throw Error('Unknown research payout kind');
 const key='nyra-roi-payouts-v1:'+kind;
 const validate=rows=>{if(!Array.isArray(rows))throw Error('Expected an array of verified payout records');return index(rows);};
 function read(){
  const raw=storage.getItem(key);
  if(raw===null)return {rows:[],evidence:validate([])};
  const data=JSON.parse(raw);
  if(data?.version!==1||data.kind!==kind)throw Error('Unsupported saved payout format');
  return {rows:data.rows,evidence:validate(data.rows)};
 }
 function append(incoming){
  validate(incoming);
  const previous=read();
  const rows=[],seen=new Set();
  for(const row of [...previous.rows,...incoming]){
   const id=canonical(row);if(!seen.has(id)){seen.add(id);rows.push(row);}
  }
  const evidence=validate(rows);
  // Commit only after all records validate. Quota failure leaves the old dataset intact.
  storage.setItem(key,JSON.stringify({version:1,kind,rows}));
  return {rows,evidence};
 }
 function clear(){storage.removeItem(key);return {rows:[],evidence:validate([])};}
 return {read,append,clear};
}
