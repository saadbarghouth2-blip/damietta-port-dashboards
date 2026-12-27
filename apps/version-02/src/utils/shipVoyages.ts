/** Illustrative source-water voyages, not AIS or navigation guidance. */
export type VoyagePoint=[number,number];
export type VoyageState='arriving'|'approaching'|'moored'|'departing';
export type VoyagePose={coords:VoyagePoint;heading:number;state:VoyageState};
type Sample=VoyagePose&{time:number};
const sx=111320*Math.cos(31.48*Math.PI/180),sy=110540;
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const angle=(a:number,b:number,t:number)=>a+(((b-a+540)%360)-180)*t;
const smooth=(t:number)=>t*t*(3-2*t);
function table(route:number){
 const samples:Sample[]=[];let time=0;
 const curve=(p:VoyagePoint[],speed:number,state:VoyageState,head?:number,stop=false)=>{
  const raw:{coords:VoyagePoint;heading:number;distance:number}[]=[];let distance=0;
  for(let i=0;i<=160;i++){const t=i/160,u=1-t;
   const coords:VoyagePoint=[u*u*u*p[0][0]+3*u*u*t*p[1][0]+3*u*t*t*p[2][0]+t*t*t*p[3][0],u*u*u*p[0][1]+3*u*u*t*p[1][1]+3*u*t*t*p[2][1]+t*t*t*p[3][1]];
   const dx=3*u*u*(p[1][0]-p[0][0])+6*u*t*(p[2][0]-p[1][0])+3*t*t*(p[3][0]-p[2][0]);
   const dy=3*u*u*(p[1][1]-p[0][1])+6*u*t*(p[2][1]-p[1][1])+3*t*t*(p[3][1]-p[2][1]);
   if(i)distance+=Math.hypot((coords[0]-raw[i-1].coords[0])*sx,(coords[1]-raw[i-1].coords[1])*sy);
   raw.push({coords,heading:head??(Math.atan2(dx*sx,dy*sy)*180/Math.PI+360)%360,distance});
  }
  const duration=distance/speed;
  for(const r of raw){let f=distance?r.distance/distance:0;if(stop){let lo=0,hi=1;for(let j=0;j<24;j++){let mid=(lo+hi)/2;if(smooth(mid)<f)lo=mid;else hi=mid}f=(lo+hi)/2;}samples.push({...r,time:time+f*duration,state})}time+=duration;
 };
 const dwell=(seconds:number)=>{const last=samples[samples.length-1];samples.push({...last,time,state:'moored'});time+=seconds;samples.push({...last,time,state:'moored'})};
 const lane=route?-.00042:.00042;
 const E:VoyagePoint=[31.7571+lane,31.4891],A:VoyagePoint=[31.7580+lane,31.485],B:VoyagePoint=[31.7563+lane,31.48],C:VoyagePoint=[31.7548+lane,31.4769];
 curve([E,[E[0]-.0003,31.488],[A[0],31.4862],A],2.2,'arriving');
 curve([A,[A[0],31.4836],[B[0],31.4814],B],2.2,'arriving');
 curve([B,[B[0],31.4788],[C[0],31.4778],C],1.5,'arriving');
 if(route===0){
  const P:VoyagePoint=[31.7567,31.4759],D:VoyagePoint=[31.75752,31.4759];
  curve([C,[C[0],31.4741],[31.7567,31.4742],P],.9,'approaching');
  curve([P,[31.7570,31.4759],[31.7573,31.4759],D],.18,'approaching',0,true);dwell(55);
  curve([D,[31.7573,31.4759],[31.7570,31.4759],P],.18,'departing',0,true);
  curve([P,[31.7567,31.4765],[31.7568,31.4776],[31.7567,31.4783]],.9,'departing');
  curve([[31.7567,31.4783],[31.7566,31.4789],[B[0]+.0005,31.4795],[B[0]+.0005,31.48]],1.5,'departing');
 }else{
  const P:VoyagePoint=[31.7530,31.4750],D:VoyagePoint=[31.75204,31.4750];
  curve([C,[C[0],31.4763],[31.7530,31.4760],P],.9,'approaching');
  curve([P,[31.7527,31.4750],[31.7523,31.4750],D],.18,'approaching',180,true);dwell(65);
  curve([D,[31.7523,31.4750],[31.7527,31.4750],P],.18,'departing',180,true);
  curve([P,[31.7530,31.4731],[31.7559,31.4731],[31.7559,31.4752]],.75,'departing');
  curve([[31.7559,31.4752],[31.7559,31.4768],[B[0]+.0005,31.4784],[B[0]+.0005,31.48]],1.5,'departing');
 }
 const O:VoyagePoint=[B[0]+.0005,31.48],N:VoyagePoint=[A[0]+.0005,31.485];
 curve([O,[O[0],31.4815],[N[0],31.4835],N],2.2,'departing');
 curve([N,[N[0],31.4863],[E[0]+.0005,31.4874],[E[0]+.0005,31.4882]],2.2,'departing');
 curve([[E[0]+.0005,31.4882],[E[0]+.0005,31.4902],[E[0]+.0003,31.4902],E],.7,'departing');
 // Retiming imposes bounded acceleration across cruise/approach joins.
 const clean:Sample[]=[];for(const s of samples){const last=clean[clean.length-1];if(last&&Math.hypot((s.coords[0]-last.coords[0])*sx,(s.coords[1]-last.coords[1])*sy)<1e-7&&s.time-last.time<.01)clean[clean.length-1]=s;else clean.push(s)}
 const distances=clean.map((s,i)=>i?Math.hypot((s.coords[0]-clean[i-1].coords[0])*sx,(s.coords[1]-clean[i-1].coords[1])*sy):0);
 const limits=clean.map((s,i)=>{if(!i)return .7;const yaw=Math.abs(((s.heading-clean[i-1].heading+540)%360)-180);return Math.min(distances[i]/Math.max(.000001,s.time-clean[i-1].time),yaw>1e-8?distances[i]*.35/yaw:10)});
 const speeds=limits.map((v,i)=>Math.min(v,limits[(i+1)%limits.length]));
 for(let i=1;i<speeds.length;i++)speeds[i]=Math.min(speeds[i],Math.sqrt(speeds[i-1]**2+2*.025*distances[i]));
 for(let i=speeds.length-2;i>=0;i--)speeds[i]=Math.min(speeds[i],Math.sqrt(speeds[i+1]**2+2*.025*distances[i+1]));
 let clock=0;const timed=clean.map((s,i)=>{if(i)clock+=distances[i]<1e-7?s.time-clean[i-1].time:2*distances[i]/Math.max(.00001,speeds[i]+speeds[i-1]);return {...s,time:clock}});
 return {samples:timed,duration:clock};
}
export const shipVoyages=[table(0),table(1)];
export function sampleRouteVoyage(seconds:number,route:number):VoyagePose{
 const v=shipVoyages[route],time=((seconds%v.duration)+v.duration)%v.duration;let lo=0,hi=v.samples.length-1;
 while(lo+1<hi){const m=(lo+hi)>>1;if(v.samples[m].time<=time)lo=m;else hi=m}
 const a=v.samples[lo],b=v.samples[hi],t=b.time>a.time?(time-a.time)/(b.time-a.time):0;
 return {coords:[mix(a.coords[0],b.coords[0],t),mix(a.coords[1],b.coords[1],t)],heading:angle(a.heading,b.heading,t),state:a.state};
}

// Alternating movements prevent encounters in the narrow entrance. Each voyage
// rotates to start/end at its own berth; all other vessels remain visible.
const departureTimes=shipVoyages.map(v=>{const at=v.samples.findIndex(s=>s.state==='moored');return v.samples[at+1].time});
export const fleetPeriod=shipVoyages[0].duration+shipVoyages[1].duration+120;
export function initialVoyageSeconds(_route:number){return shipVoyages[0].duration-100;}
export function sampleShipVoyage(seconds:number,route:number):VoyagePose{
 const t=((seconds%fleetPeriod)+fleetPeriod)%fleetPeriod;
 const begin=route===0?0:shipVoyages[0].duration+60;
 const elapsed=t-begin,v=shipVoyages[route];
 if(elapsed>=0&&elapsed<v.duration)return sampleRouteVoyage(departureTimes[route]+elapsed,route);
 const dock=sampleRouteVoyage(departureTimes[route]-.01,route);return {...dock,state:'moored'};
}
