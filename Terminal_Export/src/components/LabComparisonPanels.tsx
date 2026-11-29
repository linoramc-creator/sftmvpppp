import {useRef,useState,type ReactNode} from 'react';
import {Download} from 'lucide-react';
import AnalyticsPlot,{type AnalyticsPlotData} from './AnalyticsPlot';
import {analyticsSourceUrl} from '@/lib/analytics-api';
import {csvCell,downloadAnalyticsBlob,downloadAnalyticsPng,marketChartSvg} from '@/lib/analytics-export';
import {LAB_PANELS,LAB_REFERENCES,comparisonDate,type LabComparison,type LabCompany,type LabPanel,type LabSource} from '@/lib/lab-comparison-api';

const colors=['#91baf0','#89d1bd','#d3a984','#c2abdf','#e59ba6','#a9c887','#7cbccc','#d6c889'];
const amount=(value:number|null|undefined,unit='',digits=2)=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('es-ES',{maximumFractionDigits:digits})+unit:'—';
type Points={date:string;value:number|null}[];
type Track={id:string;label:string;points:Points};
const sourcesOf=(sources:(LabSource|null|undefined)[])=>[...new Map(sources.filter((source):source is LabSource=>!!source).map(source=>[source.label+' '+source.url,source])).values()];
function Sources({sources,mark=false}:{sources:LabSource[];mark?:boolean}){
 return <footer className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
  <div aria-label="Fuentes del gráfico" className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">{sources.map(item=>{
   const href=analyticsSourceUrl(item.url);
   return href?<a key={item.label+item.url} href={href} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-white hover:underline">{item.label}</a>:<span key={item.label+item.url}>{item.label}</span>;
  })}</div>
  {mark&&<span className="font-body text-sm font-bold text-white">MensorTerminal</span>}
 </footer>;
}
function Graph({title,kind,tracks,unit,sources,period,exportAllowed=false}:{title:string;kind:'line'|'bar';tracks:Track[];unit:string;sources:LabSource[];period:string;exportAllowed?:boolean}){
 const plot=useRef<HTMLDivElement>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const data=new Map<string,Record<string,number|null>>();
 const series=tracks.filter(track=>track.points.some(point=>point.value!==null)).map(track=>{
  const points=track.points.map(({date,value})=>{
   const values=data.get(date)??{};values[track.id]=value;data.set(date,values);
   return {date,value,currency:null,status:value===null?'missing' as const:'available' as const,sourceId:''};
  });
  return {id:track.id,symbol:track.label,label:track.label,unit,currency:null,points,status:'complete' as const,sourceIds:[],notes:[]};
 });
 if(!series.length)return null;
 const table=[...data].map(([date,values])=>({date,values}));
 if(kind==='line')table.sort((a,b)=>a.date.localeCompare(b.date));
 const result:AnalyticsPlotData={query:{metric:unit==='%'||unit==='pp'?'periodReturn':'price',frequency:'daily'},table,series};
 async function png(){
  setError('');setBusy(true);
  try{
   const svg=plot.current?.querySelector<SVGSVGElement>('svg.recharts-surface');
   if(!svg)throw new Error('Espera a que se dibuje el gráfico.');
   await downloadAnalyticsPng(marketChartSvg(svg,{title,period,series,sourceNames:sources.map(item=>item.label)},colors),title.replace(/\s+/g,'-').toLowerCase()+'.png');
  }catch(error){setError(error instanceof Error?error.message:'No se pudo descargar el gráfico.');}
  finally{setBusy(false);}
 }
 function csv(){
  const rows=[[kind==='bar'?'Activo':'Fecha',...series.map(item=>item.label+' ['+unit+']')],...table.map(row=>[row.date,...series.map(item=>row.values[item.id])])];
  downloadAnalyticsBlob(new Blob(['\uFEFF',rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),title.replace(/\s+/g,'-').toLowerCase()+'.csv');
 }
 return <figure aria-label={title} className="min-w-0 rounded-xl border border-white/[.08] bg-[#101216] p-3.5 sm:p-4">
  <div className="mb-2 flex flex-wrap items-start justify-between gap-2"><figcaption className="text-sm font-medium text-slate-100">{title}<span className="mt-0.5 block text-xs font-normal text-slate-400">{period}</span></figcaption>
   {exportAllowed&&<div className="flex gap-1 text-xs text-slate-300"><button type="button" onClick={()=>void png()} disabled={busy} className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1.5 hover:bg-white/10 disabled:opacity-40" aria-label={'Descargar PNG de '+title}><Download size={12}/>PNG</button><button type="button" onClick={csv} className="rounded-md border border-white/10 px-2 py-1.5 hover:bg-white/10" aria-label={'Descargar CSV de '+title}>CSV</button></div>}
  </div>
  <div ref={plot} className="min-w-0"><AnalyticsPlot result={result} chart={kind} colors={colors} height={kind==='line'?300:248}/></div>
  <Sources sources={sources} mark/>
  {error&&<p role="alert" className="mt-2 text-xs text-rose-200">{error}</p>}
 </figure>;
}
function Table({heads,rows,label}:{heads:string[];rows:{key:string;name:string;cells:ReactNode[]}[];label:string}){
 return <div className="overflow-x-auto rounded-xl border border-white/[.08]">
  <table className="w-full min-w-[620px] text-left text-sm tabular-nums"><caption className="sr-only">{label}</caption>
   <thead className="bg-white/[.035] text-xs text-slate-400"><tr>{heads.map(head=><th key={head} scope="col" className="px-3.5 py-3 font-medium">{head}</th>)}</tr></thead>
   <tbody className="divide-y divide-white/[.08]">{rows.map(row=><tr key={row.key} className="hover:bg-white/[.025]"><th scope="row" className="whitespace-nowrap px-3.5 py-3 font-medium text-slate-100">{row.name}</th>{row.cells.map((item,index)=><td key={index} className="px-3.5 py-3 text-slate-300">{item}</td>)}</tr>)}</tbody>
  </table>
 </div>;
}
function Detail({summary,children}:{summary:string;children:ReactNode}){
 return <details className="group"><summary className="w-fit cursor-pointer rounded-md py-1 text-xs text-slate-300 underline decoration-slate-600 underline-offset-4 hover:text-white focus-visible:ring-2 focus-visible:ring-blue-300">{summary}</summary><div className="mt-2">{children}</div></details>;
}
function group(companies:LabCompany[],id:string,label:string,value:(row:LabCompany)=>number|null|undefined):Track{
 return {id,label,points:companies.map(row=>({date:row.symbol,value:value(row)??null}))};
}
const note='text-xs leading-relaxed text-slate-400';
function Valuation({result}:{result:LabComparison}){
 const rows=result.companies;
 const published=group(rows,'published','PER publicado',row=>row.publishedPe?.multiple),verified=group(rows,'ntm','PER NTM verificado',row=>row.ntmPe?.multiple);
 const sources=sourcesOf(rows.flatMap(row=>[row.publishedPe?.source,row.ntmPe?.source]));
 const time=(value:LabCompany['publishedPe'])=>value?comparisonDate(value.date):'—';
 return <>
  <Graph title="Múltiplos de beneficios" kind="bar" unit="×" tracks={[published,verified]} sources={sources} period="Instantánea más reciente por activo"
   exportAllowed={sources.length>0&&sources.every(source=>source.exportAllowed===true)}/>
  <Table label="Valoración por activo" heads={['Activo','PER publicado','Fecha de referencia','PER NTM verificado','Cierre NTM']} rows={rows.map(row=>({key:row.symbol,name:row.symbol,cells:[amount(row.publishedPe?.multiple,'×'),time(row.publishedPe),amount(row.ntmPe?.multiple,'×'),time(row.ntmPe)]}))}/>
  <p className={note}>El PER publicado procede del dato de valoración del proveedor. Su horizonte puede variar. NTM identifica el BPA estimado de los próximos 12 meses con fecha verificada.</p>
 </>;
}
function Expectations({result}:{result:LabComparison}){
 const rows=result.companies,sources=sourcesOf(rows.map(row=>row.consensus?.source));
 return <>
  <Graph title="Crecimiento y revisiones de BPA" kind="bar" unit="%" period="Consenso del próximo ejercicio fiscal" sources={sources}
   tracks={[group(rows,'growth','Crecimiento estimado',row=>row.consensus?.growth),group(rows,'r30','Revisión a 30 días',row=>row.consensus?.revision30),group(rows,'r90','Revisión a 90 días',row=>row.consensus?.revision90)]}/>
  <Table label="Consenso de beneficios por activo" heads={['Activo','Cierre fiscal','BPA estimado','Crecimiento','Revisión 30 d','Revisión 90 d','Analistas']}
   rows={rows.map(({symbol,consensus:eps})=>({key:symbol,name:symbol,cells:[
    eps?<span className="whitespace-nowrap">{comparisonDate(eps.target)}<small className="mt-0.5 block text-[10px] text-slate-400">Consulta {comparisonDate(eps.readAt)}</small></span>:'—',
    <span className="whitespace-nowrap">{amount(eps?.eps,eps?.currency?' '+eps.currency:'')} {eps&&eps.low!==null&&eps.high!==null&&<small className="mt-0.5 block text-[10px] text-slate-400">{amount(eps.low)} – {amount(eps.high)}</small>}</span>,
    amount(eps?.growth,'%'),amount(eps?.revision30,'%'),amount(eps?.revision90,'%'),amount(eps?.analysts,'',0),
   ]}))}/>
  <p className={note}>Crecimiento frente al ejercicio fiscal anterior del mismo emisor. Cada revisión compara estimaciones del mismo cierre fiscal. Las fechas fiscales de distintas empresas pueden variar.</p>
  <Sources sources={sources}/>
 </>;
}
function Earnings({result}:{result:LabComparison}){
 const rows=result.companies,reference=LAB_REFERENCES[result.definition.reference],sources=sourcesOf(rows.flatMap(row=>row.earnings.flatMap(event=>[event.source,...(event.reactionSources??[])])));
 return <>
  <div className="grid min-w-0 gap-3 xl:grid-cols-2">
   <Graph title="Sorpresa de BPA" kind="bar" unit="%" sources={sources} period="Último resultado por activo"
    tracks={[group(rows,'surprise','BPA frente al consenso',row=>row.earnings[0]?.surprise)]}/>
   <Graph title="Reacción relativa a resultados" kind="bar" unit="pp" sources={sources} period={'Frente a '+reference}
    tracks={[group(rows,'r1','1 sesión',row=>row.earnings[0]?.reaction1),group(rows,'r5','5 sesiones',row=>row.earnings[0]?.reaction5)]}/>
  </div>
  <Table label="Último resultado de cada activo" heads={['Activo','Fecha','BPA real','BPA previsto','Sorpresa','1 sesión','5 sesiones']} rows={rows.map(row=>{
   const event=row.earnings[0],unit=event?.currency?' '+event.currency:'';
   return {key:row.symbol,name:row.symbol,cells:[
    event?<><span className="whitespace-nowrap">{comparisonDate(event.date)}</span><small className="mt-0.5 block text-[10px] text-slate-400">{event.dateKind==='fiscal'?'Cierre fiscal':event.session==='before'?'Antes de apertura':event.session==='after'?'Tras el cierre':'Fecha del anuncio'}</small></>:'—',
    amount(event?.actual,unit),amount(event?.estimate,unit),amount(event?.surprise,'%'),amount(event?.reaction1,' pp'),amount(event?.reaction5,' pp'),
   ]};
  })}/>
  {rows.some(row=>row.earnings.length>1)&&<Detail summary="Ver resultados anteriores"><Table label="Histórico de resultados y reacciones" heads={['Activo','Fecha','BPA real','BPA previsto','Sorpresa','1 sesión','5 sesiones']} rows={rows.flatMap(row=>row.earnings.slice(1).map(event=>({key:row.symbol+event.date+(event.period??''),name:row.symbol,cells:[comparisonDate(event.date)+(event.dateKind==='fiscal'?' · fiscal':''),amount(event.actual,event.currency?' '+event.currency:''),amount(event.estimate),amount(event.surprise,'%'),amount(event.reaction1,' pp'),amount(event.reaction5,' pp')]})))}/></Detail>}
  <p className={note}>La reacción mide la diferencia entre las rentabilidades del activo y de {reference}. Requiere verificar el anuncio, su sesión y los cierres de ambos activos en la misma moneda.</p>
  <Sources sources={sources}/>
 </>;
}
function Risk({result}:{result:LabComparison}){
 const rows=result.companies,sources=sourcesOf(rows.map(row=>row.risk?.source));
 return <>
  <Graph title="Volatilidad realizada" kind="line" unit="%" sources={sources} period="Anualizada · ventana móvil de 20 sesiones"
   tracks={rows.flatMap(row=>row.risk?[{id:row.symbol,label:row.symbol,points:row.risk.points}]:[])}
   exportAllowed={sources.length>0&&sources.every(source=>source.exportAllowed===true)}/>
  <Detail summary="Ver fechas y observaciones"><Table label="Cobertura de volatilidad" heads={['Activo','Último valor','Inicio','Último cierre','Observaciones']} rows={rows.map(({symbol,risk})=>({key:symbol,name:symbol,cells:[amount(risk?.points.filter(point=>point.value!==null).at(-1)?.value,'%'),risk?comparisonDate(risk.from):'—',risk?comparisonDate(risk.through):'—',risk?.observations??'—']}))}/></Detail>
 </>;
}
function History({result}:{result:LabComparison}){
 const histories=result.companies.filter(row=>row.history?.points.length);
 const sources=sourcesOf(histories.map(row=>row.history?.source));
 return <>
  <Graph title="Evolución del PER NTM" kind="line" unit="×" period="Precio de cierre y consenso disponibles en cada sesión" sources={sources}
   tracks={histories.map(row=>({id:row.symbol,label:row.symbol,points:row.history!.points.map(point=>({date:point.date,value:point.multiple}))}))}
   exportAllowed={histories.length>0&&histories.every(row=>row.history!.exportAllowed)}/>
  <Table label="Cambios del PER NTM" heads={['Activo','Muestra · desde / hasta','Cierre final','BPA NTM final','Aporte del precio','Aporte del consenso','Cambio del PER']}
   rows={histories.map(row=>{
    const history=row.history!,last=history.points.at(-1)!,drivers=history.drivers;
    return {key:row.symbol,name:row.symbol,cells:[
     <span className="whitespace-nowrap">{comparisonDate(history.points[0].date)} – {comparisonDate(last.date)}<small className="block text-[10px] text-slate-400">{history.points.length} sesiones con dato</small></span>,
     amount(last.close,' '+last.currency),<>{amount(last.eps,' '+last.currency)}<small className="block text-[10px] text-slate-400">Disponible {comparisonDate(last.availableAt,true)}</small></>,
     amount(drivers?.price,' pp'),amount(drivers?.eps,' pp'),amount(drivers?.multiple,' pp'),
    ]};
   })}/>
  <p className={note}>En puntos logarítmicos, el cambio del múltiplo es el cambio del precio menos el cambio del BPA NTM. El aporte del consenso ya incorpora el signo negativo. La muestra empieza en la primera observación verificada.</p>
 </>;
}
const panels={valuation:Valuation,expectations:Expectations,earnings:Earnings,risk:Risk,history:History};
const explanations:Record<LabPanel,string>={
 valuation:'No hay múltiplos publicados compatibles para estos activos.',
 expectations:'No hay estimaciones del próximo ejercicio con un periodo fiscal verificable.',
 earnings:'No hay ganancias por acción publicadas dentro del periodo.',
 risk:'La serie disponible no alcanza para calcular una ventana de 20 sesiones.',
 history:'El histórico requiere cierres y estimaciones NTM fechadas con permiso de uso.',
};
export default function LabComparisonPanels({result}:{result:LabComparison}){
 return <div className="grid min-w-0 gap-4">{result.definition.panels.map(panel=>{
  const Component=panels[panel],coverage=result.coverage[panel];
  return <section key={panel} aria-label={LAB_PANELS[panel]} className="min-w-0 space-y-3 rounded-2xl border border-white/10 bg-[#0b0d10] p-4 sm:p-5">
   <h3 className="text-lg font-semibold tracking-tight text-white">{LAB_PANELS[panel]}</h3>
   {coverage&&coverage.status!=='unavailable'?<Component result={result}/>:<p className={'py-2 '+note}>{explanations[panel]}</p>}
  </section>;
 })}</div>;
}
