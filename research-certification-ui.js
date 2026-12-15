import {runBrowserCertification} from './research-browser-run.js';
export async function verifyStoragePreservation(run,storage){
 const key='nyraHistoricalResultsV1';
 const before=storage.getItem(key);
 const report=await run();
 const after=storage.getItem(key);
 const pass=before===after;
 report.stages['Historical storage preservation']={pass,recordPresent:before!==null,method:'Exact before/after comparison of saved Historical Results storage'};
 if(!pass){report.status='FAILED';report.error='Historical storage changed during certification';}
 return report;
}
export function initResearchCertification(root,{pdfPages}){
 const panel=document.createElement('details');
 panel.className='card span12';
 panel.innerHTML='<summary>Advanced: Research Certification</summary><p>Read-only research check. Select the three original files for one card. Existing historical tests are not changed.</p><div style="display:grid;gap:12px"><label>Brisnet PP <input type="file" data-source="pp" accept=".pdf,application/pdf"></label><label>Equibase results <input type="file" data-source="chart" accept=".pdf,application/pdf"></label><label>Historical Batch JSON <input type="file" data-source="batch" accept=".json,application/json"></label></div><p><button type="button" data-run>Run Certification</button> <button type="button" data-download disabled>Download certification report</button></p><p role="status" aria-live="polite" data-status></p><pre data-report style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>';
 root.append(panel);
 const q=s=>panel.querySelector(s),inputs=[...panel.querySelectorAll('input')],run=q('[data-run]'),download=q('[data-download]'),status=q('[data-status]'),output=q('[data-report]');
 let report=null,busy=false;
 const reset=()=>{report=null;download.disabled=true;output.textContent='';status.textContent='';};
 inputs.forEach(i=>i.addEventListener('change',reset));
 run.addEventListener('click',async()=>{
 if(busy)return;
 reset();
 const files=Object.fromEntries(inputs.map(i=>[i.dataset.source,i.files[0]]));
 if(Object.values(files).some(f=>!f)){status.textContent='Select all three original files.';return;}
 busy=true;run.disabled=true;inputs.forEach(i=>i.disabled=true);
 try{
 const pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
 pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
 report=await verifyStoragePreservation(()=>runBrowserCertification(files,{getDocument:pdfjs.getDocument,pdfPages,progress:s=>{status.textContent=s;}}),localStorage);
 status.textContent='Certification: '+report.status+(report.error?' — '+report.error:'');
 output.textContent=Object.entries(report.stages).map(([name,value])=>name+': '+(value.pass===false?'FAILED':'Completed')).join('\n');
 download.disabled=false;
 }catch(e){status.textContent='Certification could not run: '+e.message;}
 finally{busy=false;run.disabled=false;inputs.forEach(i=>i.disabled=false);}
 });
 download.addEventListener('click',()=>{
 if(!report||busy)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='Research_Certification_'+report.createdAt.slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
}
