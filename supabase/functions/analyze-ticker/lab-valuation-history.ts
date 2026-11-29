import {labCurrency,labDay,labObject} from './lab-comparison-data.ts';
import {labTickerOk,normalizeLabTicker,type LabHistory,type LabPITProvider,type LabSource,type LabValuationObservation} from './lab-comparison-types.ts';

const sources:Record<LabPITProvider,LabSource>={
 factset:{label:'FactSet · consenso point-in-time',url:'https://www.factset.com/marketplace/catalog/product/factset-estimates-pointintime'},
 lseg:{label:'LSEG I/B/E/S · consenso point-in-time',url:'https://www.lseg.com/en/data-catalogue/company-data/ibes-estimates'},
 licensed:{label:'Consenso NTM autorizado',url:''},
};
const DAY=86400000;
const safeInstant=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&labDay(value.slice(0,10))&&Number.isFinite(Date.parse(value));
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
export function labProvider(value:unknown):LabPITProvider|null{
 return typeof value==='string'&&Object.hasOwn(sources,value)?value as LabPITProvider:null;
}

function normalizePoint(value:unknown,provider:LabPITProvider,exportAllowed:boolean,now:number):LabValuationObservation|null{
 const row=labObject(value),{symbol,session,closeAt,availableAt,close,eps,shareBasis,basis}=row;
 const currency=labCurrency(row.currency);
 if(!labTickerOk(symbol)||!labDay(session)||!safeInstant(closeAt)||!safeInstant(availableAt)||Date.parse(closeAt)>now||Date.parse(availableAt)>Date.parse(closeAt)||Math.abs(Date.parse(session)-Date.parse(closeAt))>=DAY||!finite(close)||close<=0||!finite(eps)||!currency||typeof shareBasis!=='string'||!/^[A-Za-z0-9_.:-]{1,64}$/.test(shareBasis)||basis!=='adjusted'&&basis!=='reported')return null;
 return {symbol:normalizeLabTicker(symbol),session,closeAt:new Date(closeAt).toISOString(),availableAt:new Date(availableAt).toISOString(),close,eps,currency,shareBasis,basis,provider,exportAllowed};
}

/** Uploads are validated as licensed provider exports, not as quotes supplied
 * by a browser or inferred by the model. Conflicting same-session rows fail. */
export function valuationImport(input:unknown,provider:LabPITProvider,exportAllowed:boolean,now=Date.now()):LabValuationObservation[]{
 const file=labObject(input);
 if(file.version!==1||file.provider!==provider||file.horizon!=='NTM'||!Array.isArray(file.observations)||file.observations.length<1||file.observations.length>6000)throw new Error('LAB_PIT_FORMAT');
 const seen=new Map<string,LabValuationObservation>();
 for(const item of file.observations){
  const row=labObject(item);
  if(row.currency!==row.epsCurrency||row.shareBasis!==row.epsShareBasis)throw new Error('LAB_PIT_BASIS');
  const point=normalizePoint(row,provider,exportAllowed,now);
  if(!point)throw new Error('LAB_PIT_OBSERVATION');
  const key=point.symbol+':'+point.session,previous=seen.get(key);
  if(previous&&JSON.stringify(previous)!==JSON.stringify(point))throw new Error('LAB_PIT_DUPLICATE');
  seen.set(key,point);
 }
 return [...seen.values()];
}

export function valuationHistories(input:unknown,provider:LabPITProvider,from:string,through:string,now=Date.now()):Map<string,LabHistory>{
 const grouped=new Map<string,LabValuationObservation[]>();
 for(const item of Array.isArray(input)?input.slice(0,6000):[]){
  const row=labObject(item);
  if(row.provider!==provider)continue;
  const point=normalizePoint(row,provider,row.exportAllowed===true,now);
  if(!point||point.session<from||point.session>through)continue;
  const list=grouped.get(point.symbol)??[];
  list.push(point);grouped.set(point.symbol,list);
 }
 const result=new Map<string,LabHistory>();
 for(const [symbol,observations] of grouped){
  const rows=[...new Map(observations.map(point=>[point.session,point])).values()].sort((a,b)=>a.session.localeCompare(b.session));
  const end=rows.at(-1)!;
  // Break a history at the last change of currency, per-share scale or EPS
  // definition. Grouping all identical rows could bridge two incompatible runs.
  const breakpoint=rows.findLastIndex(point=>point.basis!==end.basis||point.currency!==end.currency||point.shareBasis!==end.shareBasis);
  const compatible=rows.slice(breakpoint+1),start=compatible[0];
  const price=100*Math.log(end.close/start.close),eps=start.eps>0&&end.eps>0?-100*Math.log(end.eps/start.eps):null;
  result.set(symbol,{provider,source:sources[provider],exportAllowed:compatible.every(point=>point.exportAllowed),points:compatible.map(point=>({date:point.session,close:point.close,eps:point.eps,currency:point.currency,availableAt:point.availableAt,closeAt:point.closeAt,multiple:point.eps>0&&Number.isFinite(point.close/point.eps)?point.close/point.eps:null})),drivers:compatible.length>=2&&eps!==null?{from:start.session,to:end.session,price,eps,multiple:price+eps}:null});
 }
 return result;
}
export function labPITSettings(env:(key:string)=>string){
 const provider=labProvider(env('MENSORLAB_PIT_PROVIDER'));
 return {provider,store:env('MENSORLAB_PIT_STORAGE_ALLOWED')==='1',display:env('MENSORLAB_PIT_DISPLAY_ALLOWED')==='1',exportAllowed:env('MENSORLAB_PIT_EXPORT_ALLOWED')==='1'};
}
