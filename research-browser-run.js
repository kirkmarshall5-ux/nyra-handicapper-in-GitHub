import {certifyResearchSources} from './research-certification.js';
import {importResearchPDF} from './research-browser-import.js';
import {reconcileBrowserResearch} from './research-browser-reconcile.js';
import {verifyBrowserParity} from './research-browser-parity.js';
import {verifyBrowserChart} from './research-browser-chart.js';
import {verifyBrowserSettlement} from './research-browser-settlement.js';

export async function runBrowserCertification(files,{getDocument,pdfPages,progress=()=>{}}){
 const report={schema:'NYRA-BROWSER-CERTIFICATION-1',createdAt:new Date().toISOString(),status:'FAILED',stages:{},limitations:['Retrospective comparison, not prospective validation','Fresh production chart parsing, not a second parser','Shared production eligibility policy']};
 const stage=async(name,fn)=>{progress(name);const result=await fn();report.stages[name]=result;if(result.pass!==true&&!(name==='Source integrity'&&result.status==='PREFLIGHT_ONLY'))throw Error(name+' failed');return result;};
 try{
 const source=await stage('Source integrity',()=>certifyResearchSources(files));
 const historical=JSON.parse(await files.batch.text()),card={...historical.cards[0],strategyId:historical.strategyId};
 const chart=await stage('Original chart verification',async()=>verifyBrowserChart(await pdfPages(files.chart,progress),card,files.chart.name));
 const imported=await stage('Production import',async()=>{const c=await importResearchPDF(files.pp,getDocument,pdfPages);return {pass:c.track===source.track&&c.date===source.date,card:c};});
 const officials=Object.fromEntries(Object.entries(chart.officials).map(([n,o])=>[n,{...o,sourceSha256:source.chartHash}]));
 const reconciled=await stage('Field reconciliation',()=>{const r=reconcileBrowserResearch([imported.card],[{...card,officials}]);return {...r,pass:r.rows.length>0&&r.rows.every(x=>x.status==='RECONCILED')};});
 await stage('Ranking parity',()=>verifyBrowserParity(reconciled,historical));
 await stage('Settlement parity',()=>verifyBrowserSettlement(card.snapshot,officials,card.strategyId));
 report.status='PASSED';
 }catch(e){report.error=String(e.message||e);}
 return report;
}
