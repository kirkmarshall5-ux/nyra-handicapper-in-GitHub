import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {validateSeal} from './combo-forward-validation.mjs';
import {trackKey} from './historical-track-identity.js';

// One immutable capture per normalized race identity. No production integration.
export function registryKey(race) {
  const track = trackKey(String(race?.track ?? '').normalize('NFKC'));
  const date = race?.date, number = Number(race?.number);
  if (!track || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isSafeInteger(number) || number < 1) throw Error('Invalid race identity');
  return createHash('sha256').update(JSON.stringify([track,date,number])).digest('hex');
}
export async function registerCapture(directory, seal, {beforePublish=()=>{}}={}) {
  const record = validateSeal(seal);
  const key = registryKey(record.race);
  await fs.mkdir(directory,{recursive:true,mode:0o700});
  const target = path.join(directory,key+'.json');
  // Earlier research drafts used a whitespace-normalized key. Refuse a
  // duplicate under that filename too, without moving or rewriting evidence.
  for (const name of await fs.readdir(directory)) {
    if (!/^[a-f0-9]{64}\.json$/.test(name) || name===key+'.json') continue;
    const saved=validateSeal(JSON.parse(await fs.readFile(path.join(directory,name),'utf8')));
    if (registryKey(saved.race)===key) throw Error('Race already registered under legacy key; no replacement or duplicate');
  }
  const temporary = path.join(directory,'.'+randomUUID()+'.tmp');
  try {
    const handle = await fs.open(temporary,'wx',0o600);
    try { await handle.writeFile(JSON.stringify(seal,null,2)); await handle.sync(); }
    finally { await handle.close(); }
    // Atomic exclusive publication: concurrent writers cannot replace a capture.
    try { beforePublish(); await fs.link(temporary,target); }
    catch (error) { if(error.code==='EEXIST') throw Error('Race already registered; no replacement or duplicate'); throw error; }
    return {key,path:target};
  } finally { await fs.rm(temporary,{force:true}); }
}
export async function readCapture(directory,race) {
  const key=registryKey(race);
  const seal=JSON.parse(await fs.readFile(path.join(directory,key+'.json'),'utf8'));
  if(registryKey(validateSeal(seal).race)!==key) throw Error('Registry identity mismatch');
  return seal;
}

