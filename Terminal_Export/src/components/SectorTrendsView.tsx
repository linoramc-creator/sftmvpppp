import {useMemo,useState,type ReactNode} from 'react';
import {useQuery} from '@tanstack/react-query';
import {ArrowUpRight,RefreshCw} from 'lucide-react';
import {Bar,BarChart,CartesianGrid,Cell,Line,LineChart,ReferenceLine,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {authenticatedFetch} from '@/lib/beta-api';
import {usePanelActive} from './KeepPanel';
import {SECTOR_RATINGS,type SectorProxy,type SectorTrendRow,type SectorTrends,type TrendSource} from '../../../supabase/functions/analyze-ticker/sector-trends-types';

const action='inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-slate-200 transition-colors hover:border-slate-500 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/75 disabled:opacity-40';
const quiet='text-xs leading-relaxed text-slate-400';
const numeric=new Intl.NumberFormat('es-ES',{maximumFractionDigits:2});
const signed=new Intl.NumberFormat('es-ES',{maximumFractionDigits:2,signDisplay:'exceptZero'});
const integer=new Intl.NumberFormat('es-ES',{maximumFractionDigits:0});
const dateFmt=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const shortDate=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',timeZone:'UTC'});
const fmtDate=(date:string)=>Number.isFinite(Date.parse(date))?dateFmt.format(new Date(date)):date;
const pct=(value:number|null|undefined,unit='%',sign=true)=>value==null?'—':(sign?signed:numeric).format(value)+' '+unit;
const money=(value:number|null|undefined)=>value==null?'—':signed.format(value)+' M USD';
const positiveTone=(value:number|null|undefined)=>value==null?'text-slate-500':value<0?'text-rose-300':value>0?'text-blue-200':'text-slate-200';
const tooltip={background:'#16191f',border:'1px solid #3b4658',borderRadius:8,fontSize:12,color:'#f1f5f9'};
const axis={tick:{fill:'#a1aabc',fontSize:10},tickLine:false,axisLine:false};
const sorts={flow1:'Flujos 1 mes',flow3:'Flujos 3 meses',momentum:'Fortaleza frente a SPY'} as const;
type Sort=keyof typeof sorts;
const sortMetric=(row:SectorTrendRow,sort:Sort)=>sort==='momentum'?row.prices?.relative20:sort==='flow3'?row.flow?.threeMonths:row.flow?.oneMonth;

async function requestTrends(signal:AbortSignal){
 const response=await authenticatedFetch(import.meta.env.VITE_SUPABASE_URL+'/functions/v1/analyze-ticker',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({panel:'sectorTrends'}),
  signal:AbortSignal.any([signal,AbortSignal.timeout(65000)]),
 });
 if(!response.ok)throw new Error('Las tendencias están temporalmente indisponibles.');
 const result=await response.json() as SectorTrends;
 if(!result||!Array.isArray(result.rows)||!Array.isArray(result.holdings))throw new Error('La respuesta de tendencias está incompleta.');
 return result;
}

