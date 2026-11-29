import {buildEarningsReview} from './earnings-review.ts';
import {normalizeEodhdSummary} from './eodhd-fundamentals.ts';
import type {AnalyticsPriceInput} from './analytics-types.ts';
import type {LabConsensus,LabEarningsEvent,LabSource} from './lab-comparison-types.ts';

type Row=Record<string,unknown>;
const DAY=86400000;
export const labObject=(value:unknown):Row=>value&&typeof value==='object'&&!Array.isArray(value)?value as Row:{};
export const labDay=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
export const labCurrency=(value:unknown):string|null=>typeof value==='string'&&/^[A-Z]{3}$/.test(value)?value:null;
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
function number(value:unknown){
 const raw=labObject(value).raw??value;
 return finite(raw)?raw:typeof raw==='string'&&/^[-+]?\d+(?:\.\d+)?$/.test(raw.trim())&&Number.isFinite(Number(raw))?Number(raw):null;
}
function dateOf(value:unknown):string|null{
 const formatted=labObject(value).fmt??value;
 if(labDay(formatted))return formatted;
 const serial=number(value);
 return serial!==null&&serial>=1e8&&serial<1e11?new Date(serial*1000).toISOString().slice(0,10):null;
}
function difference(value:number|null,reference:number|null){
 if(value===null||reference===null||reference<=0)return null;
 const result=(value/reference-1)*100;
 return finite(result)?result:null;
}
function verifiedSummary(symbol:string,input:unknown){
 const raw=labObject(input),quoteType=labObject(raw.quoteType);
 return String(quoteType.symbol??labObject(raw.price).symbol??'').toUpperCase()===symbol&&quoteType.quoteType==='EQUITY'?raw:null;
}

export function consensusFor(symbol:string,input:unknown,readAt:string,now=Date.now()):LabConsensus|null{
 const summary=verifiedSummary(symbol,input);
 if(!summary||!Number.isFinite(Date.parse(readAt))||Date.parse(readAt)>now+60000)return null;
 const rows=labObject(summary.earningsTrend).trend;
 if(!Array.isArray(rows))return null;
 const today=new Date(now).toISOString().slice(0,10);
 const periods=rows.slice(0,60).map(labObject).flatMap(row=>{
  const date=dateOf(row.endDate);
  return date?[{row,date}]:[];
 });
 // Explicit relative fiscal period labels identify the next exercise.
 // Several different fiscal ends can have the same label in historical feeds.
 const next=periods.filter(item=>item.row.period==='+1y'&&item.date>today&&Date.parse(item.date)-now<3*366*DAY).sort((a,b)=>a.date.localeCompare(b.date))[0];
 if(!next)return null;
 const previous=periods.find(item=>item.row.period==='0y'&&Date.parse(next.date)-Date.parse(item.date)>=320*DAY&&Date.parse(next.date)-Date.parse(item.date)<=410*DAY);
 const estimate=labObject(next.row.earningsEstimate),prior=labObject(previous?.row.earningsEstimate);
 const trend=labObject(next.row.epsTrend),eod=labObject(summary.eodhd);
 const currency=labCurrency(estimate.currency)??labCurrency(eod.financialCurrency)??labCurrency(labObject(summary.financialData).financialCurrency);
 const priorCurrency=labCurrency(prior.currency)??labCurrency(eod.financialCurrency)??labCurrency(labObject(summary.financialData).financialCurrency);
 const eps=number(estimate.avg),growth=previous&&currency&&currency===priorCurrency?difference(eps,number(prior.avg)):null;
 const revision30=difference(number(trend.current),number(trend['30daysAgo']));
 const revision90=difference(number(trend.current),number(trend['90daysAgo']));
 if(eps===null&&revision30===null&&revision90===null)return null;
 const count=number(estimate.numberOfAnalysts),low=number(estimate.low),high=number(estimate.high),version=dateOf(eod.updatedAt);
 const source:LabSource=summary.eodhd?{label:'EODHD · consenso por ejercicio',url:'https://eodhd.com/financial-apis/calendar-upcoming-earnings-ipos-and-splits'}:{label:'Yahoo Finance · consenso por ejercicio',url:'https://finance.yahoo.com/quote/'+encodeURIComponent(symbol)+'/analysis/'};
 // The general EODHD dataset date is not the publication date of a revision.
 return {target:next.date,previousTarget:previous?.date??null,readAt,reportedAt:version&&version<=today?version:null,currency,eps,growth,revision30,revision90,analysts:count!==null&&Number.isInteger(count)&&count>0?count:null,low:low!==null&&high!==null&&low<=high?low:null,high:low!==null&&high!==null&&low<=high?high:null,source};
}
export function eodConsensusSummary(symbol:string,raw:unknown){
 return raw?normalizeEodhdSummary(raw,symbol):null;
}

const tradeSession=(value:unknown)=>/^(?:beforemarket|before.market.open|pre.market|bmo|before|bmh)$/i.test(String(value??''))?'before' as const:/^(?:aftermarket|after.market.close|amc|after|post-market)$/i.test(String(value??''))?'after' as const:null;
export type LabEarningsRelease={day:string;period:string|null;session:'before'|'after';source?:LabSource};

