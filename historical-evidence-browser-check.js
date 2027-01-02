// Run only on a disposable test origin; never on a user's live archive.
import {appendArchive,readArchive} from './historical-archive.js';
import {appendEvidence,readEvidence,migrateLegacyEvidence,downloadEvidenceData,importEvidenceData,compactEvidenceBackup,appendPendingCharts,readEvidenceRevision} from './historical-evidence-storage.js';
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
 // Real IndexedDB acceptance for the optional coupled-review namespace.
 // Synthetic source only; the ordinary legacy record above is unrelated.
 const field=[{n:'2',name:'Synthetic Charlie'},{n:'1',name:'Synthetic Alpha'},{n:'1A',name:'Synthetic Bravo'},{n:'3',name:'Synthetic Delta'}];
 const identity={track:'Synthetic Test Track',date:'2026-01-01',race:1};
 const chart={file:'synthetic-chart.pdf',sha256:'a'.repeat(64),parsed:{identities:[identity],races:[],pending:[{...identity,reason:'Coupled starter hold',coupledStarterEvidence:{schema:'nyra-coupled-starter-hold-v1',status:'REVIEW_ONLY',starterField:field,sourcePages:[1]}}]}};
 const review={...identity,schema:'nyra-coupled-paid-result-review-v1',reviewState:'REVIEWED_RESEARCH_ONLY',paidOrderKind:'STANDARD_DISTINCT_TOP_TWO_INTERESTS',verified:false,surface:'Dirt',distance:'6F',field,finish:['2','1','1A','3'],interestMap:{'1':'1','1A':'1','2':'2','3':'3'},paidOrder:['2','1'],exactaPair:['2','1'],win2:8.2,place2:{1:4.6,2:3.8},exactaPay:32.6,exactaBase:1,chartProof:{kind:'OFFICIAL_RESULT_CHART',sourceRef:chart.file,sha256:chart.sha256,locator:'synthetic page 1'},interestProof:{kind:'OFFICIAL_FINAL_TOTE',sourceRef:'synthetic-tote.pdf',sha256:'b'.repeat(64),locator:'synthetic final-tote proof'}};
 const bundle={schema:'nyra-historical-archive-evidence-v1',records:[],pendingCharts:[chart],coupledReviews:[{schema:'nyra-archive-coupled-review-v1',scope:'RETROSPECTIVE_RESEARCH_ONLY',verified:false,review}]};
 const rev=await readEvidenceRevision();
 await importEvidenceData(bundle);
 const reviewed=await downloadEvidenceData();
 assert(same(reviewed.records,legacy),'Coupled import changed ordinary records');
 assert(same(reviewed.coupledReviews,bundle.coupledReviews),'Review not stored');
 assert(await readEvidenceRevision()===rev,'Review-only merge changed ordinary evidence revision');
 await importEvidenceData(JSON.parse(JSON.stringify(compactEvidenceBackup(reviewed))));
 assert(same(await downloadEvidenceData(),reviewed),'Compact reimport changed archive');
 await importEvidenceData(backup);
 assert(same(await downloadEvidenceData(),reviewed),'Legacy merge lost coupled evidence');
 await importEvidenceData(backup,{replace:true});
 assert(same(await downloadEvidenceData(),reviewed),'Ordinary-only safe restore lost coupled evidence');
 const conflict=structuredClone(bundle);conflict.coupledReviews[0].review.exactaPay+=1;
 failed=false;try{await importEvidenceData(conflict);}catch(e){failed=/Conflicting coupled review/.test(e.message);}
 assert(failed,'Conflicting review must reject');
 assert(same(await downloadEvidenceData(),reviewed),'Conflicting review altered archive');
 const ordinaryChart={...chart,sha256:'d'.repeat(64),parsed:{identities:[identity],races:[{...identity,verified:true}],pending:[]}};
 failed=false;try{await appendPendingCharts([ordinaryChart]);}catch(e){failed=/overlaps verified ordinary/.test(e.message);}
 assert(failed,'Overlapping verified chart must reject');
 assert(same(await downloadEvidenceData(),reviewed),'Failed overlapping chart altered archive');
 assert(same(await readArchive(),legacy),'Legacy archive changed during coupled checks');
 return {passed:true,records:legacy.length,backup,coupledReviews:reviewed.coupledReviews,coupledReviewChecks:8};
}
