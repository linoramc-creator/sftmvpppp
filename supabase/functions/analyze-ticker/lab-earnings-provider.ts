import {cached} from './panels.ts';
import {labDay,labObject} from './lab-comparison-data.ts';

type Row=Record<string,unknown>;
const DAY=86400000;
let deferredUntil=0;

export function alphaVantageEarningsRows(symbol:string,input:unknown,today:string):Row[]{
 const raw=labObject(input);
 if(raw.symbol!==symbol||!Array.isArray(raw.quarterlyEarnings))return [];
 return raw.quarterlyEarnings.slice(0,24).flatMap(value=>{
  const row=labObject(value),day=row.reportedDate,period=row.fiscalDateEnding;
  if(!labDay(day)||!labDay(period)||day>today||period>day||typeof row.reportedEPS!=='string'||!/^[-+]?\d+(?:\.\d+)?$/.test(row.reportedEPS))return [];
  return [{symbol,date:day,fiscalDateEnding:period,epsActual:row.reportedEPS,epsEstimated:row.estimatedEPS,hour:row.reportTime,currency:row.reportedCurrency,_labSource:'alphavantage'}];
 });
}

export async function alphaVantageLabEarnings(symbol:string,key:string,now:number):Promise<Row[]>{
 if(!key||!/^[A-Z][A-Z0-9]{0,9}$/.test(symbol))return [];
 return cached('lab-earnings-alpha-v1:'+symbol,12*3600000,async()=>{
  if(Date.now()<deferredUntil)return [];
  try{
   const url='https://www.alphavantage.co/query?'+new URLSearchParams({function:'EARNINGS',symbol,apikey:key});
   const response=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000)});
   if(!response.ok){
    await response.body?.cancel();
    if(response.status===429)deferredUntil=Date.now()+DAY;
    return [];
   }
   const data=labObject(await response.json());
   if(typeof data.Note==='string'||typeof data.Information==='string'){
    if(/rate|limit|quota|frequency/i.test(String(data.Note??data.Information)))deferredUntil=Date.now()+3600000;
    return [];
   }
   return alphaVantageEarningsRows(symbol,data,new Date(now).toISOString().slice(0,10));
  }catch{return [];}
 });
}
