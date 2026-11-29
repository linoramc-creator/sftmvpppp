import LabComparisonWorkspace,{type ComparisonSelection} from './LabComparisonWorkspace';
import type {LabComparisonDefinition} from '@/lib/lab-comparison-api';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowUpRight,BarChart3,BookOpen,Columns3,LayoutGrid,Loader2,RefreshCw,Trash2} from 'lucide-react';
import AnalyticsWorkspace,{AnalyticsResultView} from './AnalyticsWorkspace';
import KeepPanel,{usePanelActive} from './KeepPanel';
import type {AnalyticsInitialRequest,AnalyticsQuery} from '@/lib/analytics-api';
import {analyticsDefinition,downloadAnalyticsBlob} from '@/lib/analytics-export';
import {labDelete,labList,labOpen,labRefresh,labRequestIdentity,type LabProject,type LabProjectSummary,type LabStudyResult} from '@/lib/mensorlab-api';

const button='inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700/65 px-3 py-2 text-xs text-slate-300 transition-colors hover:border-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-200/50 disabled:cursor-not-allowed disabled:opacity-35';
const field='block w-full min-w-0 rounded-lg border border-slate-700/60 bg-[#090b0e] px-3 py-2.5 text-xs text-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-blue-200/50 disabled:opacity-40';
const number=(value:number|null|undefined,digits=2)=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('es-ES',{maximumFractionDigits:digits}):'N/D';
const percent=(value:number|null|undefined)=>typeof value==='number'&&Number.isFinite(value)?number(value)+'%':'N/D';
const date=(value:string)=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('es-ES',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):value;
const message=(cause:unknown)=>cause instanceof Error?cause.message:'No se ha podido completar la operación.';
function Box({children,className=''}:{children:ReactNode;className?:string}){return <section className={'min-w-0 rounded-xl border border-slate-800 bg-[#0d0f12] p-4 sm:p-5 '+className}>{children}</section>;}
function Label({title,children}:{title:string;children:ReactNode}){return <label className="block space-y-2 text-[10px] text-slate-500">{title}{children}</label>;}