function Source({source}:{source:TrendSource}){
 return <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-slate-400 underline-offset-4 hover:text-slate-100 hover:underline">{source.name}<ArrowUpRight size={11} aria-hidden="true"/></a>;
}
function Panel({title,detail,children}:{title:string;detail?:string;children:ReactNode}){
 return <section className="min-w-0 rounded-xl border border-white/10 bg-[#0e1013] p-4 sm:p-5">
  <h2 className="text-sm font-semibold tracking-tight text-slate-100">{title}</h2>
  {detail&&<p className={'mt-1 '+quiet}>{detail}</p>}
  {children}
 </section>;
}
function SectorFlowChart({rows,period,onChange}:{rows:SectorTrendRow[];period:'flow1'|'flow3';onChange:(value:'flow1'|'flow3')=>void}){
 const chart=rows.flatMap(row=>{const value=sortMetric(row,period);return value==null?[]:[{symbol:row.symbol,name:row.name,value}];}).sort((a,b)=>b.value-a.value);
 return <>
  <div className="mb-1 mt-4 flex gap-2" role="group" aria-label="Periodo de flujos">
   {(['flow1','flow3'] as const).map(item=><button type="button" className={action+' aria-pressed:border-blue-200/35 aria-pressed:bg-blue-200/10'} key={item} aria-pressed={period===item} onClick={()=>onChange(item)}>{item==='flow1'?'1 mes':'3 meses'}</button>)}
  </div>
  {chart.length?<div role="img" aria-label="Barras de entradas y salidas netas por sector, en millones de dólares">
   <ResponsiveContainer width="100%" height={326} minWidth={1}>
    <BarChart data={chart} layout="vertical" margin={{left:2,right:10,top:15,bottom:3}}>
     <CartesianGrid stroke="#28303b" strokeDasharray="3 5" horizontal={false}/><XAxis {...axis} type="number" domain={[(value:number)=>Math.min(value,0),(value:number)=>Math.max(value,0)]} tickFormatter={value=>integer.format(value)}/>
     <YAxis {...axis} type="category" dataKey="symbol" width={34} interval={0}/><ReferenceLine x={0} stroke="#606d81"/>
     <Tooltip contentStyle={tooltip} labelStyle={{color:'#e2e8f0'}} labelFormatter={(symbol)=>chart.find(row=>row.symbol===symbol)?.name??symbol} formatter={(value:number)=>[money(value),'Flujo neto']} cursor={{fill:'#25304a44'}}/>
     <Bar dataKey="value" maxBarSize={16} isAnimationActive={false}>{chart.map(row=><Cell key={row.symbol} fill={row.value<0?'#d78e98':'#86aee6'}/>)}</Bar>
    </BarChart>
   </ResponsiveContainer>
  </div>:<p className={'py-8 '+quiet}>Sin datos publicados para este periodo.</p>}
 </>;
}
function RelativeChart({row}:{row:SectorTrendRow}){
 const prices=row.prices,points=prices?.points??[];
 return <>
  <div className="mt-4 grid grid-cols-2 gap-3">
   <div className="rounded-lg bg-white/[.04] p-3"><p className={quiet}>Ventaja en 20 sesiones</p><p className={'mt-1.5 text-xl font-semibold tabular-nums '+positiveTone(prices?.relative20)}>{pct(prices?.relative20,'pp')}</p></div>
   <div className="rounded-lg bg-white/[.04] p-3"><p className={quiet}>Volatilidad anualizada</p><p className="mt-1.5 text-xl font-semibold tabular-nums text-slate-100">{pct(prices?.volatility20,'%',false)}</p></div>
  </div>
  {points.length?<div className="mt-4" role="img" aria-label={'Evolución relativa de '+row.symbol+' frente a SPY'}>
   <ResponsiveContainer width="100%" height={228} minWidth={1}><LineChart data={points} margin={{top:8,right:14,left:0,bottom:2}}>
     <CartesianGrid stroke="#28303b" strokeDasharray="3 5" vertical={false}/>
     <XAxis {...axis} dataKey="date" minTickGap={45} tickFormatter={value=>shortDate.format(new Date(value))}/>
     <YAxis {...axis} width={47} domain={[(n:number)=>Math.min(100,n)-.5,(n:number)=>Math.max(100,n)+.5]} tickFormatter={value=>numeric.format(value)}/>
     <ReferenceLine y={100} stroke="#606d81" strokeDasharray="5 5"/>
     <Tooltip contentStyle={tooltip} labelStyle={{color:'#e2e8f0'}} labelFormatter={fmtDate} formatter={(value:number)=>[numeric.format(value),'Base 100']} cursor={{stroke:'#8495ac',strokeDasharray:'4 4'}}/>
     <Line dataKey="value" stroke="#90b5e5" dot={false} strokeWidth={2} type="linear" isAnimationActive={false}/>
   </LineChart></ResponsiveContainer>
   <p className={quiet}>{points.length} cierres comunes · {fmtDate(points[0].date)} – {fmtDate(points.at(-1)!.date)}</p>
  </div>:<p className={'py-8 '+quiet}>Sin una muestra de cierres comparables frente a SPY.</p>}
 </>;
}

