import {SECTOR_SAMPLE_DATE} from './sector-stock-sample.ts';
import {cached} from './panels.ts';
import {stdev} from './market-analytics.ts';
import {relativeHistory,type History} from './relative-comparison.ts';
import {readRelativeCache,writeRelativeCache} from './relative-cache.ts';
import {FLOW_REPORTS,SCHWAB_SECTOR_REPORT,schwabSectorViews,sectorFlowReport,stateStreetReportUrl} from './sector-trends-evidence.ts';
import {sectorInstitutionalFilings,TRACKED_MANAGERS} from './sector-trends-institutions.ts';
import {TREND_SECTORS,type SectorFlows,type SectorPriceTrack,type SectorTrends,type SectorViews} from './sector-trends-types.ts';

const DAY=86400000;
const MONTHLY_K='sector-trends-flow-v1',RATINGS_K='sector-trends-views-v1';
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const positive=(value:unknown):value is number=>finite(value)&&value>0;
type MarketRow={date:string;adjusted:number;raw:number|null;volume:number|null};
function closedHistory(input:History|null,symbol:string,now:number):MarketRow[]{
 if(input?.symbol!==symbol||input.kind!=='etf'||input.currency!=='USD')return [];
 const prior=new Map<string,MarketRow>(),today=new Date(now).toISOString().slice(0,10);
 input.dates.slice(-300).forEach((date,index)=>{
  const offset=input.dates.length<=300?0:input.dates.length-300,at=offset+index;
  const adjusted=input.closes[at],raw=input.raw[at],volume=input.volumes[at];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today||!Number.isFinite(Date.parse(date))||!positive(adjusted))return;
  prior.set(date,{date,adjusted,raw:positive(raw)?raw:null,volume:finite(volume)&&volume>=0?volume:null});
 });
 const rows=[...prior.values()].sort((a,b)=>a.date.localeCompare(b.date));
 return rows.length&&Date.parse(rows.at(-1)!.date)>=now-8*DAY?rows:[];
}
const change=(rows:MarketRow[],sessions:number)=>rows.length>sessions?(rows.at(-1)!.adjusted/rows[rows.length-1-sessions].adjusted-1)*100:null;

export function sectorPriceTrack(symbol:string,asset:History|null,benchmark:History|null,now=Date.now()):SectorPriceTrack|null{
 const rows=closedHistory(asset,symbol,now);
 if(rows.length<2)return null;
 const effective=rows.at(-1)!.date,reference=closedHistory(benchmark,'SPY',now),referenceDates=new Map(reference.map(row=>[row.date,row]));
 const coincident=rows.filter(row=>referenceDates.has(row.date)),tail=rows.slice(-21);
 const returns=tail.slice(1).map((row,index)=>row.adjusted/tail[index].adjusted-1);
 const relative=(sessions:number)=>{
  if(coincident.length<=sessions)return null;
  const end=coincident.at(-1)!,start=coincident[coincident.length-1-sessions];
  if(end.date!==effective||end.date!==reference.at(-1)?.date)return null;
  const refStart=referenceDates.get(start.date)!,refEnd=referenceDates.get(end.date)!;
  // Require identical closing sessions across the window, not a series
  // stitched through gaps that make the labelled window a different horizon.
  const path=coincident.slice(-sessions-1).map(row=>row.date).join();
  if(rows.slice(-sessions-1).map(row=>row.date).join()!==path||reference.slice(-sessions-1).map(row=>row.date).join()!==path)return null;
  return (end.adjusted/start.adjusted-refEnd.adjusted/refStart.adjusted)*100;
 };
 const period=rows.slice(-64);let high=period[0].adjusted,drawdown=0;
 for(const row of period){high=Math.max(high,row.adjusted);drawdown=Math.min(drawdown,(row.adjusted/high-1)*100);}
 const volume=rows.slice(-20),spread=coincident.slice(-64),start=spread[0],deviation=returns.length===20?stdev(returns):null;
 return {
  asOf:effective,return20:change(rows,20),return63:change(rows,63),relative20:relative(20),relative63:relative(63),
  volatility20:deviation!==null?deviation*Math.sqrt(252)*100:null,
  turnover20:volume.length===20&&volume.every(row=>row.raw!==null&&row.volume!==null)?volume.reduce((sum,row)=>sum+row.raw!*row.volume!,0)/20:null,
  drawdown63:period.length===64?drawdown:null,observations:coincident.length,
  points:spread.length>=2?spread.map(row=>({date:row.date,value:(row.adjusted/start.adjusted)/(referenceDates.get(row.date)!.adjusted/referenceDates.get(start.date)!.adjusted)*100})):[],
 };
}

