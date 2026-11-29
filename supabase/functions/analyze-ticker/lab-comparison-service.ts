import {alphaVantageLabEarnings} from './lab-earnings-provider.ts';
import {analyticsBounds,executeAnalytics} from './analytics-engine.ts';
import {analyticsPrices} from './analytics-providers.ts';
import {analyticsValuationFromSummary} from './analytics-valuation.ts';
import {comparisonEarnings,consensusFor,eodConsensusSummary,earningsReleases,labObject} from './lab-comparison-data.ts';
import {labPITSettings,valuationHistories} from './lab-valuation-history.ts';
import {validateLabComparison,type LabCompany,type LabComparison,type LabComparisonDefinition,type LabCoverage,type LabPanel,type LabSavedComparison} from './lab-comparison-types.ts';
import {eodhdFundamentalRaw} from './eodhd-fundamentals.ts';
import {cached} from './panels.ts';
import type {AnalyticsPriceInput,AnalyticsQuery} from './analytics-types.ts';

type Row=Record<string,unknown>;
type Rpc=(name:string,args:Row)=>Promise<unknown>;
type Summary=(symbol:string,modules:string)=>Promise<Row|null>;
export type LabComparisonDeps={
 rpc:Rpc;env:(key:string)=>string;summary?:Summary;now?:()=>number;prices?:typeof analyticsPrices;
 fundamentals?:(symbol:string)=>Promise<Row|null>;events?:(symbol:string,from:string,to:string)=>Promise<unknown[]>;
};
export class LabComparisonError extends Error{
 readonly status:number;
 constructor(message:string,status=400){super(message);this.name='LabComparisonError';this.status=status;}
}
const DAY=86400000;
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const actions={
 labCompare:['definition'],labCompareList:[],labCompareSave:['definition','name','requestId','id','revision'],labCompareDelete:['id','revision'],
} as const;

export function labComparisonClass(body:Row):'data'|'account'|null{
 const action=body.accountAction;
 if(typeof action!=='string'||!Object.hasOwn(actions,action))return null;
 const fields:readonly string[]=actions[action as keyof typeof actions];
 if(Object.keys(body).some(key=>key!=='accountAction'&&!fields.includes(key)))throw new LabComparisonError('La comparativa contiene parámetros no admitidos.');
 if((action==='labCompare'||action==='labCompareSave')&&!validateLabComparison(body.definition))throw new LabComparisonError('Selecciona de uno a ocho activos y hasta tres paneles válidos.');
 if(action==='labCompareSave'&&(typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>100||/[\p{Cc}\p{Cf}<>]/u.test(body.name)))throw new LabComparisonError('Escribe un nombre de hasta 100 caracteres.');
 if(action==='labCompareDelete'||body.id!==undefined){
  if(!uuid(body.id)||!Number.isSafeInteger(body.revision)||Number(body.revision)<1||body.requestId!==undefined)throw new LabComparisonError('La revisión de la comparativa no es válida.');
 }else if(action==='labCompareSave'&&(!uuid(body.requestId)||body.revision!==undefined))throw new LabComparisonError('La identificación de guardado no es válida.');
 return action==='labCompare'?'data':'account';
}

function finite(value:unknown):value is number{return typeof value==='number'&&Number.isFinite(value);}
function named(summary:unknown,symbol:string){
 const info=labObject(labObject(summary).quoteType),value=info.longName??info.shortName;
 return info.symbol===symbol&&typeof value==='string'?value.trim().slice(0,160):symbol;
}
function startOf(point:string){return point.slice(0,10);}
function coverage(panel:LabPanel,rows:LabCompany[]):LabCoverage{
 const dates:string[]=[],covered:string[]=[],missing:string[]=[];
 let complete=true;
 for(const row of rows){
  let window:string[]=[],full=true;
  if(panel==='valuation'){
   const quote=row.ntmPe??row.publishedPe;
   if(quote)window=[startOf(quote.date)];
  }else if(panel==='expectations'){
   const data=row.consensus;
   if(data&&[data.growth,data.revision30,data.revision90,data.eps].some(finite)){
    window=[startOf(data.readAt)];
    full=[data.growth,data.revision30,data.revision90].every(finite);
   }
  }else if(panel==='earnings'){
   window=row.earnings.map(item=>item.date);
   full=row.earnings.some(item=>item.surprise!==null&&item.reaction5!==null);
  }else if(panel==='risk'){
   if(row.risk?.observations)window=[row.risk.from,row.risk.through];
  }else if(row.history?.points.length){
   window=row.history.points.filter(point=>point.multiple!==null).map(point=>point.date);
   full=window.length>=2;
  }
  if(window.length){
   covered.push(row.symbol);dates.push(...window);
  }else missing.push(row.symbol);
  complete&&=full;
 }
 dates.sort();
 return {status:!covered.length?'unavailable':missing.length||!complete?'partial':'ready',covered,missing,from:dates[0]??null,through:dates.at(-1)??null};
}

