import {activeRunner} from './active-field.js';
import {rankCA2Locked as rankCA2} from './ca2-raceday.js';
import {attachKey3Evidence} from './ca2-key3-history.js';
// Retrospective only: never use official finishing order or payouts to rank.
export function captureHistoricalCA2(snapshotRace,brisRace){
 if(!brisRace)return {race:snapshotRace,pending:'Original Brisnet race unavailable'};
 try{
  const activeField=(brisRace.horses??[]).filter(activeRunner);
  const result=rankCA2(brisRace,snapshotRace.race.date);
  const race=attachKey3Evidence(snapshotRace,{...brisRace,activeField},result);
  return {race:{...race,ca2:{...race.ca2,provenance:'RETROSPECTIVE'}},pending:null};
 }catch(e){return {race:snapshotRace,pending:e.message};}
}