async function publicHtml(url:string,limit:number):Promise<string>{
 try{
  const response=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (compatible; MarketResearch/1.0)',Accept:'text/html'},redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!response.ok||!response.headers.get('content-type')?.includes('text/html')){await response.body?.cancel();return '';}
  const reader=response.body?.getReader();
  if(!reader)return '';
  const decoder=new TextDecoder();let size=0,html='';
  try{
   while(size<limit){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;html+=decoder.decode(chunk.value,{stream:true});}
  }finally{await reader.cancel().catch(()=>{});}
  return html.slice(0,limit);
 }catch{return '';}
}
type SectorDeps={
 key:string;configuredFlow?:string;discover?:()=>Promise<string[]>;history?:typeof relativeHistory;now?:number;
};
async function loadSectorFlows(deps:SectorDeps,now:number):Promise<SectorFlows|null>{
 return cached(MONTHLY_K,6*3600000,async()=>{
  const existing=await readRelativeCache(MONTHLY_K) as SectorFlows|null;
  if(existing?.source?.asOf&&now-Date.parse(existing.source.asOf)<100*DAY)return existing;
  const collect=async(urls:string[])=>{
   const safe=[...new Set(urls.map(stateStreetReportUrl).filter((url):url is string=>!!url))].slice(0,4);
   const results=await Promise.all(safe.map(async url=>sectorFlowReport(await publicHtml(url,650000),url,now)));
   return results.filter((item):item is SectorFlows=>item!==null).sort((a,b)=>b.source.asOf.localeCompare(a.source.asOf))[0]??null;
  };
  let report=await collect([deps.configuredFlow??'',...FLOW_REPORTS]);
  if((!report||now-Date.parse(report.source.asOf)>39*DAY)&&deps.discover){
   const discovered=await deps.discover().catch(()=>[]);
   const latest=await collect(discovered.filter(url=>!FLOW_REPORTS.includes(url)));
   if(latest&&(!report||latest.source.asOf>report.source.asOf))report=latest;
  }
  if(report)await writeRelativeCache(MONTHLY_K,report,8*3600000);
  return report;
 });
}
async function loadSectorViews(now:number):Promise<SectorViews|null>{
 return cached(RATINGS_K,6*3600000,async()=>{
  const existing=await readRelativeCache(RATINGS_K) as SectorViews|null;
  if(existing?.source?.asOf&&now-Date.parse(existing.source.asOf)<65*DAY)return existing;
  const views=schwabSectorViews(await publicHtml(SCHWAB_SECTOR_REPORT,1300000),now);
  if(views)await writeRelativeCache(RATINGS_K,views,8*3600000);
  return views;
 });
}
async function marketSeries(read:typeof relativeHistory):Promise<Map<string,History|null>>{
 const symbols=['SPY',...TREND_SECTORS.map(sector=>sector.symbol)],result=new Map<string,History|null>();
 for(let i=0;i<symbols.length;i+=4){
  await Promise.all(symbols.slice(i,i+4).map(async symbol=>result.set(symbol,await read(symbol).catch(()=>null))));
 }
 return result;
}
export async function sectorTrends(deps:SectorDeps):Promise<SectorTrends>{
 const now=deps.now??Date.now();
 return cached('sector-trends-dashboard-v2',15*60000,async()=>{
  const [flows,views,market,holdings]=await Promise.all([
   loadSectorFlows(deps,now),loadSectorViews(now),marketSeries(deps.history??relativeHistory),sectorInstitutionalFilings(deps.key,now),
  ]);
  const reference=market.get('SPY')??null;
  const rows=TREND_SECTORS.map(({symbol,name})=>({symbol,name,flow:flows?.values[symbol]??null,rating:views?.values[symbol]??null,prices:sectorPriceTrack(symbol,market.get(symbol)??null,reference,now)}));
  const recent=rows.flatMap(row=>row.prices?[row.prices.asOf]:[]).sort().at(-1);
  return {fetchedAt:new Date(now).toISOString(),rows,flows:flows?{source:flows.source,title:flows.title}:null,views:views?.source??null,
   market:recent?{asOf:recent,name:'Cierres ajustados · Yahoo Finance',url:'https://finance.yahoo.com/quote/SPY/history/',benchmark:'SPY'}:null,
   holdings,managersChecked:TRACKED_MANAGERS.length,holdingsSampleAsOf:SECTOR_SAMPLE_DATE};
 });
}
