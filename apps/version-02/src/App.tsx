import DomainAnalytics from './components/DomainAnalytics';
import {domainQuantity,formatDomain,domainMetricLabel} from './utils/domainMetrics';
﻿import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Scene3DMap from './components/Scene3DMap';
import type { JSX } from 'react';
import type { LayerMetric, PortData, PortFeature, QualityMode, YearMode } from './types';
import { I18nProvider, useI18n } from './i18n';
import type { LocaleCode } from './i18n';

type GeometryFilter='all'|'polygon'|'line'|'point';
type ChangeFilter='all'|'added'|'updated'|'existing';
type FocusFilter='all'|'berths'|'tanks'|'cranes'|'transport'|'warehouses'|'yards'|'terminals';
type DashboardView='map'|'operations'|'analytics';
type KpiGroup='overview'|'infrastructure'|'equipment';
type Tab='features'|'layers'|'attributes'|'schema'|'development'|'timeline';
type SelectOption={value:string;label:string};
const focusGroups:Record<FocusFilter,string[]>={all:[],berths:['Berths','QuayWalls'],tanks:['Tanks'],cranes:['TerminalEquipment'],transport:['Roads','Railways'],warehouses:['Warehouses','AdministrativeBuildings'],yards:['StorageYards','ParkingAreas'],terminals:['Terminals']};
const detailFields:Partial<Record<FocusFilter,string[]>>={berths:['berth_type','cargo_type','depth_class'],tanks:['capacity_unit'],cranes:['equipment_type'],transport:['subtype_code'],yards:['storage_type','cargo_type','capacity_unit'],terminals:['terminal_type','cargo_type','capacity_unit']};
const num=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)?n:0};
const measure=(f:PortFeature)=>({area:f.geometry.type.includes('Polygon')?num(f.properties.area_sqm??f.properties.Shape_Area):0,line:f.geometry.type.includes('Line')?num(f.properties.length_m??f.properties.Shape_Length):0});
const changeOf=(f:PortFeature):ChangeFilter=>{const c=String(f.properties.changeClass??'').toLowerCase();return c.includes('added')?'added':c.includes('updated')?'updated':'existing'};
const layerChange=(m:LayerMetric)=>Math.max(m.statusAdded2026??0,m.addedAssetIds??0,m.deltaCount??0);
const pct=(a:number,b:number)=>b?`${Math.round(a/b*100)}%`:'0%';
function geomOk(f:PortFeature,g:GeometryFilter){return g==='all'||(g==='polygon'&&f.geometry.type.includes('Polygon'))||(g==='line'&&f.geometry.type.includes('Line'))||(g==='point'&&f.geometry.type.includes('Point'))}
function searchOk(f:PortFeature,q:string){return !q||Object.values(f.properties).some(v=>v!=null&&String(v).toLowerCase().includes(q))}
function CustomSelect({label,value,options,onChange,disabled=false}:{label:string;value:string;options:SelectOption[];onChange:(v:string)=>void;disabled?:boolean}){const selected=options.find(option=>option.value===value)??options[0];return <label className={`customSelect nativeSelect ${disabled?'disabled':''}`}><span className="customSelectLabel">{label}</span><span className="nativeSelectValue" aria-hidden="true"><span>{selected?.label??''}</span><i/></span><select className="nativeSelectControl" aria-label={label} title={selected?.label??label} value={value} disabled={disabled} onChange={event=>onChange(event.target.value)}>{options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
function LanguageSwitcher(){const{locale,setLocale,t,localeOptions}=useI18n();return <div className="languageSwitcher"><CustomSelect label={t('language')} value={locale} onChange={v=>setLocale(v as LocaleCode)} options={localeOptions}/></div>}
function StatCard({title,value,sub,tone='normal'}:{title:string;value:string;sub?:string;tone?:'normal'|'good'|'warn'|'blue'}){return <article className={`statCard ${tone}`}><span>{title}</span><b>{value}</b>{sub&&<small>{sub}</small>}</article>}
function PanelTitle({code,title,right}:{code?:string;title:string;right?:React.ReactNode}){return <div className="panelTitle"><div>{code&&<span>{code}</span>}<h2>{title}</h2></div>{right}</div>}
function LayerRow({metric,features,year,visible,active,onToggle,onSelect}:{metric:LayerMetric;features:PortFeature[];year:string;visible:boolean;active:boolean;onToggle:()=>void;onSelect:()=>void}){const{t,td,format,dir}=useI18n();return <div className={`layerRow ${active?'active':''}`}><label><input type="checkbox" checked={visible} onChange={onToggle}/><span>{td(metric.id,metric.aliasAr)}</span></label><button onClick={onSelect}>{t('layer.focus')}</button><b>{formatDomain(domainQuantity(features,metric.id,year),format,dir==='rtl')}</b></div>}
const ATTR_LABELS_AR:Record<string,string>={name_ar:'الاسم العربي',name_en:'الاسم الإنجليزي',terminal_type:'نوع المحطة',cargo_type:'نوع البضاعة',berth_type:'نوع الرصيف',depth_class:'تصنيف الغاطس',equipment_type:'نوع المعدة',storage_type:'نمط التخزين',capacity_unit:'وحدة السعة',capacity:'السعة التشغيلية',road_class:'فئة الطريق',gate_type:'نوع البوابة',zone_type:'النطاق الوظيفي',status:'حالة التشغيل',parent_id:'الأصل / المحطة التابعة',event_year:'سنة التطوير'};
const HIDDEN_AUDIT_KEYS=new Set(['asset_id','layer','layerAliasAr','year','changeClass','changeLabelAr','geometry_type','datasetAr','OBJECTID','GlobalID','featureKey','created_user','last_edited_user','created_date','last_edited_date','created user','last edited user','created date','last edited date','Shape_Length','Shape_Area','change_status','subtype_code','source']);
const ALLOWED_POPUP_KEYS=['name_ar','terminal_type','cargo_type','berth_type','depth_class','equipment_type','storage_type','capacity','capacity_unit','road_class','gate_type','zone_type','status','parent_id','event_year','name_en'];
const EQUIP_TYPE_AR:Record<string,string>={'1':'نوع المعدة المسجل (1)','2':'نوع المعدة المسجل (2)','3':'نوع المعدة المسجل (3)','4':'نوع المعدة المسجل (4)'};
function AttributeInspector({selected,fieldPriority=[],compact=false}:{selected:PortFeature|null;fieldPriority?:string[];compact?:boolean}){const{t,td,format,locale}=useI18n();if(!selected)return <div className="emptyState"><h3>{t('asset.pickTitle')}</h3><p>{t('asset.pickBody')}</p></div>;const order=[...new Set([...fieldPriority,...ALLOWED_POPUP_KEYS])];const attrs=Object.entries(selected.properties).filter(([k,v])=>{if(HIDDEN_AUDIT_KEYS.has(k)||v==null||String(v).trim()==='')return false;if(compact&&!ALLOWED_POPUP_KEYS.includes(k))return false;return true}).sort(([a],[b])=>{const ia=order.indexOf(a),ib=order.indexOf(b);return ia>=0||ib>=0?(ia<0?1:ib<0?-1:ia-ib):a.localeCompare(b)}).slice(0,compact?10:Infinity);const m=measure(selected);const displayName=selected.properties.name_ar??selected.properties.name_en;const hasParent=selected.properties.parent_id!=null&&String(selected.properties.parent_id).trim()!=='';const hasMeasures=m.area>0||m.line>0||hasParent;return <><div className="selectedHeader"><span>{td(selected.properties.changeClass,selected.properties.changeLabelAr)}</span><h3>{format.text(selected.properties.asset_id)}</h3>{displayName&&<strong className="selectedSubName">{String(displayName)}</strong>}<p>{td(selected.properties.layer,selected.properties.layerAliasAr)} · {selected.properties.year}</p>{hasMeasures&&<div className="selectedMeasures">{m.area>0&&<div><small>{t('asset.area')}</small><b>{format.area(m.area)}</b></div>}{m.line>0&&<div><small>{t('asset.length')}</small><b>{format.length(m.line)}</b></div>}{hasParent&&<div><small>{locale==='ar'?'الأصل التابع':'Parent ID'}</small><b>{format.text(selected.properties.parent_id)}</b></div>}</div>}</div>{attrs.length>0&&<div className="attributeList">{attrs.map(([k,v])=>{const raw=String(v);const val=locale==='ar'&&k==='equipment_type'&&EQUIP_TYPE_AR[raw]?EQUIP_TYPE_AR[raw]:td(v);return <div key={k}><span>{locale==='ar'?(ATTR_LABELS_AR[k]??k.replaceAll('_',' ')):k.replaceAll('_',' ')}</span><b>{val}</b></div>})}</div>}</>}
function DenseDetailsPanel({tab,setTab,allFeatures,onSelectTimelineYear}:{dashboardView:DashboardView;tab:Tab;setTab:(t:Tab)=>void;features:PortFeature[];allFeatures:PortFeature[];tableRows:PortFeature[];layers:LayerMetric[];selected:PortFeature|null;setSelected:(f:PortFeature)=>void;data:PortData['metadata'];onSelectTimelineYear:(y:number)=>void}){
 const {dir}=useI18n();const rtl=dir==='rtl';const tabs:Tab[]=['features','layers','timeline','development'];const active=tabs.includes(tab)?tab:'features';const labels={features:rtl?'ملخص التطور':'Development overview',layers:rtl?'مقارنة القطاعات':'Sector comparison',timeline:rtl?'مقارنة السنتين':'Year comparison',development:rtl?'نسب التغير':'Change rates'};
 return <><div className="tabs denseTabs">{tabs.map(x=><button key={x} onClick={()=>setTab(x)} className={active===x?'active':''}>{labels[x as keyof typeof labels]}</button>)}</div><div className="densePanelContent"><DomainAnalytics active={active} features={allFeatures} onSelectYear={onSelectTimelineYear}/></div></>;
}

function Dashboard({portData}:{portData:PortData}){const{locale,dir,t,td,format}=useI18n();const data=portData.metadata;const layers=useMemo(()=>data.layerMetrics.filter(m=>m.hasData).sort((a,b)=>b.count2026-a.count2026),[data.layerMetrics]);const allIds=useMemo(()=>layers.map(l=>l.id),[layers]);const datasets=useMemo(()=>[...new Set(layers.map(l=>l.datasetAr).filter(Boolean))], [layers]);const statusOptions=useMemo(()=>[...new Set(portData.features.map(f=>f.properties.status).filter(Boolean).map(String))].sort(),[portData.features]);const focusOptions=Object.keys(focusGroups) as FocusFilter[];
const[yearMode,setYearMode]=useState<YearMode>('2026'),[dashboardView,setDashboardView]=useState<DashboardView>('map'),[kpiGroup,setKpiGroup]=useState<KpiGroup>('overview'),[selectedLayer,setSelectedLayer]=useState('all'),[dataset,setDataset]=useState('all'),[visibleLayers,setVisibleLayers]=useState<Set<string>>(()=>new Set(allIds)),[geometry,setGeometry]=useState<GeometryFilter>('all'),[change,setChange]=useState<ChangeFilter>('all'),[status,setStatus]=useState('all'),[focus,setFocus]=useState<FocusFilter>('all'),[detail,setDetail]=useState('all'),[search,setSearch]=useState(''),[tab,setTab]=useState<Tab>('features'),[selected,setSelected]=useState<PortFeature|null>(null);const quality:QualityMode='full';const[debouncedSearch,setDebouncedSearch]=useState('');useEffect(()=>{const timer=window.setTimeout(()=>setDebouncedSearch(search.trim().toLowerCase()),220);return()=>window.clearTimeout(timer)},[search]);const q=useDeferredValue(debouncedSearch);
useEffect(()=>setVisibleLayers(new Set(allIds)),[allIds]);
useEffect(()=>{if(dashboardView==='analytics'&&!['features','layers','timeline','development'].includes(tab))setTab('features');},[dashboardView,tab]);
const detailOptions=useMemo(()=>{const fields=detailFields[focus]??[],opts=new Set<string>(),allowed=new Set(focusGroups[focus]);for(const f of portData.features){if(focus!=='all'&&!allowed.has(f.properties.layer))continue;for(const field of fields){const v=f.properties[field];if(v!==undefined&&v!==null&&v!=='')opts.add(`${field}=${v}`)}}return[...opts].sort()},[portData.features,focus]);useEffect(()=>{if(detail!=='all'&&!detailOptions.includes(detail))setDetail('all')},[detail,detailOptions]);
const base=useMemo(()=>portData.features.filter(f=>{const p=f.properties;if(!visibleLayers.has(p.layer))return false;if(selectedLayer!=='all'&&p.layer!==selectedLayer)return false;if(dataset!=='all'&&p.datasetAr!==dataset)return false;if(focus!=='all'&&!focusGroups[focus].includes(p.layer))return false;if(detail!=='all'){const[a,b]=detail.split('=');if(String(p[a]??'')!==b)return false}if(!geomOk(f,geometry))return false;if(status!=='all'&&String(p.status??'')!==status)return false;return searchOk(f,q)}),[portData.features,visibleLayers,selectedLayer,dataset,focus,detail,geometry,status,q]);
const visible=useMemo(()=>base.filter(f=>{if(change!=='all'&&changeOf(f)!==change)return false;if(yearMode==='2016'&&f.properties.year!=='2016')return false;if(yearMode==='2026'&&f.properties.year!=='2026')return false;if(yearMode==='changes'&&!(f.properties.year==='2026'&&changeOf(f)==='added'))return false;return true}),[base,yearMode,change]);const rows=useMemo(()=>visible.slice(0,220),[visible]);const fLabels={all:t('focus.all'),berths:t('focus.berths'),tanks:t('focus.tanks'),cranes:t('focus.cranes'),transport:t('focus.transport'),warehouses:t('focus.warehouses'),yards:t('focus.yards'),terminals:t('focus.terminals')} as Record<FocusFilter,string>;const gLabels={all:t('geometry.all'),polygon:t('geometry.polygon'),line:t('geometry.line'),point:t('geometry.point')} as Record<GeometryFilter,string>;const yLabels={compare:t('year.compare'),'2026':t('year.2026'),'2016':t('year.2016'),changes:t('year.changes')} as Record<YearMode,string>;const dashboardLabels={map:t('dashboard.map'),operations:dir==='rtl'?'مستكشف الميناء':'Port explorer',analytics:t('dashboard.analytics')} as Record<DashboardView,string>;const kpiGroupLabels={overview:t('kpi.group.overview'),infrastructure:t('kpi.group.infrastructure'),equipment:t('kpi.group.equipment')} as Record<KpiGroup,string>;const fields:Record<string,string>={berth_type:t('field.berth_type'),cargo_type:t('field.cargo_type'),depth_class:t('field.depth_class'),equipment_type:t('field.equipment_type'),terminal_type:t('field.terminal_type'),storage_type:t('field.storage_type'),capacity_unit:t('field.capacity_unit'),subtype_code:t('field.subtype_code')};const detailLabel=(x:string)=>{if(x==='all')return t('filter.detailAll');const[a,b]=x.split('=');return `${fields[a]??a}: ${td(b)}`};const selectTimelineYear=(targetYear:number)=>setYearMode(targetYear===2016?'2016':'2026');const clear=()=>{setYearMode('2026');setSelectedLayer('all');setDataset('all');setVisibleLayers(new Set(allIds));setGeometry('all');setChange('all');setStatus('all');setFocus('all');setDetail('all');setSearch('');setSelected(null);};const legendMetricYear: '2016'|'2026'=yearMode==='2016'?'2016':'2026';const legendLayerItems=layers.map(l=>({id:l.id,label:td(l.id,l.aliasAr),visible:visibleLayers.has(l.id),count:0,metricDisplay:formatDomain(domainQuantity(portData.features,l.id,legendMetricYear),format,dir==='rtl'),metricTitle:legendMetricYear}));const toggleLegendLayer=(id:string)=>{setSelectedLayer('all');setVisibleLayers(c=>{const n=new Set(c);n.has(id)?n.delete(id):n.add(id);return n})};const card=(layer:string)=><StatCard key={layer} title={domainMetricLabel(layer,dir==='rtl')} value={formatDomain(domainQuantity((layer==='PortBoundary'||yearMode==='changes'?portData.features:visible).filter(f=>f.properties.year===legendMetricYear),layer),format,dir==='rtl')} sub={yearMode==='compare'?`2016: ${formatDomain(domainQuantity(portData.features,layer,'2016'),format,dir==='rtl')} → 2026: ${formatDomain(domainQuantity(portData.features,layer,'2026'),format,dir==='rtl')}`:yearMode==='changes'?(dir==='rtl'?'إجمالي القطاع في 2026، وليس مساحة إنشاء جديدة':'Sector total in2026, not newly constructed area'):layer==='PortBoundary'?(dir==='rtl'?'مساحة مرجعية · '+legendMetricYear:'Reference area · '+legendMetricYear):yLabels[yearMode]}/>;const kpiCards={overview:(selectedLayer!=='all'?[selectedLayer]:focus!=='all'?focusGroups[focus]:['PortBoundary','StorageYards','Warehouses']).slice(0,3).map(card),infrastructure:[card('Berths'),card('Roads'),card('Railways')],equipment:[card('Tanks'),card('TerminalEquipment'),card('Gates')]} as Record<KpiGroup,JSX.Element[]>;
const filterFocusKey=JSON.stringify([selectedLayer,focus,dataset,geometry,change,status,detail,q,[...visibleLayers].sort()]);
useEffect(()=>{setSelected(null)},[filterFocusKey,yearMode]);
const appliedContext=[yLabels[yearMode],selectedLayer!=='all'?td(selectedLayer):focus!=='all'?fLabels[focus]:'',q?(dir==='rtl'?'بحث: ':'Search: ')+q:'',dataset!=='all'?td(dataset):'',geometry!=='all'?gLabels[geometry]:'',status!=='all'?td(status):'',detail!=='all'?detailLabel(detail):'',change!=='all'?td(change):'',visibleLayers.size!==allIds.length&&selectedLayer==='all'?(dir==='rtl'?'طبقات مخصصة':'Custom layers'):''].filter(Boolean).join(' · ');
return <main className={`app locale-${locale}`} dir={dir} data-locale={locale} data-dir={dir}><header className="topbar"><section className="brand"><img className="logo companyLogo" src="/company-logo.webp" alt="Geo Informatics for Information Systems"/><div><span className="i18nSubtitle">{t('brand.subtitle')}</span><h1 className="i18nTitle">{t('brand.title')}</h1></div></section><section className="topControls">{(['2016','2026','changes'] as YearMode[]).map(m=><button key={m} title={m==='compare'?(dir==='rtl'?'عرض بيانات 2016 و2026 معًا على الخريطة':'Overlay the 2016 and2026 source datasets'):m==='changes'?(dir==='rtl'?'الإضافات المسجلة في 2026':'Source-classified additions recorded in2026'):yLabels[m]} aria-label={m==='compare'?(dir==='rtl'?'عرض السنتين معًا: بيانات 2016 و2026':'Show both2016 and2026 datasets'):m==='changes'?(dir==='rtl'?'الإضافات المسجلة في 2026':'Additions recorded in2026'):yLabels[m]} className={yearMode===m?'active':''} onClick={()=>{setYearMode(m)}}>{yLabels[m]}</button>)}</section><section className="qualitySwitch"><LanguageSwitcher/></section></header><section className="kpiCarousel"><div className="dashboardTabs">{(Object.keys(dashboardLabels) as DashboardView[]).map(v=><button key={v} className={dashboardView===v?'active':''} onClick={()=>setDashboardView(v)}>{dashboardLabels[v]}</button>)}</div><div className="kpiGroupTabs">{(Object.keys(kpiGroupLabels) as KpiGroup[]).map(g=><button key={g} className={kpiGroup===g?'active':''} onClick={()=>setKpiGroup(g)}>{kpiGroupLabels[g]}</button>)}</div><div className="kpiStrip">{kpiCards[kpiGroup]}</div></section><section className={`layout dashboard-${dashboardView}`}>
<section className="panel scenePanel sceneWithFilterContext"><div className="filterContextBanner" role="status" aria-live="polite"><span>{dir==='rtl'?'العرض الحالي':'Current view'}</span><b>{appliedContext}</b></div>{!visible.length&&<div className="mapEmptyFeedback"><b>{dir==='rtl'?'لا توجد معالم مطابقة':'No matching map content'}</b><button onClick={clear}>{dir==='rtl'?'إعادة ضبط الفلاتر':'Reset filters'}</button></div>}<Scene3DMap filterFocusKey={filterFocusKey} features={visible} allFeaturesForBounds={portData.features} styles={data.styles} selectedId={selected?.id??null} onSelect={setSelected} quality={quality} yearMode={yearMode} localeDir={dir} translateData={td} t={t} format={format} legendYear={legendMetricYear} legendLayers={legendLayerItems} onToggleLayer={toggleLegendLayer} onShowAllLayers={()=>setVisibleLayers(new Set(allIds))} onHideAllLayers={()=>setVisibleLayers(new Set())}/>{selected&&<div className="assetPopup" dir={dir}><PanelTitle code="04" title={t('asset.data')} right={<button className="tinyBtn" onClick={()=>setSelected(null)}>{t('asset.close')}</button>}/><AttributeInspector selected={selected} fieldPriority={data.fieldPriority??[]} compact/></div>}</section>{dashboardView==='operations'&&<aside className="panel filtersPanel"><PanelTitle title={dir==='rtl'?'مستكشف الميناء':'Port explorer'} right={<button className="tinyBtn" onClick={clear}>{dir==='rtl'?'مسح الفلاتر':'Reset filters'}</button>}/><div className="searchBox"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t('filter.search')}/>{search&&<button onClick={()=>setSearch('')}>x</button>}</div><div className="explorerPrimary"><CustomSelect label={t('filter.focus')} value={focus} onChange={v=>{setFocus(v as FocusFilter);setDetail('all');setSelectedLayer('all');setVisibleLayers(new Set(allIds))}} options={focusOptions.map(x=>({value:x,label:fLabels[x]}))}/></div><details className="explorerAdvanced"><summary>{dir==='rtl'?'فلاتر إضافية':'More filters'}</summary><div className="selectGrid"><CustomSelect label={t('filter.dataset')} value={dataset} onChange={setDataset} options={[{value:'all',label:t('filter.datasetAll')},...datasets.map(d=>({value:d,label:td(d)}))]}/><CustomSelect label={t('filter.detail')} value={detail} onChange={setDetail} options={[{value:'all',label:t('filter.detailAll')},...detailOptions.map(o=>({value:o,label:detailLabel(o)}))]}/><CustomSelect label={t('filter.geometry')} value={geometry} onChange={v=>setGeometry(v as GeometryFilter)} options={(Object.keys(gLabels) as GeometryFilter[]).map(x=>({value:x,label:gLabels[x]}))}/><CustomSelect label={t('filter.change')} value={change} onChange={v=>setChange(v as ChangeFilter)} options={[{value:'all',label:t('change.all')},{value:'added',label:t('change.added')},{value:'updated',label:t('change.updated')},{value:'existing',label:t('change.existing')}]}/><CustomSelect label={t('filter.status')} value={status} onChange={setStatus} options={[{value:'all',label:t('filter.statusAll')},...statusOptions.map(s=>({value:s,label:td(s)}))]}/></div></details><PanelTitle title={t('layers.title')} /><div className="layerList">{layers.map(m=><LayerRow key={m.id} metric={m} features={portData.features} year={legendMetricYear} visible={visibleLayers.has(m.id)} active={selectedLayer===m.id} onToggle={()=>{setSelectedLayer('all');setVisibleLayers(c=>{const n=new Set(c);n.has(m.id)?n.delete(m.id):n.add(m.id);return n})}} onSelect={()=>{setFocus('all');setDetail('all');setSelectedLayer(m.id);setVisibleLayers(new Set([m.id]))}}/>)}</div></aside>}{dashboardView==='analytics'&&<section className="panel analyticsPanel"><DenseDetailsPanel dashboardView={dashboardView} tab={tab} setTab={setTab} features={visible} allFeatures={portData.features} tableRows={rows} layers={layers} selected={selected} setSelected={setSelected} data={data} onSelectTimelineYear={selectTimelineYear}/></section>}</section></main>}
const SPLASH_DURATION_MS=5000;
function LoadingSplash({progress,locale,dir,data}:{progress:number;locale:LocaleCode;dir:'ltr'|'rtl';data?:PortData|null}){
  const {format}=useI18n();const welcomeMetric=(layer:string)=>data?formatDomain(domainQuantity(data.features,layer,'2026'),format,dir==='rtl'):'—';
  const isAr=locale==='ar';
  const steps=[
    {pct:18,title:isAr?'قاعدة بيانات الميناء':'Port source data',meta:'2016 /2026'},
    {pct:45,title:isAr?'مرافق الميناء ومحطات التداول':'Facilities and terminals',meta:isAr?'استكشاف':'EXPLORE'},
    {pct:72,title:isAr?'مشهد ثلاثي الأبعاد ورحلات بحرية':'3D view and vessel journeys',meta:'3D'},
    {pct:92,title:isAr?'مقارنة المساحات والأطوال':'Area and length comparisons',meta:'2016 /2026'}
  ];
  const activeStage=progress<28?(isAr?'تهيئة قاعدة البيانات المكانية لميناء دمياط…':'Initializing Damietta Port spatial database…'):progress<58?(isAr?'تجهيز الأرصفة البحرية ومحطات التداول…':'Preparing berths and specialized terminals…'):progress<86?(isAr?'تشغيل المحرك ثلاثي الأبعاد وحركة السفن…':'Starting 3D engine & marine traffic…'):(isAr?'جارٍ فتح مساحة العمل التفاعلية…':'Opening interactive workspace…');
  return <main className={`loadingScreen damiettaSplash ${progress>95?'splashLeaving':''}`} dir={dir}>
    <div className="splashGridBg"/>
    <div className="splashAmbientGlow"/>
    <section className="splashCard splashPro splashMaritime">
      <header className="splashTopBar">
        <div className="splashBrand">
          <div className="splashLogoWrap">
            <span className="splashLogoRing"/>
            <img className="splashLogo" src="/company-logo.webp" alt="Geo Informatics for Information Systems"/>
          </div>
          <div>
            <strong>{isAr?'منظومة التوأم الرقمي — ميناء دمياط':'Damietta Port — Digital Twin Platform'}</strong>
            <span>{isAr?'جيومعلوماتية نظم المعلومات الجغرافية':'Geo Informatics for Information Systems'}</span>
          </div>
        </div>
        <div className="splashLiveBadge"><i/><span>{isAr?'تهيئة النظام':'SYSTEM INIT'}</span></div>
      </header>
      <div className="splashBody">
        <div className="splashVisualPane">
          <div className="splashVisualHeader">
            <div className="splashVisualHeading"><span>{isAr?'ميناء دمياط':'DAMIETTA PORT'}</span><b>{isAr?'رؤية متكاملة للميناء':'A connected view of the port'}</b></div>
            <div className="splashCoords"><span>31.4602° N</span><span>31.7628° E</span></div>
          </div>
          <svg viewBox="0 0 600 330" className="harborSvgPro harborWelcomeDepth" aria-hidden="true">
            <defs>
              <linearGradient id="welcomeSkyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#e8f1f6"/>
                <stop offset="100%" stopColor="#f4f8fa"/>
              </linearGradient>
              <linearGradient id="welcomeSeaDeep" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1b546c"/>
                <stop offset="100%" stopColor="#26738a"/>
              </linearGradient>
              <linearGradient id="welcomeRadarCone" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#2699d6" stopOpacity="0.32"/>
                <stop offset="100%" stopColor="#2699d6" stopOpacity="0"/>
              </linearGradient>
            </defs>
            <rect width="600" height="330" fill="url(#welcomeSkyGrad)"/>
            {/* Subtle Radar Telemetry */}
            <g className="welcomeRadarGroup" transform="translate(505 56)">
              <circle r="34" fill="none" stroke="#2699d6" strokeOpacity="0.2" strokeWidth="1" strokeDasharray="4 4"/>
              <circle r="20" fill="none" stroke="#1b3856" strokeOpacity="0.22" strokeWidth="1"/>
              <circle className="welcomeRadarPulse" r="10" fill="none" stroke="#2699d6" strokeWidth="1.5"/>
              <path className="welcomeRadarSweep" d="M0 0 L0 -34 A34 34 0 0 1 28 -19 Z" fill="url(#welcomeRadarCone)"/>
              <circle r="2.8" fill="#1b3856"/>
            </g>
            {/* Sea Basin Layers */}
            <path d="M0 186 328 122 600 215V330H0Z" fill="url(#welcomeSeaDeep)"/><path d="M0 239 342 168 600 259V330H0Z" fill="#174c63"/>
            <g className="welcomeSeaLines" fill="none" stroke="#89c3cf" strokeWidth="1.6" strokeLinecap="round" opacity=".55"><path d="m14 265 58-12m-38 43 69-14m342 5 67 21m-27-67 79 25m-118 34 51 18"/></g>
            <g className="welcomeSeaLinesAlt" fill="none" stroke="#bce3ea" strokeWidth="1.2" strokeLinecap="round" opacity=".38"><path d="m88 282 46-10m220 26 58 17m-290-35 44-9"/></g>
            {/* Quay Wall & Apron */}
            <path d="M19 156 342 95 600 184V215L330 128 19 188Z" fill="#d4d8ce"/><path d="M19 176 337 116 600 204V216L330 129 19 189Z" fill="#6f8286"/><path d="m25 170 310-58 257 86" fill="none" stroke="#eff1dd" strokeWidth="3" strokeDasharray="10 8"/>
            {/* Warehouse */}
            <g stroke="#73868b" strokeWidth="1.2"><path d="m356 71 111-21 82 30-111 21Z" fill="#b8c4c6"/><path d="m356 71 82 30v47l-82-28Z" fill="#849b9f"/><path d="m438 101 111-21v46l-111 22Z" fill="#dce3df"/><path d="m372 73 81-16m-61 23 81-16m-61 23 81-16" stroke="#e8eeeb"/><path d="m453 108 77-15m-77 25 77-15m-77 25 77-15" stroke="#a0b0b1"/></g>
            {/* Grain Silos */}
            <g stroke="#7b969e" strokeWidth="1.1"><path d="M63 105v41c0 12 40 12 40 0v-41" fill="#c7d4d5"/><ellipse cx="83" cy="105" rx="20" ry="8" fill="#f6f8f5"/><path d="M111 91v47c0 12 40 12 40 0V91" fill="#b4c7ca"/><ellipse cx="131" cy="91" rx="20" ry="8" fill="#f5f7f3"/><path d="M64 126c10 7 29 7 39 0m9-9c10 7 29 7 39 0" fill="none"/></g>
            {/* Quay Cranes */}
            <g fill="none" stroke="#c18c3e" strokeWidth="5" strokeLinejoin="round"><path d="m221 153 3-91 67-13 4 95m-56 10 3-77 67-13 4 85m-89-87 32 45 35-58m-49 28 30 42 37-55"/><path d="m330 175 3-89 67-13 4 95m-55 10 2-75 67-13 4 85m-89-89 32 45 35-58m-49 30 30 40 37-55"/></g>
            {/* Animated Crane Trolley + Hoist */}
            <g className="welcomeCraneCycle">
              <g className="welcomeHoist">
                <path d="m278 54 0 62m11-64 0 62" stroke="#536d76" strokeWidth="1.4"/>
                <path d="m265 115 35-7 16 6-35 7Z" fill="#4a9292"/>
                <path d="m265 115 16 6v13l-16-6Z" fill="#276c74"/>
                <path d="m281 121 35-7v13l-35 7Z" fill="#79ada5"/>
              </g>
            </g>
            {/* Animated Container Vessel */}
            <g className="welcomeArrivalShip">
              <path d="m94 227 216-43 91 28-39 34-181 39-59-24Z" fill="#102f46"/>
              <path d="m94 227 28 34 59 24 181-39 39-34-35 17-187 39-57-22Z" fill="#a56447"/>
              <path d="m102 226 209-39 76 25-205 43-58-19Z" fill="#9bb8bb"/>
              <g stroke="#597a86" strokeWidth=".8"><path d="m155 211 47-9 30 10-47 10Z" fill="#e4a45d"/><path d="m155 211 30 11v21l-30-10Z" fill="#aa7042"/><path d="m185 222 47-10v21l-47 10Z" fill="#d5904d"/><path d="m206 200 47-9 30 10-47 10Z" fill="#a0c5bf"/><path d="m206 200 30 11v21l-30-10Z" fill="#387b80"/><path d="m236 211 47-10v21l-47 10Z" fill="#5a9b96"/><path d="m256 190 44-8 30 10-44 9Z" fill="#c4cfd0"/><path d="m256 190 30 11v21l-30-10Z" fill="#6f8c99"/><path d="m286 201 44-9v21l-44 9Z" fill="#97afb6"/></g>
              <path d="m320 181 25-5 23 8-25 5Z" fill="#f7f7eb"/><path d="m320 181 23 8v30l-23-8Z" fill="#c9d7d5"/><path d="m343 189 25-5v30l-25 5Z" fill="#f4f6ec"/><path d="m324 190 15 5v7l-15-5Zm23 7 16-4v7l-16 4Z" fill="#244f65"/>
              <circle className="shipNavLight" cx="332" cy="177" r="2.6" fill="#10b981"/>
              <path className="shipWake" d="m114 274 56 22 164-35" fill="none" stroke="#9fd3dc" strokeWidth="1.8" strokeDasharray="8 6" opacity=".75"/>
            </g>
            {/* Live Telemetry Beacons */}
            <g className="telemetryNodes">
              <circle className="telemetryPulse" cx="131" cy="84" r="4" fill="#2699d6"/>
              <circle className="telemetryPulse delay1" cx="445" cy="96" r="4" fill="#10b981"/>
              <circle className="telemetryPulse delay2" cx="285" cy="52" r="4" fill="#f59e0b"/>
            </g>
          </svg><div className="splashVisualCaption"><span>{isAr?'المكان. الحركة. التطور.':'Place. Movement. Development.'}</span><small>{isAr?'محاكاة حية لميناء دمياط':'Live Damietta Port simulation'}</small></div>
        </div>
        <div className="splashInfoPane">
          <span className="splashWelcomeEyebrow">{isAr?'التوأم الرقمي ثلاثي الأبعاد':'3D DIGITAL TWIN'}</span><h1>{isAr?'الميناء أمامك. بكل تفاصيله.':'Your port. A clearer perspective.'}</h1>
          <p className="splashSub">{isAr?'استكشف ميناء دمياط، تنقّل بين مرافقه، وقارن بيانات 2016 و2026.':'Explore Damietta Port and compare the 2016 and2026 source snapshots.'}</p>
          <ul className="splashChecklist">
            {steps.map(s=>{
              const done=progress>=s.pct;
              return <li key={s.title} className={done?'done':''}>
                <span className="chkIcon">{done?'✓':'•'}</span>
                <span className="chkTitle">{s.title}</span>
                <b>{s.meta}</b>
              </li>;
            })}
          </ul>
          <div className="splashProgressWrap">
            <div className="splashProgressMeta">
              <span>{activeStage}</span>
              <b>{Math.round(progress)}%</b>
            </div>
            <div className="splashProgressTrack" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-label={isAr?'بدء مساحة العمل':'Workspace startup'}>
              <div className="splashProgressFill" style={{width:`${progress}%`}}/>
            </div>
          </div>
        </div>
      </div>
      <footer className="splashStats splashStats4">
        <div><b>{welcomeMetric('PortBoundary')}</b><span>{isAr?'مساحة الميناء · 2026':'Port area ·2026'}</span></div>
        <div><b>{welcomeMetric('Berths')}</b><span>{isAr?'أطوال الأرصفة · 2026':'Berth length ·2026'}</span></div>
        <div><b>{welcomeMetric('Warehouses')}</b><span>{isAr?'مساحة المخازن · 2026':'Warehouse footprint ·2026'}</span></div>
        <div><b>2016 → 2026</b><span>{isAr?'مقارنة اللقطتين':'Source snapshot comparison'}</span></div>
      </footer>
    </section>
  </main>;
}
function AppShell(){const{dir,t,locale}=useI18n();const[data,setData]=useState<PortData|null>(null);const[error,setError]=useState<string|null>(null);const[progress,setProgress]=useState(0);const[splashDone,setSplashDone]=useState(false);useEffect(()=>{const start=performance.now();const timer=window.setInterval(()=>{const elapsed=performance.now()-start;const pctVal=Math.min(100,(elapsed/SPLASH_DURATION_MS)*100);setProgress(pctVal);if(elapsed>=SPLASH_DURATION_MS){window.clearInterval(timer);setSplashDone(true)}},50);return()=>window.clearInterval(timer)},[]);useEffect(()=>{let alive=true;(async()=>{const urls=['/data/portData.json','./data/portData.json'];let last='';for(const url of urls){try{const res=await fetch(url,{cache:'no-store'});if(!res.ok)throw new Error(`${res.status} ${res.statusText}`);const json=await res.json() as PortData;if(alive){setData(json);setError(null)}return}catch(e){last=e instanceof Error?e.message:String(e)}}if(alive)setError(last)})();return()=>{alive=false}},[]);if(error)return <main className="loadingScreen damiettaSplash" dir={dir}><section className="splashCard"><h1>{t('loading.errorTitle')}</h1><p>{t('loading.errorBody',{error})}</p></section></main>;if(!data||!splashDone)return <LoadingSplash data={data} progress={data?progress:Math.min(progress,92)} locale={locale} dir={dir}/>;return <Dashboard portData={data}/>}
export default function App(){return <I18nProvider><AppShell/></I18nProvider>}