async function financialEvents(symbol:string,from:string,to:string,key:string):Promise<unknown[]>{
 if(!key)return [];
 return cached('lab-finnhub-earnings:'+symbol+':'+from+':'+to,6*3600000,async()=>{
  try{
   const url='https://finnhub.io/api/v1/calendar/earnings?'+new URLSearchParams({symbol,from,to});
   const result=await fetch(url,{headers:{'X-Finnhub-Token':key},redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!result.ok){await result.body?.cancel();return [];}
   const payload=await result.json(),events=payload?.earningsCalendar;
   return Array.isArray(events)?events.slice(0,40):[];
  }catch{return [];}
 });
}
async function inBatches<T,R>(items:T[],batch:number,execute:(item:T)=>Promise<R>):Promise<R[]>{
 const rows:R[]=[];
 for(let index=0;index<items.length;index+=batch)rows.push(...await Promise.all(items.slice(index,index+batch).map(execute)));
 return rows;
}

export async function executeLabComparison(d:LabComparisonDefinition,deps:LabComparisonDeps):Promise<LabComparison>{
 const now=(deps.now??Date.now)(),checkedAt=new Date(now).toISOString();
 const priceQuery:AnalyticsQuery={version:1,assets:d.assets,metric:'realizedVolatility',operation:'level',currency:'original',dataKind:'reported',frequency:'daily',period:{range:d.range},chart:'line',window:20};
 const {from,to}=analyticsBounds(priceQuery,now),warmup=new Date(Date.parse(from)-80*DAY).toISOString().slice(0,10);
 const wants=(panel:LabPanel)=>d.panels.includes(panel);
 const needSummary=wants('valuation')||wants('expectations')||wants('earnings');
 const modules=['quoteType','financialData',...(wants('valuation')?['price','summaryDetail','defaultKeyStatistics']:[]),...(wants('expectations')?['earningsTrend']:[]),...(wants('earnings')?['earningsHistory']:[])].join(',');
 const priceCache=new Map<string,Promise<AnalyticsPriceInput|null>>();
 const prices=(symbol:string)=>{
  if(!priceCache.has(symbol))priceCache.set(symbol,(deps.prices??analyticsPrices)(symbol,warmup,to).catch(()=>null));
  return priceCache.get(symbol)!;
 };
 const pit=labPITSettings(deps.env);
 const historyPromise=pit.display&&pit.provider&&(wants('history')||wants('valuation'))
  ?deps.rpc('beta_lab_consensus_history',{op:'read',payload:{provider:pit.provider,symbols:d.assets,from,to}}).then(rows=>valuationHistories(rows,pit.provider!,from,to,now)).catch(()=>new Map())
  :Promise.resolve(new Map());
 const reference=wants('earnings')?prices(d.reference):Promise.resolve(null);
 const riskPromise=wants('risk')?executeAnalytics(priceQuery,{now,prices}).catch(()=>null):Promise.resolve(null);
 const companies=await inBatches(d.assets,4,async(symbol):Promise<LabCompany>=>{
  const snapshot=needSummary&&deps.summary?await cached('lab-comparison-summary-v2:'+symbol+':'+modules,300000,async()=>({summary:await deps.summary!(symbol,modules).catch(()=>null),readAt:checkedAt})):null;
  const summary=snapshot?.summary??null;
  const published=wants('valuation')&&summary?analyticsValuationFromSummary(symbol,summary,now):null;
  const observed=published?.values.forwardPeCurrent;
  const primary=wants('expectations')?consensusFor(symbol,summary,snapshot?.readAt??checkedAt,now):null;
  const raw=wants('earnings')||wants('expectations')&&!primary?await (deps.fundamentals??eodhdFundamentalRaw)(symbol).catch(()=>null):null;
  const direct=raw&&wants('expectations')?eodConsensusSummary(symbol,raw):null;
  const consensus=wants('expectations')?primary??consensusFor(symbol,direct,checkedAt,now):null;
  const [risk,history]=await Promise.all([riskPromise,historyPromise]);
  const stored=history.get(symbol)??null;
  const stockHistory=stored?{...stored,exportAllowed:stored.exportAllowed&&pit.exportAllowed,source:{...stored.source,exportAllowed:stored.exportAllowed&&pit.exportAllowed}}:null,newest=stockHistory?.points.at(-1);
  const series=risk?.series.find(item=>item.symbol===symbol),riskSource=risk?.sources.find(source=>series?.sourceIds.includes(source.id));
  const observations=series?.points.filter(point=>finite(point.value))??[];
  const riskResult=observations.length&&riskSource?{from:observations[0].date,through:observations.at(-1)!.date,window:20,observations:observations.length,source:{label:riskSource.name,url:riskSource.url,exportAllowed:riskSource.exportAllowed},points:series!.points.map(({date,value})=>({date,value}))}:null;
  let earnings:LabCompany['earnings']=[];
  if(wants('earnings')){
   const activePrices=await prices(symbol),benchmark=await reference;
   let events=await (deps.events??((asset,start,end)=>financialEvents(asset,start,end,deps.env('FINNHUB_API_KEY')||deps.env('Finhub')||deps.env('FINNHUB_KEY'))))(symbol,from,to).catch(()=>[]);
   if(!deps.events&&!earningsReleases(symbol,raw,events,to).length){
    const key=deps.env('ALPHA_VANTAGE_API_KEY')||deps.env('ALPHAVANTAGE_API_KEY')||deps.env('alphavantage');
    const supplemental=await alphaVantageLabEarnings(symbol,key,now);
    if(supplemental.length)events=[...events,...supplemental];
   }
   earnings=comparisonEarnings(symbol,raw,summary,events,activePrices,benchmark,from,now);
  }
  return {
   symbol,name:named(summary??direct,symbol),
   publishedPe:finite(observed)&&published?.quoteAt?{multiple:observed,kind:'published',date:published.quoteAt,source:{label:published.source.name,url:published.source.url,exportAllowed:published.source.exportAllowed}}:null,
   ntmPe:newest?.multiple!=null&&Date.parse(newest.closeAt)>=now-7*DAY?{multiple:newest.multiple,kind:'ntm',date:newest.closeAt,epsAvailableAt:newest.availableAt,source:stockHistory.source}:null,
   consensus,earnings,risk:riskResult,history:wants('history')?stockHistory:null,
  };
 });
 return {definition:d,checkedAt,companies,coverage:Object.fromEntries(d.panels.map(panel=>[panel,coverage(panel,companies)]))};
}

export async function handleLabComparison(body:Row,uid:string,deps:LabComparisonDeps):Promise<Response|null>{
 if(!labComparisonClass(body))return null;
 if(!uuid(uid))throw new LabComparisonError('Inicia sesión para usar MensorLab.',401);
 const call=(op:string,payload:Row={})=>deps.rpc('beta_lab_comparison_store',{op,uid,payload});
 try{
  if(body.accountAction==='labCompare')return Response.json(await executeLabComparison(validateLabComparison(body.definition)!,deps));
  if(body.accountAction==='labCompareList')return Response.json({items:await call('list') as LabSavedComparison[]});
  if(body.accountAction==='labCompareDelete'){
   await call('delete',{id:body.id,revision:body.revision});return Response.json({ok:true});
  }
  const item=await call('save',{definition:validateLabComparison(body.definition)!,name:(body.name as string).trim(),...(body.id?{id:body.id,revision:body.revision}:{requestId:body.requestId})});
  return Response.json(item);
 }catch(error){
  if(error instanceof LabComparisonError)throw error;
  const message=error instanceof Error?error.message:'';
  if(message.includes('LAB_COMPARE_CONFLICT'))throw new LabComparisonError('La comparativa cambió en otra sesión. Ábrela de nuevo.',409);
  if(message.includes('LAB_COMPARE_NOT_FOUND'))throw new LabComparisonError('No se encontró esa comparativa.',404);
  if(message.includes('LAB_COMPARE_LIMIT'))throw new LabComparisonError('Has alcanzado el límite de proyectos guardados de MensorLab.',409);
  throw new LabComparisonError('No se pudo completar la comparativa. Inténtalo de nuevo.',503);
 }
}
