// Local forward research, not a retrospective backtest or independently timestamped record.
import fs from 'node:fs/promises';
import path from 'node:path';
import {homedir} from 'node:os';
import {readForwardRegistry,settleFromArchive} from '../combo-forward-settlement.mjs';
const [archivePath,outputPath,...extra]=process.argv.slice(2);
if(!archivePath||!outputPath||extra.length)throw Error('Usage: node scripts/combo-forward-settle.mjs historical-database.json new-report.json');
const {seals,invalid}=await readForwardRegistry(path.join(homedir(),'.nyra-combo-forward','captures'));
const archive=JSON.parse(await fs.readFile(archivePath,'utf8'));
const report=await settleFromArchive(seals,archive);
report.invalidRegistryFiles=invalid;
await fs.writeFile(outputPath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({output:outputPath,commonSettled:report.commonSettled,remaining:report.remaining,pending:report.pending.length,blocked:report.blocked.length,invalidRegistryFiles:invalid.length},null,2));