type SortProps={rows:SectorTrendRow[];active:SectorProxy;sort:Sort;onSort:(sort:Sort)=>void;onSector:(sector:SectorProxy)=>void};
function SectorTable({rows,active,sort,onSort,onSector}:SortProps){
 return <Panel title="Comparativa sectorial">
  <div className="mb-3 mt-4 max-w-[260px]">
   <label className="block space-y-1 text-xs text-slate-400">Ordenar por
    <select value={sort} onChange={event=>onSort(event.target.value as Sort)} className={action+' block w-full bg-[#12151b]'}>{Object.entries(sorts).map(([item,label])=><option key={item} value={item}>{label}</option>)}</select>
   </label>
  </div>
  <div className="overflow-x-auto rounded-lg border border-white/[.08]">
   <table className="w-full min-w-[790px] border-collapse text-right text-xs tabular-nums" aria-label="Ranking y métricas de sectores">
    <thead className="bg-white/[.035] text-slate-400"><tr>
     {['Sector','Flujo 1M','Flujo 3M','Rent. 20 s','vs. SPY 20 s','Volatilidad','Caída máx. 63 s','Importe/día 20 s'].map((head,i)=><th key={head} scope="col" className={'whitespace-nowrap px-3 py-3 font-medium '+(!i?'text-left':'')}>{head}</th>)}
    </tr></thead>
    <tbody className="divide-y divide-white/[.06]">{rows.map(row=>{
     const prices=row.prices;
     return <tr key={row.symbol} className={row.symbol===active?'bg-blue-200/[.055]':'hover:bg-white/[.025]'}>
      <th scope="row" className="text-left"><button type="button" onClick={()=>onSector(row.symbol)} aria-pressed={active===row.symbol} className="w-full rounded-md px-3 py-3 text-left font-medium text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/70"><span>{row.name}</span><span className="ml-1.5 text-[10px] text-slate-400">{row.symbol}</span></button></th>
      <td className={'whitespace-nowrap px-3 '+positiveTone(row.flow?.oneMonth)}>{money(row.flow?.oneMonth)}</td>
      <td className={'whitespace-nowrap px-3 '+positiveTone(row.flow?.threeMonths)}>{money(row.flow?.threeMonths)}</td>
      <td className={'whitespace-nowrap px-3 '+positiveTone(prices?.return20)} title={prices?'Cierre del '+fmtDate(prices.asOf):''}>{pct(prices?.return20)}</td>
      <td className={'whitespace-nowrap px-3 '+positiveTone(prices?.relative20)}>{pct(prices?.relative20,'pp')}</td>
      <td className="whitespace-nowrap px-3 text-slate-200">{pct(prices?.volatility20,'%',false)}</td>
      <td className="whitespace-nowrap px-3 text-slate-300">{pct(prices?.drawdown63,'%',false)}</td>
      <td className="whitespace-nowrap px-3 text-slate-300">{prices?.turnover20==null?'—':numeric.format(prices.turnover20/1e6)+' M USD'}</td>
     </tr>;
    })}</tbody>
   </table>
  </div>
  <p className={'mt-3 '+quiet}>El importe diario aproxima el volumen negociado con cierre × títulos. Los flujos miden el saldo publicado de entradas y salidas de ETF.</p>
 </Panel>;
}

