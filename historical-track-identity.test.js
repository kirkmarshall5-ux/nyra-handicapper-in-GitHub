import test from 'node:test';
import assert from 'node:assert/strict';
import {trackKey,inventoryTrackLabel} from './historical-track-identity.js';
test('malformed chart labels display canonical names without changing identity',()=>{
 for(const [raw,expected] of [['AQUEDU < CT','Aqueduct'],['BEL < MONT PARK','Belmont Park'],['CHUR < CHILL DOWNS','Churchill Downs'],['KE / ENELAND','Keeneland'],['SAR / ATOGA','Saratoga'],['W ? OODBINE','Woodbine']]){
  assert.equal(inventoryTrackLabel(raw),expected);
  assert.equal(trackKey(raw),trackKey(expected));
 }
});
test('distinct venues remain distinct and unknown labels remain visible',()=>{
 assert.notEqual(trackKey('Belmont Park'),trackKey('Belmont at the Big A'));
 assert.equal(inventoryTrackLabel('Unknown Venue'),'Unknown Venue');
 assert.equal(trackKey('Los Alamitos TB'),trackKey('Los Alamitos Race Course'));
});
