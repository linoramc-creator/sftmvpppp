import {decodeNewsText} from './news-sources.ts';
import {SECTOR_RATINGS,TREND_SECTORS,type SectorFlows,type SectorProxy,type SectorRating,type SectorViews} from './sector-trends-types.ts';

export const FLOW_REPORTS=[
 'https://www.ssga.com/us/en/institutional/insights/a-shot-of-volatility',
 'https://www.ssga.com/us/en/individual/insights/fall-back-and-look-forward',
];
export const SCHWAB_SECTOR_REPORT='https://www.schwab.com/learn/story/stock-sector-outlook';
const DAY=86400000;
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const datePattern='('+MONTHS.join('|')+')\\s+(\\d{1,2}),\\s+(20\\d{2})';
const norm=(value:string)=>decodeNewsText(value).replace(/[–—−]/g,'-').toLowerCase();
const text=(value:string)=>decodeNewsText(value).replace(/[\p{Cf}\p{Cc}]/gu,'');
const asOf=(match:RegExpMatchArray|RegExpExecArray|null,now:number,maxAge:number)=>{
 if(!match)return null;
 const timestamp=Date.parse(match[0].replace(/^as of\s+/i,'')+' UTC');
 return Number.isFinite(timestamp)&&timestamp<=now&&now-timestamp<=maxAge*DAY?new Date(timestamp).toISOString().slice(0,10):null;
};
const number=(input:string|undefined)=>{
 if(!input)return null;
 const value=input.replace(/&minus;/g,'-').replace(/[−–]/g,'-').replace(/[, $]/g,'');
 const signed=value.replace(/^\((\d+(?:\.\d+)?)\)$/,'-$1');
 return /^-?\d+(?:\.\d+)?$/.test(signed)&&Math.abs(Number(signed))<1e7?Number(signed):null;
};
function sectorLabel(label:string):SectorProxy|undefined{
 return TREND_SECTORS.find(row=>row.labels.some(current=>norm(current)===norm(label.trim())))?.symbol;
}
export function stateStreetReportUrl(value:string):string|null{
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&url.hostname==='www.ssga.com'&&!url.port&&!url.username&&!url.password
   &&/^\/us\/en\/(?:individual|institutional|intermediary)\/insights\/[a-z0-9-]+\/?$/.test(url.pathname)?url.origin+url.pathname:null;
 }catch{return null;}
}

/** Verify label, currency, reporting period and sector vocabulary before
 * accepting numbers. Geography and broad asset-flow tables are ignored. */
export function sectorFlowReport(html:string,url:string,now=Date.now()):SectorFlows|null{
 const sourceUrl=stateStreetReportUrl(url);
 if(!sourceUrl)return null;
 const limited=html.slice(0,650000),headline=text(limited.match(/<h1\b[^>]*>([\s\S]{1,850}?)<\/h1>/i)?.[1]??'');
 for(const table of limited.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)){
  const start=table.index??0;
  if(!/\bsector flows\b/i.test(text(limited.slice(Math.max(start-850,0),start))))continue;
  const rows=[...table[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row=>[...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell=>text(cell[1])));
  const header=rows.find(row=>/\b(?:in )?millions\s*\(\$\)/i.test(row[0]??''));
  if(!header)continue;
  const monthly=header.findIndex(value=>MONTHS.some(month=>norm(value)===month.toLowerCase()));
  const trailing=header.findIndex(value=>/^trailing\s*3[- ]month(?:s)?$/i.test(norm(value)));
  if(monthly<1||trailing<1)continue;
  const caption=text(limited.slice(start+table[0].length,start+table[0].length+2900));
  const ending=asOf(caption.match(new RegExp('\\bas of\\s+'+datePattern,'i')),now,100);
  if(!ending||MONTHS[Number(ending.slice(5,7))-1].toLowerCase()!==norm(header[monthly]))continue;
  const values:SectorFlows['values']={},duplicates=new Set<SectorProxy>();
  for(const row of rows){
   const symbol=sectorLabel(row[0]??'');
   if(!symbol||duplicates.has(symbol))continue;
   if(values[symbol]){delete values[symbol];duplicates.add(symbol);continue;}
   const oneMonth=number(row[monthly]),threeMonths=number(row[trailing]);
   if(oneMonth!==null||threeMonths!==null)values[symbol]={oneMonth,threeMonths};
  }
  if(Object.keys(values).length>=6)return {source:{name:'State Street Investment Management · flujos de ETF',url:sourceUrl,asOf:ending},title:headline||'Flujos mensuales de ETF',values};
 }
 return null;
}

export function schwabSectorViews(html:string,now=Date.now()):SectorViews|null{
 const limited=html.slice(0,1300000);
 const title=/<h1\b[^>]*>[\s\S]{0,300}?Monthly Stock Sector Outlook[\s\S]{0,300}?<\/h1>/i.exec(limited);
 if(!title)return null;
 const author=text(limited.slice(title.index+title[0].length,title.index+title[0].length+4500));
 const date=author.match(new RegExp(datePattern+'(?=\\s*.{0,14}Schwab Center for Financial Research)','i'));
 const published=asOf(date,now,65);
 if(!published)return null;
 const values:SectorViews['values']={};
 for(const heading of limited.matchAll(/<h[23]\b[^>]*>([\s\S]{1,450}?)<\/h[23]>/gi)){
  const match=/^(.+?) sector\s*\(\s*rating:\s*([a-z ]+)\s*\)$/i.exec(text(heading[1]));
  const symbol=match&&sectorLabel(match[1]),rating=match&&norm(match[2]) as SectorRating;
  if(symbol&&rating&&Object.hasOwn(SECTOR_RATINGS,rating))values[symbol]=rating;
 }
 return Object.keys(values).length>=6?{source:{name:'Schwab Center for Financial Research',url:SCHWAB_SECTOR_REPORT,asOf:published},values}:null;
}