function Managers({data,row}:{data:SectorTrends;row:SectorTrendRow}){
 return <Panel title="Posiciones declaradas por gestoras" detail={row.name+' · '+data.holdings.length+' de '+data.managersChecked+' gestoras con declaración procesada'}>
  {data.holdings.length?<div className="mt-4 divide-y divide-white/10 rounded-lg border border-white/10 px-3">
   {data.holdings.map(filing=>{
    const positions=filing.exposures.filter(item=>item.sector===row.symbol).sort((a,b)=>(b.reportedValue??-1)-(a.reportedValue??-1));
    return <article key={filing.manager} className="py-3">
     <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-sm font-medium text-slate-100">{filing.manager}</h3><span className={quiet}>{fmtDate(filing.asOf)}</span></div>
     {positions.length>0?<ul className="my-2 space-y-1.5 border-l border-slate-700 pl-2.5">
      {positions.map(item=>{
       const change=item.shares!=null&&item.previousShares!=null?item.shares-item.previousShares:null;
       const description=item.shares==null?'Deja de figurar en esta declaración':item.previousShares==null&&filing.previousPeriod?'Figura en este trimestre':integer.format(item.shares)+' títulos declarados';
       return <li key={item.symbol} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[11px]"><span className="font-medium text-slate-200">{item.symbol}</span><span className="text-right text-slate-400">{description}{item.shares!=null&&item.previousShares==null&&filing.previousPeriod?' · '+integer.format(item.shares)+' títulos':''}{change!==null&&<span className={'ml-2 '+positiveTone(change)}>{signed.format(change)} títulos</span>}</span></li>;
      })}
     </ul>:<p className={'mt-1 '+quiet}>Sin posiciones de la muestra declaradas en este sector.</p>}
     <div className="mt-2 flex flex-wrap gap-3 text-[11px]"><Source source={{name:'Declaración SEC · '+fmtDate(filing.filedAt),asOf:filing.filedAt,url:filing.filingUrl}}/>
      {filing.previousUrl&&filing.previousPeriod&&<Source source={{name:'Trimestre anterior · '+fmtDate(filing.previousPeriod),asOf:filing.previousPeriod,url:filing.previousUrl}}/>}
     </div>
    </article>;
   })}
  </div>:<p className={'mt-5 '+quiet}>Pendiente de declaraciones comparables para la muestra.</p>}
  <p className={'mt-3 '+quiet}>El 13F recoge títulos declarados al cierre del trimestre. La variación compara títulos del mismo valor en dos informes. La muestra cubre {row.symbol} y siete acciones representativas por sector{data.holdingsSampleAsOf?' según la composición del '+fmtDate(data.holdingsSampleAsOf):''}.</p>
 </Panel>;
}

function ProfessionalViews({data,row}:{data:SectorTrends;row:SectorTrendRow}){
 return <Panel title="Perspectivas profesionales" detail={row.name}>
  {row.rating&&data.views&&<div className="mt-4 rounded-lg border border-white/10 p-3">
   <p className="text-sm font-medium text-slate-100">{SECTOR_RATINGS[row.rating]} <span className="font-normal text-slate-400">· horizonte de 6 a 12 meses</span></p>
   <div className={'mt-2 '+quiet}>{fmtDate(data.views.asOf)} · <Source source={data.views}/></div>
  </div>}
  {data.flows&&<div className="mt-3 rounded-lg border border-white/10 p-3">
   <p className="text-sm font-medium text-slate-100">{data.flows.title}</p>
   <div className={'mt-2 '+quiet}>{fmtDate(data.flows.source.asOf)} · <Source source={data.flows.source}/></div>
  </div>}
  {!data.views&&!data.flows&&<p className={'mt-4 '+quiet}>Sin publicaciones profesionales vigentes en la cobertura disponible.</p>}
 </Panel>;
}