function Metrics({result}:{result:LabStudyResult}){
 const [metric,setMetric]=useState<'overview'|'correlation'>('overview');
 return <Box><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-medium text-white">Riesgo y relaciones</h3><p className="mt-2 text-[10px] leading-relaxed text-slate-500">Muestra común · {result.sample.observations} cierres · {result.sample.returns} retornos · {result.sample.from??'N/D'} — {result.sample.to??'N/D'}</p></div><div className="flex gap-2"><button className={button} aria-pressed={metric==='overview'} onClick={()=>setMetric('overview')}>Métricas</button><button className={button} aria-pressed={metric==='correlation'} onClick={()=>setMetric('correlation')}>Correlaciones</button></div></div>{metric==='overview'?<div className="overflow-x-auto"><table className="w-full min-w-[690px] text-right text-[11px]"><caption className="sr-only">Métricas calculadas de los activos</caption><thead><tr className="border-b border-slate-800 text-[10px] font-normal text-slate-500">{['Activo','Variación de precio','Vol. anualizada','Drawdown máximo','Beta','Correlación','Fortaleza relativa'].map((title,index)=><th key={title} scope="col" className={'px-2 py-3 font-normal '+(!index?'text-left':'')}>{title}</th>)}</tr></thead><tbody>{result.metrics.map(item=><tr key={item.symbol} className="border-b border-slate-800/60"><th scope="row" className="px-2 py-4 text-left font-medium text-slate-200">{item.symbol}<span className="mt-1 block font-normal text-[9px] text-slate-600">{item.returns} retornos</span></th><td className="px-2 py-4">{percent(item.priceChange)}</td><td className="px-2 py-4">{percent(item.volatility)}</td><td className="px-2 py-4">{percent(item.drawdown)}</td><td className="px-2 py-4">{number(item.beta)}</td><td className="px-2 py-4">{number(item.correlation)}</td><td className="px-2 py-4">{percent(item.relativeStrength)}</td></tr>)}</tbody></table></div>:<div className="overflow-x-auto"><table className="w-full text-center text-[11px]"><caption className="mb-3 text-left text-[10px] text-slate-500">Correlación de retornos coincidentes · {result.correlations.observations} observaciones</caption><thead><tr><th scope="col" className="p-3 text-left font-normal text-slate-500">Activo</th>{result.correlations.symbols.map(symbol=><th key={symbol} scope="col" className="p-3 font-normal text-slate-400">{symbol}</th>)}</tr></thead><tbody>{result.correlations.symbols.map((symbol,row)=><tr key={symbol}><th scope="row" className="p-3 text-left font-medium text-slate-200">{symbol}</th>{result.correlations.symbols.map((other,col)=>{const value=result.correlations.values[row]?.[col];return <td key={other} className="border border-[#0d0f12] p-3" style={{backgroundColor:typeof value==='number'?`rgba(148,184,221,${.03+Math.abs(value)*.16})`:undefined}}>{number(value)}</td>;})}</tr>)}</tbody></table></div>}<p className="mt-4 text-[10px] leading-relaxed text-slate-500">{result.benchmark?'Referencia: '+result.benchmark+'. ':''}N/D indica datos ausentes, muestra insuficiente o cálculo no definido.</p>{result.metrics.some(item=>item.notes.length>0)&&<ul aria-label="Limitaciones de las métricas" className="mt-3 space-y-1 text-[10px] text-slate-500">{result.metrics.flatMap(item=>item.notes.map((note,index)=><li key={item.symbol+index}>{item.symbol} · {note}</li>))}</ul>}</Box>;
}
function Scenario({result}:{result:LabStudyResult}){
 const value=result.scenario;if(!value)return null;
 const cards=[['Volatilidad estimada',percent(value.annualizedVolatility)],['Concentración · HHI',number(value.concentration,0)],['Posiciones equivalentes',number(value.effectiveHoldings)],['Mayor peso',percent(value.largestWeight)]];
 return <Box><div className="flex flex-wrap justify-between gap-3"><h3 className="text-sm font-medium text-white">Escenario hipotético</h3><span className="text-[10px] text-slate-500">Sin órdenes ni cambios en posiciones</span></div><div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([label,value])=><div key={label} className="rounded-lg border border-slate-800 p-4"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-3 text-xl font-medium tracking-tight text-slate-100">{value}</p></div>)}</div><div className="mt-5 grid gap-5 md:grid-cols-2"><div className="space-y-3">{[...value.weights.map(item=>({symbol:item.symbol,weight:item.weight,covered:item.covered})),{symbol:'Efectivo',weight:value.cashWeight,covered:true}].map(item=><div key={item.symbol}><div className="mb-1.5 flex justify-between text-[10px]"><span className="text-slate-400">{item.symbol}{!item.covered?' · sin cobertura':''}</span><span className="text-slate-200">{percent(item.weight)}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={'h-full rounded-full '+(item.covered?'bg-slate-400':'bg-slate-700')} style={{width:`${item.weight}%`}}/></div></div>)}</div><div className="rounded-lg border border-slate-800 p-4 text-[11px] leading-relaxed text-slate-400"><p>Cobertura de activos: {percent(value.coveredWeight)} del peso.</p><p className="mt-2">Volatilidad individual ponderada: {percent(value.weightedIndividualVolatility)}.</p><p className="mt-2">Reducción por diversificación: {typeof value.diversificationBenefit==='number'?number(value.diversificationBenefit)+' puntos porcentuales':'N/D'}.</p><p className="mt-3 text-[10px] text-slate-500">Muestra histórica · {value.observations} observaciones coincidentes.</p></div></div>{value.weights.some(item=>item.weight>0&&!item.covered)&&<p className="mt-4 text-[10px] leading-relaxed text-slate-400">Riesgo agregado no disponible: faltan datos de posiciones con peso positivo.</p>}</Box>;
}
function StudyResult({result,onAlternative,busy=false}:{result:LabStudyResult;onAlternative?:(value:{query:AnalyticsQuery;title:string})=>void;busy?:boolean}){
 const [chart,setChart]=useState(result.analytics.query.chart);
 const displayResult={...result.analytics,warnings:[...new Set([...result.analytics.warnings,...result.warnings])],methodology:[...new Set([...result.analytics.methodology,...result.methodology])]};
 function definition(){downloadAnalyticsBlob(new Blob([analyticsDefinition({...displayResult.query,chart},displayResult)],{type:'application/json;charset=utf-8'}),'mensorlab-'+result.id+'.json');}
 return <article className="space-y-4"><div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-800 pt-5"><h2 className="text-lg font-medium tracking-tight text-white">{result.name}</h2><span className="text-[10px] text-slate-500">{{comparison:'Comparación',scenario:'Escenario hipotético',analytics:'Gráfico a medida'}[result.kind]}</span></div>{result.kind!=='analytics'&&<Metrics result={result}/>}<Scenario result={result}/>{result.analytics.alternatives.length>0&&<Box><h3 className="text-sm font-medium text-white">Alternativas con cobertura compatible</h3><p className="mt-2 text-[10px] leading-relaxed text-slate-500">Puedes abrir otra definición en el creador de gráficos.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{result.analytics.alternatives.map((alternative,index)=><article key={index} className="rounded-lg border border-slate-800 p-4"><h4 className="text-xs font-medium text-slate-200">{alternative.label}</h4><p className="mt-2 text-[11px] leading-relaxed text-slate-500">{alternative.reason}</p><button className={button+' mt-4'} disabled={busy||!onAlternative} onClick={()=>onAlternative?.({query:alternative.query,title:alternative.label})}>Abrir {alternative.label}</button></article>)}</div></Box>}<AnalyticsResultView result={displayResult} chart={chart} onChart={setChart} dirty={false} onExportDefinition={definition}/></article>;
}


type ChartSelection={query:AnalyticsQuery;title:string};
type Props={accountId:string;initialRequest?:AnalyticsInitialRequest|null;onRequestConsumed?:(id:string)=>void};
type LabTab='builder'|'compare'|'explore'|'archive';

const seed=(assets:string[],changes:Partial<AnalyticsQuery>={}):AnalyticsQuery=>({
 version:1,assets,metric:'price',operation:'level',period:{range:'6m'},frequency:'daily',currency:'original',chart:'line',dataKind:'reported',...changes,
});
const recipes=[
 {title:'Velas y estructura de precio',caption:'Apertura, máximos, mínimos y cierre por sesión.',build:(asset:string)=>seed([asset],{period:{range:'3m'},chart:'candles'})},
 {title:'Volatilidad móvil configurable',caption:'Abre la serie de 20 sesiones y ajusta la ventana para medir otro horizonte.',build:(asset:string)=>seed([asset],{metric:'realizedVolatility',window:20})},
 {title:'Precio y media móvil',caption:'Cierres y media simple de 50 sesiones en la misma escala.',build:(asset:string)=>seed([asset],{metric:'movingAverage',window:50})},
 {title:'Distribución de retornos',caption:'Frecuencia de las variaciones porcentuales por sesión.',build:(asset:string)=>seed([asset],{metric:'periodReturn',chart:'histogram',period:{range:'1y'}})},
 {title:'Fortaleza frente al mercado',caption:'Evolución relativa frente a una referencia en moneda común.',build:(asset:string,reference:string)=>seed([asset,reference],{metric:'relativeStrength',benchmark:reference,currency:'USD'})},
 {title:'Mapa de diversificación',caption:'Correlación de los retornos en fechas compartidas.',build:(asset:string,reference:string)=>seed([asset,reference],{metric:'returnCorrelation',chart:'heatmap',currency:'USD'})},
 {title:'Volumen negociado',caption:'Sesiones con cambios de actividad. Usa el volumen publicado.',build:(asset:string)=>seed([asset],{metric:'volume',chart:'bar',period:{range:'3m'}})},
 {title:'Estructura de tipos de EE. UU.',caption:'Compara los rendimientos a 2 y 10 años en el tiempo.',build:()=>seed(['DGS2','DGS10'],{metric:'macroSeries',period:{range:'2y'}})},
 {title:'Prima de crédito HY frente a IG',caption:'Diferenciales de bonos corporativos de alto rendimiento y grado de inversión.',build:()=>seed(['BAMLH0A0HYM2','BAMLC0A0CM'],{metric:'macroSeries',period:{range:'2y'}})},
 {title:'Márgenes de las Big 7',caption:'Beneficio operativo como porcentaje de los ingresos por trimestre fiscal.',build:()=>seed(['AAPL','MSFT','GOOGL','AMZN','META','NVDA','TSLA'],{metric:'operatingIncome',operation:'ratio',denominator:'revenue',frequency:'quarterly',period:{range:'2y'}})},
];
const ticker=(value:string)=>value.trim().toUpperCase();
const validTicker=(value:string)=>/^[A-Z0-9^][A-Z0-9.^=-]{0,24}$/.test(value)&&!value.includes('..');

function Explorer({onSelect}:{onSelect:(selection:ChartSelection)=>void}){
 const [asset,setAsset]=useState('MSFT'),[reference,setReference]=useState('^GSPC');
 const symbol=ticker(asset),base=ticker(reference);
 const ready=validTicker(symbol),pair=ready&&validTicker(base)&&base!==symbol;
 return <div className="space-y-4 py-6">
  <Box><div className="flex flex-wrap items-end justify-between gap-4">
   <div><h2 className="text-lg font-medium tracking-tight text-white">Explorador de gráficos</h2><p className="mt-1.5 text-xs text-slate-400">Elige un activo y abre un gráfico con sus parámetros ya configurados.</p></div>
   <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2"><Label title="Activo"><input aria-label="Activo del explorador" value={asset} onChange={event=>setAsset(event.target.value)} maxLength={25} className={field}/></Label><Label title="Referencia"><input aria-label="Referencia del explorador" value={reference} onChange={event=>setReference(event.target.value)} maxLength={25} className={field}/></Label></div>
  </div></Box>
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
   {recipes.map((item,index)=>{
    const usesPair=index===4||index===5, fixed=index>=7, enabled=fixed||(usesPair?pair:ready);
    return <button key={item.title} type="button" onClick={()=>onSelect({query:item.build(symbol,base),title:item.title})} disabled={!enabled} className="group flex min-h-[124px] items-start justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d0f12] p-4 text-left transition-colors hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-40">
     <span className="min-w-0"><span className="block text-sm font-medium text-slate-100">{item.title}</span><span className="mt-2 block text-[11px] leading-relaxed text-slate-400">{item.caption}</span><span className="mt-3 block font-mono text-[10px] text-blue-300/75">{fixed?'Mercado y fundamentales':usesPair?symbol+' / '+base:symbol}</span></span><ArrowUpRight size={15} className="shrink-0 text-slate-500 group-hover:text-slate-100"/>
    </button>;
   })}
  </div>
 </div>;
}

function Archive({onChart}:{onChart:(selection:ChartSelection)=>void}){
 const active=usePanelActive();
 const [items,setItems]=useState<LabProjectSummary[]|null>(null),[project,setProject]=useState<LabProject|null>(null),[snapshotId,setSnapshotId]=useState(''),[selectedId,setSelectedId]=useState('');
 const [phase,setPhase]=useState(''),[error,setError]=useState(''),[confirm,setConfirm]=useState(false);
 const current=useRef<AbortController|null>(null),identity=useRef<{key:string;id:string}|null>(null);
 const busy=!!phase;
 useEffect(()=>()=>{current.current?.abort();current.current=null;},[]);
 const operate=useCallback(async(label:string,operation:(signal:AbortSignal)=>Promise<void>)=>{
  if(current.current)return;
  const controller=new AbortController();current.current=controller;setPhase(label);setError('');
  try{await operation(controller.signal);}
  catch(cause){if(!controller.signal.aborted)setError(message(cause));}
  finally{if(current.current===controller){current.current=null;if(!controller.signal.aborted)setPhase('');}}
 },[]);
 const load=useCallback(()=>{
  void operate('Cargando proyectos anteriores…',async signal=>{const response=await labList(signal);if(!signal.aborted)setItems(response.items.filter(item=>item.study_count>0));});
 },[operate]);
 useEffect(()=>{if(active&&items===null&&!current.current&&!error)load();},[active,items,error,load]);
 function accept(next:LabProject,chosen?:string){
  setProject(next);setSnapshotId(chosen??next.snapshots[0]?.id??'');setConfirm(false);setSelectedId(previous=>next.definition.studies.some(study=>study.id===previous)?previous:'');
  setItems(previous=>previous?.map(item=>item.id===next.id?next:item)??[next]);
 }
 function open(id:string,chosen?:string){
  void operate('Abriendo proyecto…',async signal=>{const response=await labOpen(id,chosen,signal);if(!signal.aborted)accept(response.project,chosen);});
 }
 function refresh(){
  if(!project)return;
  identity.current=labRequestIdentity(identity.current,'refresh:'+project.id+':'+project.revision);
  const requestId=identity.current.id;
  void operate('Actualizando datos del proyecto…',async signal=>{const response=await labRefresh({id:project.id,revision:project.revision,requestId},signal);if(!signal.aborted)accept(response.project);});
 }
 function remove(){
  if(!project)return;
  identity.current=labRequestIdentity(identity.current,'delete:'+project.id+':'+project.revision);
  const requestId=identity.current.id;
  void operate('Eliminando proyecto…',async signal=>{await labDelete({id:project.id,revision:project.revision,requestId},signal);if(!signal.aborted){setItems(previous=>previous?.filter(item=>item.id!==project.id)??[]);setProject(null);setConfirm(false);}});
 }
 const snapshot=project?.snapshots.find(item=>item.id===snapshotId)??project?.snapshots[0];
 const result=snapshot?.run.results.find(item=>item.id===selectedId)??snapshot?.run.results[0];
 return <div className="grid gap-4 py-6 lg:grid-cols-[240px_minmax(0,1fr)]">
  <Box><h2 className="text-sm font-medium text-white">Proyectos guardados</h2>
   {items?.length===0&&<p className="mt-4 text-xs text-slate-400">No tienes proyectos anteriores.</p>}
   {items?.map(item=><button type="button" key={item.id} disabled={busy} onClick={()=>open(item.id)} aria-label={'Abrir proyecto '+item.name} aria-current={project?.id===item.id?'true':undefined} className="mt-3 block w-full break-words rounded-lg border border-slate-800 px-3 py-2 text-left text-xs text-slate-300 hover:border-slate-500 aria-[current=true]:border-slate-500 aria-[current=true]:bg-slate-800/30">{item.name}<span className="mt-1 block text-[10px] text-slate-500">{item.study_count} gráficos · {item.snapshot_count} versiones</span></button>)}
   {items===null&&!busy&&<button onClick={load} className={button+' mt-3'}>Cargar proyectos</button>}
  </Box>
  <div className="min-w-0 space-y-4">
   {phase&&<p role="status" className="flex items-center gap-2 text-xs text-slate-400"><Loader2 size={14} className="animate-spin"/>{phase}</p>}
   {error&&<p role="alert" className="rounded-lg border border-rose-300/20 p-3 text-xs text-rose-200">{error}</p>}
   {project&&<Box><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-medium text-white">{project.name}</h2>{snapshot&&<p className="mt-2 text-[10px] text-slate-500">Resultado del proyecto · {date(snapshot.run.generatedAt)}</p>}</div>
    <div className="flex flex-wrap gap-2"><button disabled={busy} onClick={refresh} className={button}><RefreshCw size={12}/>Actualizar datos</button><button disabled={busy} onClick={()=>setConfirm(true)} className={button}><Trash2 size={12}/>Eliminar proyecto</button></div></div>
    {confirm&&<div role="alertdialog" aria-label="Eliminar proyecto" className="mt-4 space-y-3 rounded-lg border border-slate-700 p-3 text-xs"><p>Se eliminarán el proyecto y sus versiones guardadas.</p><div className="flex gap-2"><button className={button} disabled={busy} onClick={()=>setConfirm(false)}>Cancelar</button><button className={button} disabled={busy} onClick={remove}>Confirmar eliminación</button></div></div>}
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
     {project.snapshots.length>1&&<Label title="Versión"><select aria-label="Versión guardada" onChange={event=>setSnapshotId(event.target.value)} value={snapshot?.id} disabled={busy} className={field}>{project.snapshots.map(item=><option key={item.id} value={item.id}>{date(item.created_at)}</option>)}</select></Label>}
     {snapshot&&snapshot.run.results.length>1&&<Label title="Gráfico"><select aria-label="Gráfico del proyecto" onChange={event=>setSelectedId(event.target.value)} value={result?.id} className={field}>{snapshot.run.results.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>}
    </div>
   </Box>}
   {result&&snapshot&&<StudyResult key={snapshot.id+':'+result.id} result={result} onAlternative={onChart} busy={busy}/>}
  </div>
 </div>;
}

function LabSession({accountId,initialRequest,onRequestConsumed}:Props){
 const [tab,setTab]=useState<LabTab>('builder'),[local,setLocal]=useState<AnalyticsInitialRequest|null>(null);
 const [comparison,setComparison]=useState<ComparisonSelection|null>(null);
 const active=usePanelActive(),current=active&&initialRequest?.accountId===accountId?initialRequest:null;
 useEffect(()=>{if(current)setTab('builder');},[current]);
 function choose(selection:ChartSelection){
  setLocal({id:crypto.randomUUID(),accountId,...selection});setTab('builder');
 }
 function openComparison(definition:LabComparisonDefinition){
  setComparison({id:crypto.randomUUID(),definition});setTab('compare');
 }
 function consume(id:string){
  setLocal(value=>value?.id===id?null:value);
  if(id===current?.id)onRequestConsumed?.(id);
 }
 const tabs=[['builder','Crear gráficos',BarChart3],['compare','Valoración y resultados',Columns3],['explore','Explorador',LayoutGrid],['archive','Proyectos anteriores',BookOpen]] as const;
 return <section data-terminal-palette="neutral" className="mx-auto max-w-[1460px] px-4 py-5 pb-16 font-body text-slate-300 sm:px-7 sm:py-7 [&_h2]:font-body">
  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
   <h1 className="font-body text-2xl font-semibold tracking-tight text-white">MensorLab</h1>
   <nav aria-label="Secciones de MensorLab" className="flex flex-wrap gap-1.5">{tabs.map(([id,label,Icon])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)} className={button+(tab===id?' !border-white/20 bg-white/10 text-white':' !border-transparent')}><Icon size={13}/>{label}</button>)}</nav>
  </div>
  <KeepPanel active={tab==='builder'}><AnalyticsWorkspace embedded accountId={accountId} initialRequest={current??local} onRequestConsumed={consume} allowPortfolio={false} onComparison={openComparison}/></KeepPanel>
  <KeepPanel active={tab==='compare'}><LabComparisonWorkspace selection={comparison}/></KeepPanel>
  <KeepPanel active={tab==='explore'}><Explorer onSelect={choose}/></KeepPanel>
  <KeepPanel active={tab==='archive'}><Archive onChart={choose}/></KeepPanel>
 </section>;
}
export default function MensorLabWorkspace(props:Props){return props.accountId?<LabSession key={props.accountId} {...props}/>:null;}
