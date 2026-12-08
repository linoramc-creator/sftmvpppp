import {SECTOR_STOCK_SAMPLE} from './sector-stock-sample.ts';
import {readRelativeCache,writeRelativeCache} from './relative-cache.ts';
import {cached} from './panels.ts';
import {TREND_SECTORS,type InstitutionalFiling,type SectorProxy} from './sector-trends-types.ts';

const DAY=86400000;
export const TRACKED_MANAGERS=[
 {cik:'0001350694',name:'Bridgewater Associates'},
 {cik:'0001536411',name:'Duquesne Family Office'},
 {cik:'0001067983',name:'Berkshire Hathaway'},
] as const;
type Manager=typeof TRACKED_MANAGERS[number];
type Row=Record<string,unknown>;
type Instrument={sector:SectorProxy;symbol:string};
type Period={filed:string;url:string;positions:Map<string,Instrument&{shares:number;value:number|null}>};
const endpoint='https://api.massive.com/stocks/filings/vX/13-F';
const fields='filer_cik,accession_number,form_type,filing_date,period,shares_or_principal_amount,shares_or_principal_type,market_value,put_call,cusip,filing_url,investment_discretion';
const rowOf=(value:unknown):Row=>value&&typeof value==='object'&&!Array.isArray(value)?value as Row:{};
const day=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const positive=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
const lookup=new Map<string,Instrument>();
for(const sector of TREND_SECTORS){
 lookup.set(sector.cusip,{sector:sector.symbol,symbol:sector.symbol});
 for(const [symbol,cusip] of SECTOR_STOCK_SAMPLE[sector.symbol])lookup.set(cusip,{sector:sector.symbol,symbol});
}
const filingId=(value:unknown)=>typeof value==='string'&&/^\d{10}-\d{2}-\d{6}$/.test(value)?value:null;
function link(value:unknown,manager:Manager,accession:string){
 try{
  const url=new URL(String(value)),root='/Archives/edgar/data/'+String(Number(manager.cik))+'/';
  return url.protocol==='https:'&&url.hostname==='www.sec.gov'&&!url.port&&!url.username&&!url.password&&url.pathname.startsWith(root)&&url.pathname.includes(accession)
   ?url.origin+url.pathname:'https://www.sec.gov'+root+accession.replace(/-/g,'')+'/'+accession+'-index.htm';
 }catch{return null;}
}
export function normalizeSectorFilings(manager:Manager,input:unknown[],complete:boolean,now=Date.now()):InstitutionalFiling|null{
 // A truncated request cannot distinguish an absent holding from a page that
 // was never loaded. An amended report requires reconciliation outside this sample.
 if(!complete)return null;
 const grouped=new Map<string,Map<string,Period>>(),amended=new Set<string>(),seen=new Set<string>();
 const today=new Date(now).toISOString().slice(0,10);
 for(const value of input){
  const row=rowOf(value),period=row.period,filed=row.filing_date,accession=filingId(row.accession_number);
  if(row.filer_cik!==manager.cik||!accession||!day(period)||!day(filed)||period>filed||filed>today||!/-(?:03-31|06-30|09-30|12-31)$/.test(period)||Date.parse(period)<now-320*DAY)continue;
  if(row.form_type==='13F-HR/A'){amended.add(period);continue;}
  if(row.form_type!=='13F-HR')continue;
  const url=link(row.filing_url,manager,accession);
  if(!url)continue;
  const reports=grouped.get(period)??new Map<string,Period>();
  const report=reports.get(accession)??{filed,url,positions:new Map()};
  reports.set(accession,report);grouped.set(period,reports);
  const cusip=String(row.cusip),instrument=lookup.get(cusip),shares=positive(row.shares_or_principal_amount),amount=positive(row.market_value);
  if(!instrument||shares===null||!Number.isSafeInteger(shares)||row.shares_or_principal_type!=='SH'||row.put_call!==null&&row.put_call!==undefined&&row.put_call!=='')continue;
  const rowId=[accession,cusip,shares,amount,row.investment_discretion].join(':');
  if(seen.has(rowId))continue;
  seen.add(rowId);
  const existing=report.positions.get(cusip);
  report.positions.set(cusip,{...instrument,shares:shares+(existing?.shares??0),value:!existing?amount:existing.value===null||amount===null?null:existing.value+amount});
 }
 const dates=[...grouped.keys()].sort().reverse(),asOf=dates[0];
 if(!asOf||now-Date.parse(asOf)>170*DAY||amended.has(asOf)||grouped.get(asOf)?.size!==1)return null;
 const latest=[...grouped.get(asOf)!.values()][0],prev=dates[1];
 const distance=prev?(Date.parse(asOf)-Date.parse(prev))/DAY:0;
 const prior=prev&&distance>=89&&distance<=93&&!amended.has(prev)&&grouped.get(prev)?.size===1?[...grouped.get(prev)!.values()][0]:null;
 const identifiers=new Set([...latest.positions.keys(),...(prior?.positions.keys()??[])]);
 return {manager:manager.name,asOf,previousPeriod:prior?prev:null,filedAt:latest.filed,filingUrl:latest.url,previousUrl:prior?.url??null,exposures:[...identifiers].map(cusip=>{
  const instrument=lookup.get(cusip)!;
  return {...instrument,shares:latest.positions.get(cusip)?.shares??null,previousShares:prior?.positions.get(cusip)?.shares??null,reportedValue:latest.positions.get(cusip)?.value??null};
 })};
}
export async function sectorInstitutionalFilings(key:string,now=Date.now()){
 if(!key)return [];
 const cacheKey='sector-13f-v2';
 return cached(cacheKey,8*3600000,async()=>{
  const prior=await readRelativeCache(cacheKey);if(Array.isArray(prior)&&prior.length)return prior as InstitutionalFiling[];
  const results:InstitutionalFiling[]=[];
  // A bounded sample over two report cycles. Use the existing API key and a
  // single shared run, with no paid searches or per-visitor refresh path.
  for(const manager of TRACKED_MANAGERS){
   const since=new Date(now-230*DAY).toISOString().slice(0,10);
   let url=new URL(endpoint+'?'+new URLSearchParams({filer_cik:manager.cik,'filing_date.gte':since,sort:'filing_date.desc',limit:'1000',fields}));
   const rows:unknown[]=[];let complete=false;
   for(let page=0;page<3;page++){
    try{
     const response=await fetch(url,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(5200)});
     if(!response.ok){await response.body?.cancel();break;}
     const payload=rowOf(await response.json());
     if(!Array.isArray(payload.results))break;
     rows.push(...payload.results.slice(0,1000));
     if(typeof payload.next_url!=='string'){complete=true;break;}
     const next=new URL(payload.next_url);
     const cursor=next.searchParams.get('cursor');
     if(next.origin!==url.origin||next.pathname!==url.pathname||!cursor||cursor.length>1000)break;
     url=new URL(endpoint+'?'+new URLSearchParams({cursor}));
    }catch{break;}
   }
   const filing=normalizeSectorFilings(manager,rows,complete,now);
   if(filing)results.push(filing);
  }
  if(results.length)await writeRelativeCache(cacheKey,results,8*3600000);
  return results;
 });
}