export default function SectorTrendsView({accountId,onSelect}:{accountId:string;onSelect:(symbol:string)=>void}){
 const active=usePanelActive(),[chosen,setChosen]=useState<SectorProxy|null>(null),[sort,setSort]=useState<Sort>('flow1'),[period,setPeriod]=useState<'flow1'|'flow3'>('flow1');
 const query=useQuery({queryKey:['sector-trends',accountId],queryFn:({signal})=>requestTrends(signal),enabled:active&&!!accountId,staleTime:15*60000,retry:1,refetchOnWindowFocus:false});
 const data=query.data;
 const ordered=useMemo(()=>(data?.rows??[]).slice().sort((a,b)=>(sortMetric(b,sort)??-Infinity)-(sortMetric(a,sort)??-Infinity)||a.name.localeCompare(b.name,'es')),[data,sort]);
 const selected=ordered.find(item=>item.symbol===chosen)??ordered[0];
 const aligned=(data?.rows??[]).filter(row=>(row.flow?.oneMonth??-Infinity)>0&&(row.prices?.relative20??-Infinity)>0);
 return <main className="mx-auto max-w-[1430px] space-y-5 px-4 py-6 pb-16 font-body text-slate-200 sm:px-7">
  <header className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-4">
   <div><h1 className="font-body text-2xl font-semibold tracking-tight text-white sm:text-3xl">Sectores en tendencia</h1><p className={'mt-1.5 '+quiet}>EE. UU. · 11 sectores del S&P 500</p></div>
   <button type="button" className={action} disabled={query.isFetching} onClick={()=>void query.refetch()}><RefreshCw size={14} className={query.isFetching?'motion-safe:animate-spin':''}/>Actualizar datos</button>
  </header>
  {query.isPending&&<div role="status" className="rounded-xl border border-white/10 bg-[#0e1013] p-5 text-sm text-slate-400">Consultando flujos, cierres y declaraciones…</div>}
  {query.isError&&<p role="alert" className="rounded-xl border border-white/10 p-4 text-sm text-slate-300">Las tendencias están temporalmente indisponibles. Puedes reintentar la consulta.</p>}
  {data&&selected&&<>
   <div className="grid gap-3 sm:grid-cols-3">
    <div className="rounded-xl border border-white/10 bg-[#0e1013] p-4"><p className={quiet}>Flujos de ETF</p><p className="mt-2 text-sm font-medium text-slate-100">{data.flows?fmtDate(data.flows.source.asOf):'Sin corte disponible'}</p></div>
    <div className="rounded-xl border border-white/10 bg-[#0e1013] p-4"><p className={quiet}>Último cierre de mercado</p><p className="mt-2 text-sm font-medium text-slate-100">{data.market?fmtDate(data.market.asOf):'Sin cierre reciente'}</p></div>
    <div className="rounded-xl border border-white/10 bg-[#0e1013] p-4"><p className={quiet}>Entrada neta y fortaleza frente a SPY</p><p className="mt-2 text-sm font-medium text-blue-200">{aligned.length?aligned.map(row=>row.name).join(' · '):'Sin coincidencias verificadas'}</p></div>
   </div>
   <div className="grid gap-4 lg:grid-cols-2">
    <Panel title="Flujos netos por sector" detail={data.flows?'ETF sectoriales cotizados en EE. UU. · millones de USD':'Cobertura de flujos pendiente'}>
     <SectorFlowChart rows={data.rows} period={period} onChange={setPeriod}/>
     {data.flows&&<footer className="mt-2 text-[11px]"><Source source={data.flows.source}/></footer>}
    </Panel>
    <Panel title="Fortaleza frente a SPY" detail="Cierres ajustados relativos · base 100">
     <div className="mt-3 flex flex-wrap items-end gap-2">
      <label className="min-w-[155px] flex-1 space-y-1 text-xs text-slate-400">Sector del gráfico
       <select className={action+' block w-full bg-[#12151b]'} value={selected.symbol} onChange={event=>setChosen(event.target.value as SectorProxy)}>{data.rows.map(row=><option key={row.symbol} value={row.symbol}>{row.name} · {row.symbol}</option>)}</select>
      </label>
      <button type="button" onClick={()=>onSelect(selected.symbol)} className={action}>Ficha de {selected.symbol}<ArrowUpRight size={13} aria-hidden="true"/></button>
     </div>
     <RelativeChart row={selected}/>
    </Panel>
   </div>
   <SectorTable rows={ordered} active={selected.symbol} sort={sort} onSort={setSort} onSector={setChosen}/>
   <div className="grid gap-4 lg:grid-cols-2"><Managers data={data} row={selected}/><ProfessionalViews data={data} row={selected}/></div>
   {data.market&&<footer className="text-[11px]"><Source source={data.market}/></footer>}
  </>}
 </main>;
}
