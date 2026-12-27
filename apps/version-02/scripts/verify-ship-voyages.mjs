// Run with node --experimental-strip-types; optional directory exports geometry fixtures.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {sampleShipVoyage,sampleRouteVoyage,shipVoyages,fleetPeriod} from '../src/utils/shipVoyages.ts';
let maxSpeed=0,maxYaw=0;
for(let r=0;r<2;r++){
 for(let t=0;t<fleetPeriod;t+=.2){const a=sampleShipVoyage(t,r),b=sampleShipVoyage(t+.2,r);maxSpeed=Math.max(maxSpeed,Math.hypot((b.coords[0]-a.coords[0])*94900,(b.coords[1]-a.coords[1])*110540)/.2);maxYaw=Math.max(maxYaw,Math.abs(((b.heading-a.heading+540)%360)-180));}
 assert.deepEqual(sampleShipVoyage(0,r),sampleShipVoyage(fleetPeriod,r));
 const states=new Set(shipVoyages[r].samples.map(s=>s.state));for(const s of ['arriving','approaching','moored','departing'])assert(states.has(s));
}
assert(maxSpeed<=2.21);assert(maxYaw<=.071);
const dir=process.argv[2];if(dir){fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'poses.json'),JSON.stringify(shipVoyages.map((v,r)=>({duration:v.duration,samples:Array.from({length:16001},(_,i)=>({t:i*v.duration/16000,...sampleRouteVoyage(i*v.duration/16000,r)}))}))));fs.writeFileSync(path.join(dir,'fleet.json'),JSON.stringify(Array.from({length:24001},(_,i)=>({t:i*fleetPeriod/24000,ships:[sampleShipVoyage(i*fleetPeriod/24000,0),sampleShipVoyage(i*fleetPeriod/24000,1)]}))));}
console.log({maxSpeed,maxYawPer200ms:maxYaw,fleetPeriod,durations:shipVoyages.map(v=>v.duration)});
