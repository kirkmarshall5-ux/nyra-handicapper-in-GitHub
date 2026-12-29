// A review hold is inventory metadata, not an official result or payout.
const categories=new Set(['Win-only chart','Nonfinishers and race-day DQ','Third/fourth-place tie','First-place dead heat','Later disqualification / paid-order discrepancy','Coupled entry']);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
export function reviewedExceptionHold(snapshot,n,o){
 const h=o?.exceptionReview;
 if(o?.verified!==false||o.nonstandard!==true||!nonempty(o.chartIssue)||!nonempty(o.sourceRef)||!h||
 h.schema!=='nyra-historical-exception-review-v1'||h.state!=='REVIEWED_SETTLEMENT_HOLD'||h.scope!=='NO_AUTOMATIC_SETTLEMENT'||
 h.track!==snapshot.track||h.date!==snapshot.date||h.race!==Number(n)||
 !categories.has(h.category)||!nonempty(h.reason)||!nonempty(h.checkpoint)||h.sourceRef!==o.sourceRef||
 !['LOCAL_CHART','PRIOR_RESEARCH_REFERENCE'].includes(h.sourceKind)||
 (h.sourceKind==='LOCAL_CHART'&&!/^[a-f0-9]{64}$/.test(h.sourceSha256??''))||
 ['finish','win2','place2','exactaPay','exactaPayouts','exactaBase','officialPositions','finishTies'].some(k=>Object.hasOwn(o,k)))return null;
 return {category:h.category,reason:h.reason,sourceRef:h.sourceRef,sourceKind:h.sourceKind,sourceSha256:h.sourceSha256??null,checkpoint:h.checkpoint};
}

