import {useEffect,useId,useMemo,useState} from 'react';
import {ChevronDown,RefreshCw,Search,ArrowUpRight,Expand} from 'lucide-react';
import {authenticatedFetch} from '@/lib/beta-api';
import {useProfile} from './AuthGate';
import {usePanelActive} from './KeepPanel';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogTrigger} from './ui/dialog';
import type {StockResearchRadar as RadarData} from '../../../supabase/functions/analyze-ticker/stock-research-radar';
import type {ResearchMetric} from '../../../supabase/functions/analyze-ticker/research-types';

const TTL=15*60000,MAX_WAIT=90000;
type Stored={at:number;data:RadarData};
type Flight={promise:Promise<RadarData>;controller:AbortController;users:number;release:ReturnType<typeof setTimeout>|null};
const cache=new Map<string,Stored>(),flights=new Map<string,Flight>();
const refreshing=(data:RadarData)=>Boolean((data as RadarData&{refreshing?:boolean}).refreshing);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const validDate=(v:unknown):v is string=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
const texts=(v:unknown,max=12):v is string[]=>Array.isArray(v)&&v.length<=max&&v.every(t=>typeof t==='string'&&t.length<=1500);
function validRadar(value:unknown):value is RadarData{
 if(!object(value)||!validDate(value.asOf)||value.horizonMonths!==6||!['ready','partial','unavailable'].includes(String(value.status))||!object(value.universe)||typeof value.universe.label!=='string'||typeof value.universe.coverage!=='string'||!Number.isInteger(value.universe.size)||Number(value.universe.size)<0||!Number.isInteger(value.universe.screened)||Number(value.universe.screened)<0||!object(value.methodology)||typeof value.methodology.selection!=='string'||!texts(value.methodology.criteria)||!texts(value.coverageNotes)||!Array.isArray(value.candidates)||value.candidates.length>20)return false;
 const seen=new Set<string>();return value.candidates.every(candidate=>{
  if(!object(candidate)||typeof candidate.symbol!=='string'||!/^\^?[A-Z0-9][A-Z0-9.^=-]{0,29}$/.test(candidate.symbol)||seen.has(candidate.symbol)||typeof candidate.name!=='string'||candidate.name.length>300||typeof candidate.sector!=='string'||candidate.sector.length>150||!validDate(candidate.asOf)||typeof candidate.category!=='string'||candidate.category.length>100||!Number.isInteger(candidate.evidenceCount)||Number(candidate.evidenceCount)<0||!texts(candidate.reasons)||!texts(candidate.risks)||!texts(candidate.watchpoints)||!Array.isArray(candidate.metrics)||candidate.metrics.length>40)return false;
  seen.add(candidate.symbol);return candidate.metrics.every(m=>object(m)&&typeof m.id==='string'&&typeof m.label==='string'&&typeof m.unit==='string'&&(m.value===null||finite(m.value))&&(m.currency===null||typeof m.currency==='string')&&(m.period===null||typeof m.period==='string')&&(m.date===null||validDate(m.date)));
 });
}
function pause(ms:number,signal:AbortSignal){return new Promise<void>((resolve,reject)=>{if(signal.aborted){reject(signal.reason);return;}const done=()=>{signal.removeEventListener('abort',abort);resolve();},timer=setTimeout(done,ms),abort=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(signal.reason);};signal.addEventListener('abort',abort,{once:true});});}
async function fetchRadar(signal:AbortSignal):Promise<RadarData>{
 const deadline=Date.now()+MAX_WAIT;
 while(Date.now()<deadline){
  const response=await authenticatedFetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/analyze-ticker`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({panel:'stockResearchRadar',subject:''}),signal:AbortSignal.any([signal,AbortSignal.timeout(Math.max(1,Math.min(45000,deadline-Date.now())))])});
  if(!response.ok)throw Error('No se ha podido actualizar el radar.');const result:unknown=await response.json();
  if(response.status===202){if(!object(result)||result.status!=='building')throw Error('Selección no disponible.');const delay=Math.min(20000,Math.max(4000,finite(result.retryAfterSeconds)?result.retryAfterSeconds*1000:8000));if(Date.now()+delay>=deadline)break;await pause(delay,signal);continue;}
  if(!validRadar(result))throw Error('Datos de selección no válidos.');return result;
 }
 throw Error('La selección está tardando más de lo habitual.');
}
function subscribe(owner:string):{promise:Promise<RadarData>;release:()=>void}{
 let pending=flights.get(owner);
 if(!pending){const controller=new AbortController();const flight:Flight={controller,users:0,release:null,promise:Promise.resolve(null as unknown as RadarData)};flight.promise=fetchRadar(controller.signal).then(data=>{if(!controller.signal.aborted){cache.delete(owner);cache.set(owner,{at:Date.now(),data});while(cache.size>12)cache.delete(cache.keys().next().value!);}return data;}).finally(()=>{if(flights.get(owner)===flight)flights.delete(owner);});flights.set(owner,flight);pending=flight;}
 if(pending.release!==null){clearTimeout(pending.release);pending.release=null;}pending.users++;const flight=pending;let released=false;
 return {promise:flight.promise,release:()=>{if(released)return;released=true;flight.users--;if(flight.users===0)flight.release=setTimeout(()=>{flight.release=null;if(flight.users===0&&flights.get(owner)===flight){flights.delete(owner);flight.controller.abort();}},0);}};
}
const date=(value:string|null|undefined,long=false)=>validDate(value)?new Date(value).toLocaleDateString('es-ES',{day:'numeric',month:'short',year:long?'numeric':'2-digit',timeZone:'UTC'}):'Fecha no disponible';
const number=(value:number,compact=false)=>new Intl.NumberFormat('es-ES',{notation:compact?'compact':'standard',maximumFractionDigits:2}).format(value);
function metricValue(metric:ResearchMetric){if(!finite(metric.value))return '—';const unit=metric.unit==='percent'?'%':metric.unit==='pp'?' pp':metric.unit==='multiple'&&!/correlation|(?:^|:)beta(?:$|:)/i.test(metric.id)?'×':metric.unit==='millions'?' M':'';return `${number(metric.value,metric.unit==='currency'&&Math.abs(metric.value)>=1000000)}${unit}${metric.currency?' '+metric.currency:''}`;}
function period(metric:ResearchMetric){const p=metric.period;if(p==='TTM')return 'TTM';if(p==='latest-quarter')return 'Últ. trimestre';if(p==='record')return 'Registro';if(p==='fund')return 'Fondo';if(p==='consenso')return 'Consenso';return p&&/^\d{4}-\d{2}-\d{2}$/.test(p)?'Período '+date(p):p??'';}
const sectorLabel=(sector:string)=>({'Technology':'Tecnología','Healthcare':'Salud','Financial Services':'Servicios financieros','Financials':'Finanzas','Consumer Cyclical':'Consumo cíclico','Consumer Defensive':'Consumo defensivo','Consumer Discretionary':'Consumo discrecional','Consumer Staples':'Consumo básico','Communication Services':'Comunicaciones','Industrials':'Industria','Energy':'Energía','Basic Materials':'Materiales','Materials':'Materiales','Real Estate':'Inmobiliario','Utilities':'Servicios públicos'}[sector]??sector);
const searchKey=(value:string)=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('es');


type Candidate=RadarData['candidates'][number];
const metricOf=(candidate:Candidate,key:string)=>candidate.metrics.find(item=>item.id.endsWith(':radar:'+key));
const rankingOptions={score:'Puntuación',sector:'Fortaleza sectorial 3M',revision:'Revisión de BPA',cash:'Caja libre / cap.',liquidity:'Liquidez negociada',risk:'Menor volatilidad'} as const;
type SortKey=keyof typeof rankingOptions;
const sortingMetrics={sector:'relative3m',revision:'epsRevision30',cash:'fcfYield',liquidity:'dailyCash20',risk:'volatility63'};
function rankValue(candidate:Candidate,sort:SortKey){
 return sort==='score'?candidate.score?.value??null:metricOf(candidate,sortingMetrics[sort])?.value??null;
}
function ordered(a:Candidate,b:Candidate,sort:SortKey){
 const first=rankValue(a,sort),second=rankValue(b,sort);
 if(!finite(first))return finite(second)?1:0;
 if(!finite(second))return -1;
 return sort==='risk'?first-second:second-first;
}
function ScoreDetails({score}:{score:NonNullable<Candidate['score']>}){
 return <dl className="grid grid-cols-3 gap-2 border-b border-border/70 pb-3" aria-label="Componentes de la puntuación">
  {([['Calidad',score.quality],['Fortaleza',score.strength],['Estabilidad',score.risk]] as const).map(([label,value])=><div key={label}><dt className="text-[9px] text-slate-400">{label}</dt><dd className="mt-1 text-xs font-medium tabular-nums text-slate-100">{finite(value)?value+' / 100':'—'}</dd></div>)}
 </dl>;
}
const tableColumns=[['relative3m','Sector · 3M'],['market3m','SPY · 3M'],['epsRevision30','BPA · 30d'],['fcfYield','Caja libre / cap.'],['volatility63','Vol. · 63s'],['drawdown63','Caída · 63s'],['dailyCash20','Efectivo/día']] as const;
function RadarExplorer({data,open,onOpen,onSelect}:{data:RadarData;open:boolean;onOpen:(value:boolean)=>void;onSelect:(symbol:string)=>void}){
 const [sort,setSort]=useState<SortKey>('score'),[sector,setSector]=useState('');
 const sectors=[...new Set(data.candidates.map(candidate=>candidate.sector))].sort((a,b)=>sectorLabel(a).localeCompare(sectorLabel(b),'es'));
 const rows=data.candidates.filter(candidate=>!sector||candidate.sector===sector).sort((a,b)=>ordered(a,b,sort));
 return <Dialog open={open} onOpenChange={onOpen}>
  <DialogTrigger asChild><button type="button" className="mt-4 inline-flex w-full items-center justify-between gap-2 rounded-md border border-slate-700/60 px-3 py-2.5 text-left text-[11px] font-medium text-slate-200 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60">Explorar radar <Expand size={12} aria-hidden="true"/></button></DialogTrigger>
  <DialogContent className="max-h-[88dvh] w-[calc(100%-2rem)] max-w-[1120px] overflow-auto border-slate-700/70 bg-[#0b0e13] p-4 font-body text-slate-200 sm:p-6">
   <DialogHeader className="pr-6"><DialogTitle>Radar de acciones</DialogTitle><DialogDescription className="text-xs text-slate-400">{data.universe.screened} empresas revisadas · Corte del {date(data.asOf,true)} · Horizonte de 6 meses</DialogDescription></DialogHeader>
   <div className="grid gap-3 sm:grid-cols-[minmax(0,215px)_minmax(0,215px)]">
    <label className="grid gap-1.5 text-[10px] text-slate-400">Sector<select value={sector} onChange={event=>setSector(event.target.value)} className="rounded-md border border-slate-700 bg-[#111722] px-3 py-2 text-xs text-slate-200"><option value="">Todos los sectores</option>{sectors.map(value=><option key={value} value={value}>{sectorLabel(value)}</option>)}</select></label>
    <label className="grid gap-1.5 text-[10px] text-slate-400">Ordenar por<select value={sort} onChange={event=>setSort(event.target.value as SortKey)} className="rounded-md border border-slate-700 bg-[#111722] px-3 py-2 text-xs text-slate-200">{Object.entries(rankingOptions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   </div>
   <div className="overflow-x-auto rounded-lg border border-slate-800">
    <table className="w-full min-w-[890px] text-right text-[11px] tabular-nums"><caption className="sr-only">Clasificación de acciones y métricas</caption>
     <thead className="bg-slate-800/25 text-slate-400"><tr><th className="p-3 text-left font-medium" scope="col">Activo</th><th className="p-3 font-medium" scope="col">Puntos / 100</th>{tableColumns.map(([key,label])=><th key={key} scope="col" className="p-3 font-medium">{label}</th>)}</tr></thead>
     <tbody>{rows.map(candidate=><tr key={candidate.symbol} className="border-t border-slate-800/80">
      <th scope="row" className="p-3 text-left"><button type="button" onClick={()=>{onOpen(false);onSelect(candidate.symbol);}} className="group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60"><span className="font-mono text-slate-100 group-hover:text-blue-300">{candidate.symbol}</span><span className="ml-2 font-normal text-slate-400">{sectorLabel(candidate.sector)}</span></button></th>
      <td className="p-3 font-semibold text-slate-100">{candidate.score?.value??'—'}</td>
      {tableColumns.map(([key])=>{const metric=metricOf(candidate,key);return <td key={key} className="whitespace-nowrap p-3 text-slate-300" title={metric?[metric.label,period(metric),metric.date?'Dato al '+date(metric.date,true):''].filter(Boolean).join(' · '):'Sin dato verificable'}>{metric?metricValue(metric):'—'}</td>;})}
     </tr>)}</tbody>
    </table>
   </div>
   <p className="text-[10px] text-slate-500">— indica cobertura insuficiente. Las diferencias relativas se miden en puntos porcentuales.</p>
  </DialogContent>
 </Dialog>;
}

type CardProps={data:RadarData|null;busy?:boolean;error?:boolean;onReload:()=>void;onSelect:(symbol:string)=>void};
export function StockResearchRadarCard({data,busy=false,error=false,onReload,onSelect}:CardProps){
 const id=useId(),[query,setQuery]=useState(''),[sector,setSector]=useState(''),[category,setCategory]=useState(''),[board,setBoard]=useState(false);
 const sectors=useMemo(()=>[...new Set(data?.candidates.map(c=>c.sector).filter(Boolean)??[])].sort((a,b)=>sectorLabel(a).localeCompare(sectorLabel(b),'es')),[data]);
 const categories=useMemo(()=>[...new Set(data?.candidates.map(c=>c.category).filter(Boolean)??[])],[data]);
 const candidates=useMemo(()=>{const terms=searchKey(query).trim().split(/\s+/).filter(Boolean);return (data?.candidates??[]).filter(c=>(!sector||c.sector===sector)&&(!category||c.category===category)&&terms.every(term=>searchKey(c.symbol+' '+c.name).includes(term)));},[data,query,sector,category]);
 const filtered=Boolean(query.trim()||sector||category),visible=candidates.slice(0,6);
 const field='w-full min-w-0 rounded-md border border-border bg-background px-2.5 py-2 text-[10px] text-slate-300 outline-none transition-colors focus-visible:border-blue-400/50 focus-visible:ring-1 focus-visible:ring-blue-400/40';
 return <section aria-labelledby={`${id}-heading`} aria-busy={busy} className="min-w-0 border border-border bg-card p-4 font-body">
  <header className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 id={`${id}-heading`} className="text-xs font-semibold tracking-wider text-section-heading">RADAR DE ACCIONES</h3><span className="rounded border border-blue-400/20 bg-blue-400/5 px-1.5 py-0.5 text-[9px] font-medium text-blue-300">6 meses</span></div>{data&&<p className="mt-2 text-[10px] text-slate-500">Corte · {date(data.asOf,true)}{data.stale&&<span className="ml-2 text-amber-200/75">Corte anterior</span>}{refreshing(data)&&<span className="ml-2 text-blue-300/70">Actualizando</span>}</p>}</div><button type="button" onClick={onReload} disabled={busy} aria-label="Actualizar radar de acciones" className="rounded-md border border-border p-1.5 text-slate-400 transition-colors hover:bg-blue-400/5 hover:text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60 disabled:opacity-40"><RefreshCw size={12} className={busy?'motion-safe:animate-spin':''}/></button></header>
  {!data&&busy?<div role="status" aria-label="Preparando selección de acciones" className="mt-5 space-y-4"><p className="text-[11px] text-slate-500">Preparando selección…</p>{[0,1,2].map(i=><div key={i} className="border-b border-border/60 pb-4"><div className="h-3 w-28 rounded bg-slate-800/60 motion-safe:animate-pulse"/><div className="mt-3 grid grid-cols-3 gap-3">{[0,1,2].map(j=><div key={j} className="h-8 rounded bg-slate-800/35 motion-safe:animate-pulse"/>)}</div></div>)}</div>:!data?<div role="status" className="mt-4 text-[11px] leading-relaxed text-slate-400">{error?'No se ha podido cargar la selección.':'La selección estará disponible cuando termine la carga del mercado.'}{error&&<button type="button" onClick={onReload} className="ml-2 text-blue-300 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60">Reintentar</button>}</div>:<>
   {data.candidates.length>0&&<div className="mt-4 space-y-2"><label htmlFor={`${id}-query`} className="relative block"><Search size={11} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 text-slate-500"/><span className="sr-only">Buscar ticker o empresa en los candidatos</span><input id={`${id}-query`} type="search" value={query} maxLength={100} onChange={event=>setQuery(event.target.value)} placeholder="Ticker o empresa" className={`${field} pl-7`}/></label><div className="grid grid-cols-2 gap-2"><label htmlFor={`${id}-sector`} className="min-w-0"><span className="sr-only">Filtrar candidatos por sector</span><select id={`${id}-sector`} value={sector} onChange={event=>setSector(event.target.value)} className={field}><option value="">Todos los sectores</option>{sectors.map(value=><option key={value} value={value}>{sectorLabel(value)}</option>)}</select></label><label htmlFor={`${id}-criterion`} className="min-w-0"><span className="sr-only">Filtrar candidatos por criterio</span><select id={`${id}-criterion`} value={category} onChange={event=>setCategory(event.target.value)} className={field}><option value="">Todos los criterios</option>{categories.map(value=><option key={value} value={value}>{value}</option>)}</select></label></div></div>}
   {error&&<p role="status" className="mt-3 text-[10px] leading-relaxed text-slate-500">No se ha podido actualizar. Se conserva el último corte disponible.</p>}
   {data.candidates.length>0&&<RadarExplorer data={data} open={board} onOpen={setBoard} onSelect={onSelect}/>}
   <div className="mt-4 divide-y divide-border/70">{visible.map(candidate=><article key={candidate.symbol} className="py-4 first:pt-0 last:pb-0"><button type="button" onClick={()=>onSelect(candidate.symbol)} aria-label={`Abrir ficha de ${candidate.symbol} · ${candidate.name}`} className="group flex w-full items-start justify-between gap-2 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60"><div className="min-w-0"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-mono text-xs font-semibold text-slate-100 group-hover:text-blue-300">{candidate.symbol}</span><span className="min-w-0 truncate text-[10px] text-slate-400" title={candidate.name}>{candidate.name}</span></div><p className="mt-1 text-[9px] text-slate-500">{sectorLabel(candidate.sector)||'Sector no informado'}</p></div><ArrowUpRight size={12} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-600 group-hover:text-blue-300"/></button><p className="mt-2 text-[9px] font-medium text-blue-300/85">{candidate.category}{finite(candidate.score?.value)&&<span className="ml-2 rounded border border-slate-700/70 px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-slate-300" title="Puntuación de calidad, fortaleza y estabilidad">{candidate.score?.value} / 100</span>}</p><dl className="mt-3 grid grid-cols-3 gap-2">{candidate.metrics.filter(m=>finite(m.value)).slice(0,3).map(m=><div key={m.id} className="min-w-0" title={`${m.label}: ${metricValue(m)}${period(m)?' · '+period(m):''}${m.date?' · Dato al '+date(m.date,true):''}`}><dt className="truncate text-[9px] leading-4 text-slate-500">{m.label.replace(/\s*·\s*[A-Z0-9.^=-]+$/,'')}</dt><dd className="mt-0.5 break-words text-[11px] font-medium tabular-nums leading-4 text-slate-100">{metricValue(m)}</dd><dd className="mt-0.5 text-[8px] leading-3 text-slate-600">{[period(m),m.date?date(m.date):''].filter(Boolean).join(' · ')}</dd></div>)}</dl>
    {(candidate.reasons.length>0||candidate.risks.length>0||candidate.watchpoints.length>0||candidate.metrics.filter(m=>finite(m.value)).length>3)&&<details className="group mt-3 rounded-md border border-border/70"><summary aria-label={`Tesis y riesgos de ${candidate.symbol}`} className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md px-2.5 py-2 text-[10px] text-slate-400 outline-none transition-colors hover:bg-blue-400/5 hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-blue-400/60 [&::-webkit-details-marker]:hidden">Tesis y riesgos<ChevronDown size={11} aria-hidden="true" className="transition-transform group-open:rotate-180"/></summary><div className="space-y-3 border-t border-border/60 px-2.5 py-3">{candidate.score&&<ScoreDetails score={candidate.score}/>}{([{title:'Puntos a favor',items:candidate.reasons},{title:'Riesgos',items:candidate.risks},{title:'A vigilar',items:candidate.watchpoints}] as const).filter(group=>group.items.length).map(group=><div key={group.title}><h4 className="text-[10px] font-medium text-slate-200">{group.title}</h4><ul className="mt-1.5 space-y-1.5 text-[10px] leading-relaxed text-slate-400">{group.items.slice(0,3).map((point,i)=><li key={i} className="flex gap-1.5"><span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-blue-400/50"/><span>{point}</span></li>)}</ul></div>)}{candidate.metrics.filter(m=>finite(m.value)).length>3&&<div><h4 className="text-[10px] font-medium text-slate-200">Métricas complementarias</h4><dl aria-label={`Métricas complementarias de ${candidate.symbol}`} className="mt-2 divide-y divide-border/60">{candidate.metrics.filter(m=>finite(m.value)).slice(3).map(metric=><div key={metric.id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0"><dt className="min-w-0 text-[10px] leading-relaxed text-slate-400">{metric.label}<span className="mt-0.5 block text-[9px] leading-relaxed text-slate-600">{[period(metric),metric.date?'Dato al '+date(metric.date,true):''].filter(Boolean).join(' · ')}</span></dt><dd className="shrink-0 text-right text-[11px] font-medium tabular-nums leading-relaxed text-slate-200">{metricValue(metric)}</dd></div>)}</dl></div>}<p className="border-t border-border/60 pt-2 text-[9px] text-slate-500">Datos del candidato · {date(candidate.asOf,true)}</p></div></details>}
   </article>)}</div>
   {!visible.length&&<p role="status" className="py-5 text-[11px] leading-relaxed text-slate-400">{filtered?'No hay candidatos que coincidan con estos filtros.':'No hay candidatos con datos suficientes en este corte.'}{filtered&&<button type="button" onClick={()=>{setQuery('');setSector('');setCategory('');}} className="mt-2 block text-blue-300 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60">Quitar filtros</button>}</p>}
   <footer className="mt-4 border-t border-border/70 pt-3 text-[9px] leading-relaxed text-slate-500"><p>{data.universe.label} · {data.universe.screened} analizadas{data.universe.size>data.universe.screened?` de ${data.universe.size}`:''}</p>{data.universe.coverage&&<p className="mt-1.5">{data.universe.coverage}</p>}{candidates.length>6&&<p className="mt-1.5">{visible.length} de {candidates.length} candidatos. Abre el radar para ver la clasificación completa.</p>}{data.status==='partial'&&<span className="mt-1.5 inline-block text-slate-400">Cobertura parcial</span>}{(data.methodology.selection||data.methodology.criteria.length>0)&&<details className="mt-2"><summary className="cursor-pointer text-slate-400 outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60">Criterios de selección</summary>{data.methodology.selection&&<p className="mt-1.5">{data.methodology.selection}</p>}<ul className="mt-1.5 space-y-1.5">{data.methodology.criteria.map((criterion,i)=><li key={i} className="flex gap-1.5"><span aria-hidden="true" className="mt-1 h-1 w-1 shrink-0 rounded-full bg-blue-400/40"/><span>{criterion}</span></li>)}</ul></details>}{data.coverageNotes.length>0&&<details className="mt-2"><summary className="cursor-pointer text-slate-400 outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60">Alcance del corte</summary><ul className="mt-1.5 space-y-1">{data.coverageNotes.slice(0,3).map((note,i)=><li key={i}>{note}</li>)}</ul></details>}</footer>
  </>}
 </section>;
}

export default function StockResearchRadar({onSelect,enabled=true}:{onSelect:(symbol:string)=>void;enabled?:boolean}){
 const account=useProfile()?.id??'',active=usePanelActive(),[revision,setRevision]=useState(0),[state,setState]=useState<{owner:string;data:RadarData|null;busy:boolean;error:boolean}>({owner:account,data:cache.get(account)?.data??null,busy:false,error:false});
 useEffect(()=>{
  if(!account||!active||!enabled)return;let live=true,refreshPolls=0;let release:(()=>void)|null=null,refreshTimer:ReturnType<typeof setTimeout>|null=null;
  const follow=(data:RadarData)=>{if(!live||!refreshing(data)||refreshTimer!==null||refreshPolls>=10)return;refreshPolls++;refreshTimer=setTimeout(()=>{refreshTimer=null;load();},8000);};
  const load=()=>{
   if(release||document.visibilityState==='hidden')return;
   const stored=cache.get(account);if(stored&&Date.now()-stored.at<(refreshing(stored.data)?7500:TTL)){setState({owner:account,data:stored.data,busy:false,error:false});follow(stored.data);return;}
   setState(previous=>({owner:account,data:previous.owner===account?previous.data:stored?.data??null,busy:true,error:false}));const request=subscribe(account);release=request.release;
   void request.promise.then(data=>{if(live){setState({owner:account,data,busy:false,error:false});follow(data);}}).catch(()=>{if(live)setState(previous=>({owner:account,data:previous.owner===account?previous.data:null,busy:false,error:true}));}).finally(()=>{request.release();if(release===request.release)release=null;});
  };load();const timer=window.setInterval(load,TTL),visible=()=>{if(document.visibilityState==='visible')load();};document.addEventListener('visibilitychange',visible);
  return()=>{live=false;release?.();if(refreshTimer!==null)clearTimeout(refreshTimer);window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[account,active,enabled,revision]);
 const own=state.owner===account?state:null;
 return <StockResearchRadarCard key={account} data={own?.data??null} busy={own?.busy??false} error={own?.error??false} onReload={()=>{cache.delete(account);setRevision(n=>n+1);}} onSelect={onSelect}/>;
}
