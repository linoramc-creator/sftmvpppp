
import type {AnalyticsMetric,AnalyticsOperation,AnalyticsQuery} from '@/lib/analytics-api';
import type {ReactNode} from 'react';
import {analyticsMetricLabels,analyticsSnapshotMetrics} from '@/lib/analytics-labels';
import {ANALYTICS_MARKET_METRICS,ANALYTICS_WINDOWS,CHART_LABELS,MACRO_SERIES,chartOptions} from '../../../supabase/functions/analyze-ticker/analytics-market-catalog';

const field='block w-full min-w-0 rounded-lg border border-slate-700/70 bg-[#090b0e] px-3 py-2.5 text-xs text-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60 disabled:opacity-40';
const operationLabels:Record<AnalyticsOperation,string>={level:'Nivel de la métrica',base100:'Base 100',growth_qoq:'Crecimiento trimestral · QoQ',growth_yoy:'Crecimiento interanual · YoY',ratio:'Ratio'};
const frequencies={daily:'Diaria',weekly:'Semanal',monthly:'Mensual',quarterly:'Trimestral',annual:'Anual'};
const ranges={ '1m':'1 mes','3m':'3 meses','6m':'6 meses',ytd:'Año en curso','1y':'1 año','2y':'2 años','5y':'5 años',custom:'Fechas concretas'};
const denominators:Partial<Record<AnalyticsMetric,AnalyticsMetric[]>>={cash:['totalDebt','currentLiabilities'],totalDebt:['equity','totalAssets'],netIncome:['revenue'],grossProfit:['revenue'],operatingIncome:['revenue'],researchDevelopment:['revenue'],currentAssets:['currentLiabilities'],freeCashFlow:['revenue'],capex:['revenue','operatingCashFlow'],operatingCashFlow:['revenue']};
const risk=new Set<AnalyticsMetric>(['realizedVolatility','drawdown','rollingCorrelation','rollingBeta','relativeStrength']);
const references=new Set<AnalyticsMetric>(['rollingCorrelation','rollingBeta','relativeStrength']);
const relations=(metric:AnalyticsMetric)=>references.has(metric)||metric==='returnCorrelation';
const market=(metric:AnalyticsMetric)=>metric==='price'||risk.has(metric)||ANALYTICS_MARKET_METRICS.has(metric);
const fixedUnit=(metric:AnalyticsMetric)=>['volume','macroSeries','portfolioExposure'].includes(metric);
function Label({title,children}:{title:string;children:ReactNode}){return <label className="block space-y-2 text-[10px] text-slate-400">{title}{children}</label>;}
function operations(query:AnalyticsQuery):AnalyticsOperation[]{
 if(query.metric==='price')return ['base100','level'];
 if(market(query.metric)||query.metric==='portfolioExposure'||analyticsSnapshotMetrics.has(query.metric))return ['level'];
 return ['level',...(query.frequency==='quarterly'?['growth_qoq' as const]:[]),'growth_yoy',...(denominators[query.metric]?.length?['ratio' as const]:[])];
}
export default function AnalyticsQueryControls({query,assets,onAssets,onChange,busy,allowPortfolio=true}:{query:AnalyticsQuery;assets:string;onAssets:(value:string)=>void;onChange:(query:AnalyticsQuery)=>void;busy:boolean;allowPortfolio?:boolean}){
 const exposure=query.metric==='portfolioExposure',macro=query.metric==='macroSeries',related=references.has(query.metric),moving=ANALYTICS_WINDOWS.has(query.metric),snapshot=analyticsSnapshotMetrics.has(query.metric);
 const symbols=[...new Set(assets.split(/[\s,;]+/).filter(Boolean).map(value=>value.toUpperCase()))];
 const charts=chartOptions({...query,assets:symbols});
 const allowedOps=operations(query);
 function change(next:AnalyticsQuery,nextSymbols=symbols){
  const allowed=chartOptions({...next,assets:nextSymbols});
  onChange({...next,chart:allowed.includes(next.chart)?next.chart:allowed[0]});
 }
 function selectMetric(metric:AnalyticsMetric){
  const isMacro=metric==='macroSeries',portfolio=metric==='portfolioExposure',instant=analyticsSnapshotMetrics.has(metric),reference=references.has(metric);
  const nextSymbols=isMacro?(macro?symbols:['DGS2','DGS10']):macro||portfolio?[]:[...symbols];
  const benchmark=reference?(query.benchmark&&nextSymbols.includes(query.benchmark)?query.benchmark:nextSymbols.length>1?nextSymbols.at(-1):'^GSPC'):undefined;
  if(benchmark&&!nextSymbols.includes(benchmark)&&nextSymbols.length<8)nextSymbols.push(benchmark);
  if(metric==='returnCorrelation'&&nextSymbols.length===1)nextSymbols.push(nextSymbols[0]==='^GSPC'?'^NDX':'^GSPC');
  onAssets(nextSymbols.join(', '));
  const currency=fixedUnit(metric)?'original':relations(metric)&&query.currency==='original'?'USD':query.currency;
  change({...query,metric,assets:nextSymbols,operation:metric==='price'?'base100':'level',denominator:undefined,
    frequency:market(metric)||portfolio||instant?'daily':'quarterly',chart:instant||portfolio||['volume','turnover'].includes(metric)?'bar':metric==='returnCorrelation'?'heatmap':market(metric)?'line':'bar',
    dataKind:metric==='forwardPeCurrent'?'estimate':'reported',currency,portfolioId:portfolio?query.portfolioId:undefined,window:ANALYTICS_WINDOWS.has(metric)?metric==='rsi'?14:20:undefined,benchmark},nextSymbols);
 }
 const changeAssets=(value:string)=>{
  onAssets(value);
  const next=[...new Set(value.split(/[\s,;]+/).filter(Boolean).map(symbol=>symbol.toUpperCase()))];
  if(!chartOptions({...query,assets:next}).includes(query.chart))change(query,next);
 };
 return <div className="grid items-start gap-4 md:grid-cols-3 xl:grid-cols-4">
  <div className={exposure||macro?'md:col-span-2':''}>
   {exposure?<Label title="Portfolio existente"><span className="block rounded-lg border border-slate-800 p-3 text-[11px] text-slate-400">Cartera simulada activa · solo lectura</span></Label>
    :macro?<fieldset><legend className="mb-2 text-[10px] text-slate-400">Series macro · misma unidad</legend><select multiple size={4} aria-label="Series macroeconómicas" value={symbols} onChange={event=>changeAssets([...event.currentTarget.selectedOptions].map(option=>option.value).join(', '))} disabled={busy} className={field}>{Object.entries(MACRO_SERIES).map(([id,series])=><option key={id} value={id}>{series.label} ({series.unit})</option>)}</select></fieldset>
    :<Label title="Activos · máximo 8"><input aria-label="Activos del gráfico" value={assets} maxLength={220} onChange={event=>changeAssets(event.target.value)} disabled={busy} placeholder="MSFT, ^GSPC" className={field}/></Label>}
  </div>
  <Label title="Métrica"><select aria-label="Métrica de Analytics" value={query.metric} onChange={event=>selectMetric(event.target.value as AnalyticsMetric)} disabled={busy} className={field}>{Object.entries(analyticsMetricLabels).filter(([key])=>allowPortfolio||key!=='portfolioExposure').map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></Label>
  {allowedOps.length>1&&<Label title="Operación"><select aria-label="Operación de Analytics" value={query.operation} onChange={event=>{const operation=event.target.value as AnalyticsOperation;change({...query,operation,denominator:operation==='ratio'?denominators[query.metric]?.[0]:undefined});}} disabled={busy} className={field}>{allowedOps.map(op=><option key={op} value={op}>{operationLabels[op]}</option>)}</select></Label>}
  {query.operation==='ratio'&&<Label title="Dividido entre"><select aria-label="Denominador del ratio" value={query.denominator??''} onChange={event=>change({...query,denominator:event.target.value as AnalyticsMetric})} disabled={busy} className={field}>{(denominators[query.metric]??[]).map(key=><option key={key} value={key}>{analyticsMetricLabels[key]}</option>)}</select></Label>}
  <Label title="Gráfico"><select aria-label="Formato del gráfico" value={charts.includes(query.chart)?query.chart:charts[0]} onChange={event=>change({...query,chart:event.target.value as AnalyticsQuery['chart']})} disabled={busy||charts.length===1} className={field}>{charts.map(chart=><option key={chart} value={chart}>{CHART_LABELS[chart]}</option>)}</select></Label>
  {moving&&<Label title="Ventana · sesiones observadas"><input aria-label="Ventana móvil de Analytics" type="number" step={1} min={5} max={252} value={query.window??(query.metric==='rsi'?14:20)} onChange={event=>change({...query,window:event.target.value===''?undefined:event.target.valueAsNumber})} disabled={busy} className={field}/></Label>}
  {related&&<Label title="Activo de referencia"><select aria-label="Referencia de Analytics" value={query.benchmark??''} onChange={event=>change({...query,benchmark:event.target.value})} disabled={busy} className={field}><option value="" disabled>Elige una referencia</option>{symbols.map(symbol=><option key={symbol} value={symbol}>{symbol}</option>)}</select></Label>}
  {snapshot?<Label title="Observación"><span className="block rounded-lg border border-slate-800 p-3 text-[11px] text-slate-400">Instantánea actual · múltiplo (×)</span></Label>:!exposure&&<Label title="Período"><select aria-label="Período de Analytics" value={query.period.range} onChange={event=>change({...query,period:{range:event.target.value as AnalyticsQuery['period']['range']}})} disabled={busy} className={field}>{Object.entries(ranges).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Label>}
  {!snapshot&&!exposure&&query.period.range==='custom'&&<><Label title="Desde"><input aria-label="Fecha inicial de Analytics" type="date" value={query.period.from??''} onChange={event=>change({...query,period:{...query.period,from:event.target.value}})} disabled={busy} className={field}/></Label><Label title="Hasta"><input aria-label="Fecha final de Analytics" type="date" value={query.period.to??''} onChange={event=>change({...query,period:{...query.period,to:event.target.value}})} disabled={busy} className={field}/></Label></>}
  {!snapshot&&!exposure&&<Label title={moving?'Muestreo del gráfico':'Frecuencia'}><select aria-label="Frecuencia de Analytics" value={query.frequency} onChange={event=>{const frequency=event.target.value as AnalyticsQuery['frequency'];change({...query,frequency,operation:frequency==='annual'&&query.operation==='growth_qoq'?'growth_yoy':query.operation});}} disabled={busy} className={field}>{(market(query.metric)?['daily','weekly','monthly'] as const:['quarterly','annual'] as const).map(key=><option key={key} value={key}>{frequencies[key]}</option>)}</select></Label>}
  {!snapshot&&!fixedUnit(query.metric)&&<Label title="Divisa"><select aria-label="Divisa de Analytics" value={query.currency} onChange={event=>change({...query,currency:event.target.value as AnalyticsQuery['currency']})} disabled={busy} className={field}>{!relations(query.metric)&&<option value="original">Moneda original</option>}{['USD','EUR','GBP'].map(currency=><option key={currency}>{currency}</option>)}</select></Label>}
 </div>;
}
