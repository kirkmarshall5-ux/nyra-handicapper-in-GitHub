// Run only on a disposable test origin; never on a user's live archive.
import {appendArchive,readArchive} from './historical-archive.js';
import {appendEvidence,readEvidence,migrateLegacyEvidence,downloadEvidenceData,importEvidenceData} from './historical-evidence-storage.js';
export async function checkEvidenceStorage(){
 if(!['localhost','127.0.0.1'].includes(location.hostname))throw Error('Disposable local test origin required');
 if((await readArchive()).length||(await readEvidence()).length)throw Error('Empty test databases required');
 const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const card={snapshot:{schema:'nyra-historical-results-v1',kind:'RETROSPECTIVE',track:'Test',date:'2026-01-01',capturedAt:'2026-01-02T00:00:00Z',races:[{race:{track:'Test',date:'2026-01-01',number:1,surface:'Dirt',distance:'6F'},field:[{n:'1',name:'Alpha'},{n:'2',name:'Beta'}],models:[]}]},officials:{}};
 await appendArchive([card]);const legacy=await readArchive();
 await migrateLegacyEvidence();await migrateLegacyEvidence();
 assert(same(await readEvidence(),legacy),'Migration must be idempotent');
 const backup=await downloadEvidenceData();
 await importEvidenceData(JSON.parse(JSON.stringify(backup)));
 assert(same(await readEvidence(),legacy),'Backup reimport must be idempotent');
 let failed=false;try{await appendEvidence([{}]);}catch{failed=true;}
 assert(failed,'Malformed import must reject');
 assert(same(await readEvidence(),legacy),'Failed transaction must preserve evidence');
 assert(same(await readArchive(),legacy),'Legacy archive must remain unchanged');
 return {passed:true,records:legacy.length,backup};
}
