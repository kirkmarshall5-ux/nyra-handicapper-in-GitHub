import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {restoredPage} from '../release-card-parser.js';
import {parsePPCard} from '../pp-format-router.js';
import {parseEquibaseResults} from '../equibase-results-parser.js';
import {pairHistoricalCards} from '../historical-batch-pairing.js';
import {reconcileBatchPair} from '../historical-batch-reconcile.js';
import {evaluateHistoricalBatch} from '../historical-batch.js';
import {evaluateHistoricalCard} from '../historical-results.js';
const manifestPath=process.argv[2];if(!manifestPath)throw Error('Usage: node scripts/check-historical-batch.mjs manifest.json');
const root=path.dirname(path.resolve(manifestPath)),manifest=JSON.parse(fs.readFileSync(manifestPath));
const pps=[],charts=[],references=new Map();
async function readPdf(filename){
 const bytes=fs.readFileSync(path.resolve(root,filename)),sha256=createHash('sha256').update(bytes).digest('hex');
 const doc=await getDocument({data:new Uint8Array(bytes),disableFontFace:true}).promise,pages=[];
 try{for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p);const c=await pg.getTextContent({disableNormalization:true});await pg.getOperatorList();const fonts=Object.fromEntries(Object.keys(c.styles).map(k=>[k,pg.commonObjs.get(k)?.name||'']));pages.push({...restoredPage(c.items,p,fonts),items:c.items});}}finally{await doc.destroy();}
 return {pages,sha256};
}
for(const entry of manifest){
 const p=await readPdf(entry.pp),card=parsePPCard(p.pages,{sourceName:path.basename(entry.pp)});card.source_sha256=p.sha256;
 pps.push({file:entry.pp,card});
 const c=await readPdf(entry.chart);charts.push({file:entry.chart,parsed:parseEquibaseResults(c.pages,{sourceRef:path.basename(entry.chart)}),sha256:c.sha256});
 if(entry.reference){const ref=JSON.parse(fs.readFileSync(path.resolve(root,entry.reference)));assert.equal(ref.snapshot.sources[0].sha256,p.sha256,'Reference PP hash mismatch');references.set(card.track+'|'+card.date,ref);}
}
const paired=pairHistoricalCards(pps,charts);assert.deepEqual(paired.issues,[]);
const cards=[],issues=[];let compared=0;
for(const pair of paired.pairs){
 const c=reconcileBatchPair(pair);issues.push(...c.issues);assert.ok(c.snapshot,'No verified races on '+pair.identity);cards.push(c);
 const ref=references.get(c.snapshot.track+'|'+c.snapshot.date);if(!ref)continue;
 const expected=evaluateHistoricalCard(ref.snapshot,ref.officials,'WIN_EXACTA').rows;
 const actual=evaluateHistoricalCard(c.snapshot,c.officials,'WIN_EXACTA').rows;
 const select=r=>({race:r.race,model:r.model,included:r.included,chosenFirst:r.chosenFirst,chosenSecond:r.chosenSecond,stake:r.stake,returned:r.returned});
 assert.deepEqual(actual.map(select),expected.map(select),'Settlement parity '+pair.identity);
 for(const race of c.snapshot.races){const old=ref.snapshot.races.find(r=>r.race.number===race.race.number);assert.ok(old);assert.deepEqual(race.models.map(m=>({id:m.id,rankings:m.rankings})),old.models.map(m=>({id:m.id,rankings:m.rankings})));compared++;}
}
const result=evaluateHistoricalBatch(cards);
assert.deepEqual(evaluateHistoricalBatch(JSON.parse(JSON.stringify(result)).cards),result);
fs.writeFileSync('HISTORICAL_BATCH_AUDIT.json',JSON.stringify({compared,referenceCards:references.size,issues,result},null,2));
console.log({cards:cards.length,compared,referenceCards:references.size,issues:issues.length});
if(!compared)throw Error('No independent single-card reference comparisons completed');
