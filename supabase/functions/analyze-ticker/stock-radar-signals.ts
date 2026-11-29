
import {risk,stdev} from './market-analytics.ts';
import type {StockRadarHistory} from './stock-research-radar.ts';

export type RadarRelative={value:number;from:string;to:string;returns:number};
export type RadarScore={
 value:number|null;quality:number;strength:number|null;risk:number|null;
};
const DAY=86400000;
const scale=(value:number,min:number,max:number)=>Math.max(0,Math.min(100,100*(value-min)/(max-min)));
const round=(value:number)=>Math.round(value);

export function radarRelative(asset:StockRadarHistory|null,reference:StockRadarHistory|null,months:1|3|6):RadarRelative|null{
 if(!asset?.points.length||!reference?.points.length||asset.currency!==reference.currency)return null;
 const last=asset.points.at(-1)!.date;
 if(last!==reference.points.at(-1)!.date)return null;
 const cutoff=new Date(last+'T12:00:00Z');
 cutoff.setUTCDate(1);
 cutoff.setUTCMonth(cutoff.getUTCMonth()-months);
 const maxDay=new Date(Date.UTC(cutoff.getUTCFullYear(),cutoff.getUTCMonth()+1,0)).getUTCDate();
 cutoff.setUTCDate(Math.min(Number(last.slice(8)),maxDay));
 const minimum=cutoff.toISOString().slice(0,10);
 const paired=new Map(reference.points.map(point=>[point.date,point.adjustedClose]));
 const rows=asset.points.filter(point=>point.date>=minimum&&paired.has(point.date));
 const minCount=months===1?15:months===3?45:100;
 const minSpan=months===1?20:months===3?70:150;
 if(rows.length<minCount||(Date.parse(last)-Date.parse(rows[0].date))/DAY<minSpan)return null;
 const first=rows[0],end=rows.at(-1)!;
 const change=end.adjustedClose/first.adjustedClose-paired.get(end.date)!/paired.get(first.date)!;
 return {value:change*100,from:first.date,to:end.date,returns:rows.length-1};
}

export function radarMarketSignals(history:StockRadarHistory){
 const last=history.points.at(-1)!;
 const recent=history.points.slice(-64),sample=recent.length===64?risk(recent.map(point=>point.adjustedClose)):null;
 const previous=history.points.slice(-21,-1),current=history.points.slice(-20);
 const cash=current.length===20&&current.every(point=>point.volume!==null)
  ?current.reduce((sum,point)=>sum+point.close*point.volume!,0)/20:null;
 const prior=previous.length===20&&previous.every(point=>point.volume!==null)?previous.reduce((sum,point)=>sum+point.volume!,0)/20:null;
 const volumeRatio=last.volume!==null&&prior!==null&&prior>0?last.volume/prior:null;
 const short=sample?.returns.slice(-20)??[];
 const long=sample?.returns.slice(-40,-20)??[];
 const latestVol=short.length===20?stdev(short):null,earlierVol=long.length===20?stdev(long):null;
 const volatilityChange=latestVol!==null&&earlierVol!==null?(latestVol-earlierVol)*Math.sqrt(252)*100:null;
 return {volatility:sample?.volatility??null,drawdown:sample?.maxDrawdown??null,from:sample?recent[0].date:null,cash,volumeRatio,volatilityChange};
}

export function radarScore(
 growth:number,margin:number,conversion:number,sector:RadarRelative|null,market:RadarRelative|null,drawdown:number|null,volatility:number|null,
):RadarScore{
 const quality=round(.4*scale(growth,0,30)+.35*scale(margin,0,25)+.25*scale(conversion,.5,1.5));
 const strength=sector&&market?round(.6*scale(sector.value,-20,20)+.4*scale(market.value,-20,20)):null;
 const riskScore=drawdown===null||volatility===null?null:round(.5*scale(drawdown,-35,0)+.5*scale(volatility,70,15));
 return {value:strength!==null&&riskScore!==null?round(.45*quality+.35*strength+.2*riskScore):null,quality,strength,risk:riskScore};
}