export function earningsReleases(symbol:string,raw:unknown,events:unknown[],today:string):LabEarningsRelease[]{
 const root=labObject(raw),general=labObject(root.General),eodExpected=String(general.Code??'').toUpperCase()===symbol.split('.')[0];
 const history=eodExpected?Object.values(labObject(labObject(root.Earnings).History)):[];
 const out:LabEarningsRelease[]=[];
 for(const value of history.slice(0,36)){
  const item=labObject(value),date=item.reportDate,session=tradeSession(item.beforeAfterMarket),period=item.date;
  if(labDay(date)&&date<=today&&session&&labDay(period)&&period<=date)out.push({day:date,session,period});
 }
 for(const value of events.slice(0,40)){
  const item=labObject(value),date=item.date,session=tradeSession(item.hour),period=item.fiscalDateEnding??item.fiscalDate;
  if(item.symbol===symbol&&labDay(date)&&date<=today&&session&&number(item.epsActual)!==null)out.push({day:date,session,period:labDay(period)&&period<=date?period:null,source:item._labSource==='alphavantage'?{label:'Alpha Vantage · publicación y sesión',url:'https://www.alphavantage.co/documentation/#earnings'}:{label:'Finnhub · calendario de resultados',url:'https://finnhub.io/docs/api/earnings-calendar'}});
 }
 return out;
}
export function relativeReaction(release:LabEarningsRelease,asset:AnalyticsPriceInput|null,reference:AnalyticsPriceInput|null){
 if(!asset||!reference||!asset.currency||asset.currency!==reference.currency||asset.adjustment!=='split-adjusted-price'||reference.adjustment!=='split-adjusted-price')return null;
 // Windows come from the reference session calendar. Intersecting first
 // would silently skip a missing observation for the company.
 const valid=(point:{date:string;value:number})=>labDay(point.date)&&finite(point.value)&&point.value>0;
 const benchmark=new Map(reference.points.filter(valid).map(point=>[point.date,point.value]));
 const assetCloses=new Map(asset.points.filter(valid).map(point=>[point.date,point.value]));
 const dates=[...benchmark.keys()].sort(),sessionIndex=dates.indexOf(release.day);
 if(sessionIndex<0||!assetCloses.has(release.day))return null;
 const start=release.session==='before'?sessionIndex-1:sessionIndex;
 if(start<0||!assetCloses.has(dates[start]))return null;
 const from=dates[start],observed=(offset:number)=>{
  const day=dates[start+offset];
  if(!day||!assetCloses.has(day)||dates.slice(start,start+offset+1).some(date=>!assetCloses.has(date)))return null;
  return ((assetCloses.get(day)!/assetCloses.get(from)!)-(benchmark.get(day)!/benchmark.get(from)!))*100;
 };
 const one=observed(1),five=observed(5);
 return one===null&&five===null?null:{one,five,from,through:dates[start+(five===null?1:5)]};
}

export function comparisonEarnings(symbol:string,raw:unknown,summary:unknown,events:unknown[],prices:AnalyticsPriceInput|null,reference:AnalyticsPriceInput|null,from:string,now:number):LabEarningsEvent[]{
 const verified=verifiedSummary(symbol,summary);
 const review=buildEarningsReview(symbol,{raw:labObject(raw),summary:verified,events},now);
 const today=new Date(now).toISOString().slice(0,10);
 const releases=earningsReleases(symbol,raw,events,today),sources=new Map(review.sources.map(item=>[item.id,item]));
 const seen=new Map<string,LabEarningsEvent>();
 for(const quarter of [...review.quarters].reverse()){
  const date=quarter.reportDate??quarter.period,eps=quarter.eps,source=eps.sourceIds.map(id=>sources.get(id)).find(Boolean),key=quarter.period??date;
  if(!date||date<from||date>today||!key||eps.actual===null||!source)continue;
  const matched=quarter.reportDate?releases.filter(item=>item.day===quarter.reportDate&&(!item.period||!quarter.period||item.period===quarter.period)):[];
  const event=matched.length&&new Set(matched.map(item=>item.session)).size===1?matched[0]:null;
  const reaction=event?relativeReaction(event,prices,reference):null;
  const current:LabEarningsEvent={date,period:quarter.period,dateKind:quarter.reportDate?'announcement' as const:'fiscal' as const,actual:eps.actual,estimate:eps.estimate,currency:eps.currency,surprise:eps.surprisePct,session:event?.session??null,reaction1:reaction?.one??null,reaction5:reaction?.five??null,reactionFrom:reaction?.from??null,reactionThrough:reaction?.through??null,...(reaction?{reactionSources:[event?.source??{label:'EODHD · calendario de resultados',url:'https://eodhd.com/financial-apis/calendar-upcoming-earnings-ipos-and-splits'},...[prices!.source,reference!.source].map(source=>({label:source.name,url:source.url}))]}:{}),source:{label:source.name,url:source.url}};
  const previous=seen.get(key);
  const confidence=(row:LabEarningsEvent)=>Number(row.dateKind==='announcement')*4+Number(row.session!==null)*2+Number(row.currency!==null);
  if(!previous||confidence(current)>confidence(previous))seen.set(key,current);
 }
 return [...seen.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8);
}
