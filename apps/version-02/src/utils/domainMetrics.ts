import type { PortFeature } from '../types';
export type DomainQuantity={kind:'area'|'length'|'count';value:number;layer:string};
export function domainQuantity(fs:PortFeature[],layer:string,year?:string):DomainQuantity|null{
 const rows=fs.filter(f=>f.properties.layer===layer&&(!year||f.properties.year===year));
 if(['TerminalEquipment','Gates'].includes(layer)){if(rows.some(f=>!f.properties.asset_id))return null;return{kind:'count',layer,value:new Set(rows.map(f=>String(f.properties.asset_id))).size}}
 const kind=['Roads','Railways','Berths','QuayWalls','UtilityLines','FencesWalls'].includes(layer)?'length':'area',keys=kind==='area'?['area_sqm','Shape_Area']:['length_m','Shape_Length'];let value=0,present=false;
 for(const f of rows){const raw=f.properties[keys[0]]??f.properties[keys[1]];if(raw!==undefined&&raw!==null&&Number.isFinite(Number(raw))){present=true;value+=Number(raw)}}
 return rows.length&&!present?null:{kind,layer,value};
}
export function formatDomain(q:DomainQuantity|null,f:{area:(v:unknown)=>string;length:(v:unknown)=>string;number:(v:unknown)=>string},rtl:boolean):string{
 if(!q)return rtl?'غير متاح':'Unavailable';if(q.kind==='area')return f.area(q.value);if(q.kind==='length')return f.length(q.value);return f.number(q.value)+' '+(rtl?(q.layer==='Gates'?'بوابات':'أوناش ومعدات'):(q.layer==='Gates'?'gates':'cranes and equipment'));
}
export function domainMetricLabel(layer:string,rtl:boolean):string {
 const labels:Record<string,[string,string]>={PortBoundary:['مساحة الميناء','Port area'],Warehouses:['مساحة المخازن','Warehouse footprint'],StorageYards:['مساحة ساحات التخزين','Storage-yard footprint'],Tanks:['مساحة بصمات الخزانات','Tank footprint'],AdministrativeBuildings:['مساحة المباني الإدارية','Administrative footprint'],Terminals:['مساحة محطات التداول','Terminal footprint'],ParkingAreas:['مساحة ساحات الانتظار','Parking footprint'],FunctionalZones:['مساحة المناطق الوظيفية','Functional-zone area'],LandParcels:['مساحة قطع الأراضي','Land-parcel area'],Roads:['أطوال الطرق','Road length'],Railways:['أطوال السكك الحديدية','Railway length'],Berths:['أطوال الأرصفة','Berth length'],TerminalEquipment:['عدد الأوناش ومعدات التداول','Cranes and handling equipment'],Gates:['عدد البوابات','Gates']};return labels[layer]?.[rtl?0:1]??layer;
}
