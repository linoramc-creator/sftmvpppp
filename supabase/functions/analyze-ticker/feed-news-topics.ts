import {marketPublisher} from './market-publishers.ts';
import {newsAccess} from './news-access.ts';
import type {Article} from './panels.ts';
import {isGeopolitical,isGeopoliticalTopic} from './geopolitical-news.ts';
import {articleTime,newsKey,newsOrder} from './news-sources.ts';

export const FEED_NEWS_SECTORS={
 technology:'Tecnología',energy:'Energía',financials:'Finanzas',industrials:'Industria',
 health:'Salud',consumer:'Consumo',materials:'Materiales',realEstate:'Inmobiliario',utilities:'Servicios públicos',communication:'Comunicaciones',
} as const;
type Sector=keyof typeof FEED_NEWS_SECTORS;
export const FEED_NEWS_FILTERS={all:'Portadas',latest:'Todas',breaking:'Última hora',geo:'Geopolítica',macro:'Macro y renta fija',company:'Empresas',sector:'Sectores'} as const;
export type FeedNewsFilter=keyof typeof FEED_NEWS_FILTERS;
export type FeedNewsRegion='us'|'europe'|'international';
export type FeedNewsClass={topics:('geo'|'macro'|'company')[];sectors:Sector[];region:FeedNewsRegion;material:boolean};
export const BREAKING_WINDOW=2*3600000;

const hostOf=(article:Article)=>{try{return new URL(article.url).hostname.replace(/^www\./,'');}catch{return '';}};
const from=(host:string,domains:string[])=>domains.some(domain=>host===domain||host.endsWith('.'+domain));
const localUs=['texastribune.org','utilitydive.com','industryweek.com','federalreserve.gov'];
const localEurope=['eleconomista.es','expansion.com','cincodias.elpais.com','rtve.es','euronews.com','handelsblatt.com','tagesschau.de','ecb.europa.eu','dw.com','france24.com','bbc.co.uk','theguardian.com'];
const broadUS=['cnbc.com','wsj.com','marketwatch.com','barrons.com','investors.com'];
const normalized=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const macro=/\b(?:central banks?|inflation|inflacion|inflationserwartung|inflationsrate|consumer prices|precios al consumo|zinssatz|leitzins|interest rates?|tipos de interes|monetary policy|politica monetaria|geldpolitik|fed |fomc|ecb |bce |eurozone|eurozona|bond yields?|sovereign debt|renta fija|bonos?|bunds?|treasur(?:y|ies)|gdp|pib|payrolls?|unemployment|desempleo|jobless claims|labor market|debt auction|subasta de deuda|divisas?|currenc(?:y|ies)|dollar|dolar)\b/;
const company=/\b(?:earnings|resultados (?:trimestrales|anuales|empresariales)|quartalszahlen|profit warning|advertencia de beneficios|guidance|acquisitions?|merger|takeover|fusi[oó]n|adquisicion|adquiere|venda|fusions?|earnings forecast|revenue forecast|stock buyback|recompra de acciones|initial public offering|salida a bolsa|dividends?|dividendos?|contracts? (?:worth|awarded)|contrat[oa]s? (?:de|por) [\d])\b/;
const market=/\b(?:stock markets?|stock futures|stock price|shares of|shares (?:rise|fall|jump|slide|gain|drop|plunge)|equities|yields?|differentials?|spreads?|trades? at|markets? (?:react|close|drop|rise|rally|slide)|s&p 500|nasdaq|ibex|dax|dow jones|stoxx|acciones|bolsas?|indices bursatiles|cotiza|cotizacion|rentabilidad de los bonos|prima de riesgo|aktienmarkt|aktienkurse?|anleihe\w*|kreditmarkt)\b/;
const action=/\b(?:announc(?:es?|ed)|approv(?:es?|ed)|unveils?|reports?|cuts?|raises?|holds? steady|votes?|implements?|bans?|halts?|suspends?|strikes?|closes?|exceeds?|misses?|surpasses?|jumps?|falls?|accelerates?|slows?|annuncia|anuncia|aprueba|publica|eleva|recorta|mantiene|prohibe|suspende|cierra|alcanza|supera|cae|sube|se acelera|se modera|confirma|beschließt|beschliesst|senkt|hebt|genehmigt|kundigt)\b/;
const materialMacro=/\b(?:(?:mantiene|recorta|sube|baja|eleva) los tipos|inflation|inflacion|consumer prices|payrolls?|nonfarm|employment report|unemployment|desempleo|gdp|pib|interest rates?|tipos de interes|fomc|monetary policy|politica monetaria|rate decision|decisi[oó]n de tipos|leitzins|inflationsrate|bond yields?|treasury auction|debt auction|subasta de deuda)\b/;
const energyMaterial=/\b(?:oil output|gas output|electricity rates?|rate hike|grid capacity|supply disruption|production outage|grid reliability|pipeline (?:approval|closure)|lng exports?|oil production|refinery outage|opec|exportaciones? de (?:gas|petroleo)|suministro de (?:gas|petroleo)|seguridad energetica|corte de suministro)\b/;
const filler=/\b(?:opinion:|opinion \||opinion about|explainer:|what to know about|everything you need to know|podcast|newsletter|weekend reads|background briefing|roundup of the week|your money|look ahead|preview|will .{0,35} (?:announce|report)|agenda de (?:hoy|la semana)|que saber sobre|guia para|que debes saber)\b/;
const sectorEvent=/\b(?:drug approval|clinical hold|phase [123] (?:trial|results)|(?:fda|ema) (?:approves|clears|rejects)|(?:clinical|drug) trial (?:meets|misses|fails)|sales forecast|earnings outlook|quarterly sales|quarterly earnings|raises? (?:sales|profit) guidance|(?:stops?|halts?|suspends?) production|(?:adds?|closes?|opens?) (?:a )?(?:factory|refinery|plant)|factory orders|manufacturers.{0,25}outlook|rate hike|refinery outage|(?:fuel|oil|gas) (?:market|production|supply)|credit losses|default rates|(?:eu|ec) (?:clears|approves) (?:merger|deal)|taux directeurs|chiffre d.affaires|benefices trimestriels|offre publique d.achat|autoriza.{0,32}(?:farmaco|fusion)|ensayo fase [123]|recorta.{0,18}previsiones)\b/;
const industryEvents:Partial<Record<Sector,RegExp>>={
 financials:/\b(?:(?:credit union|bank)\b.{0,40}\b(?:to buy|buys|to acquire|acquires|to merge|merges)\b.{0,40}\b(?:bank|credit union)|(?:bank|fdic|occ|regulator)\b.{0,40}\b(?:approves? (?:the )?merger|capital requirements|loan provisions))\b/,
 realEstate:/\b(?:declares bankruptcy|files? for bankruptcy|delisted from|mortgage fraud probes?|reit\b.{0,50}\b(?:cuts? dividend|sells? (?:assets|properties)|refinances?))\b/,
 utilities:/\b(?:(?:utilities|power|utility)\b.{0,32}\b\d+(?:[.,]\d+)?% (?:cost increase|cost overrun)|court\b.{0,32}\b(?:halts?|blocks?|rejects?).{0,55}\b(?:plant|pipeline|merger))\b/,
};
const publisherFiller=/\b(?:personal finance|tax return|your retirement|my (?:husband|wife|mother|brother|sister)|my (?:portfolio|money)|is it time to buy|how should i invest|(?:podcast|newsletter|sponsored content|press release|investor deadline)|investing club|cnbc pro|lottery|(?:trade|travel) tips)\b/;
const sectors:Record<Sector,RegExp>={
 technology:/\b(?:semiconductor\w*|chips?|chipmakers?|ai chip|inteligencia artificial|artificial intelligence|software|cloud computing|data cent(?:er|re)s?|centros de datos|tecnolog\w*|halbleiter|cybersecurity)\b/,
 energy:/\b(?:oil|petroleo|crude|brent|wti|natural gas|gas natural|lng|gnl|opec|energy|energia|electricity|utilities|grid capacity|electricidad|eolico|renewables?|refiner\w*|erdol|energiekosten)\b/,
 financials:/\b(?:banking|investment banks?|commercial banks?|banca|bancos? comerciales?|banks? (?:earnings|shares|profits|stocks)|insurers?|aseguradoras?|fintech|banco (?:santander|bbva|sabadell)|asset managers?|private credit|credito privado)\b/,
 industrials:/\b(?:industrials?|industria manufacturera|manufacturing|aerospace|defen[cs]e contracts?|aeronautica|automakers?|fabricantes de (?:vehiculos|coches)|logistics|shipping|airlines?|aerolineas?|plant expansion|shipyards?)\b/,
 health:/\b(?:healthcare|pharma\w*|biotech\w*|farmaceutic\w*|biotecnolog\w*|fda|ema approval|clinical trials?|ensayos clinicos|drug approval|health insurers?)\b/,
 consumer:/\b(?:retailers?|retail sales|ventas minoristas|consumer spending|consumo privado|consumer staples|consumer discretionary|consumo (?:basico|discrecional)|food prices|supermarkets?)\b/,
 materials:/\b(?:mining|steel|acero|copper|cobre|iron ore|mineral de hierro|semifinished metals|industrial metals|metales industriales|chemical plants|miner\w*|rare earths|tierras raras|lithium|litio)\b/,
 realEstate:/\b(?:real estate|housing market|mercado inmobiliario|reit[s]?|mortgage rates?|tipos hipotecarios|commercial property|housing starts|immobilienmarkt|immobilier)\b/,
 utilities:/\b(?:regulated utilities|power utilities|electric utilities|grid operator|grid capacity|electricity rates|servicios publicos|red electrica|redes electricas)\b/,
 communication:/\b(?:telecom\w*|communication services|mobile operators?|streaming|wireless carriers?|advertising market|publicidad digital)\b/,
};
export function classifyFeedNews(article:Article):FeedNewsClass{
 const host=hostOf(article),title=normalized(article.title),body=title+' '+normalized(article.excerpt??'');
 const publisher=marketPublisher(host),region:FeedNewsRegion=publisher?.region??(from(host,[...localUs,...broadUS])?'us':from(host,localEurope)?'europe':'international');
 const topics:FeedNewsClass['topics']=[];
 const geo=isGeopolitical(article);
 if(geo)topics.push('geo');
 if(macro.test(body)||from(host,['federalreserve.gov','ecb.europa.eu'])&&materialMacro.test(title))topics.push('macro');
 if(company.test(body))topics.push('company');
 const directPolicy=/\b(?:sanctions?|sanciones|tariffs?|aranceles|embargo|export controls?|restricciones a la exportacion|trade truce|acuerdo comercial|blockade|bloqueo portuario|ceasefire|alto el fuego)\b/;
 const industryEvent=!!(publisher&&'sector' in publisher&&industryEvents[publisher.sector]?.test(title));
 const material=!filler.test(title)&&!publisherFiller.test(title)&&(
  (action.test(title)||/\d[\s.,]*%|\b(?:basis points?|puntos basicos|bps)\b/.test(title))&&(materialMacro.test(title)||company.test(title)||market.test(title)||energyMaterial.test(title))
  ||(sectorEvent.test(title)||industryEvent)&&(!isGeopoliticalTopic(article)||geo)
  ||geo&&directPolicy.test(title)&&action.test(title)
  ||from(host,['federalreserve.gov','ecb.europa.eu'])&&/\b(?:fomc statement|monetary policy decisions?|decisiones de politica monetaria|discount rate meetings?)\b/.test(title)
 );
  const assigned=(Object.entries(sectors) as [Sector,RegExp][]).filter(([,pattern])=>pattern.test(body)).map(([sector])=>sector);
 if(publisher&&'sector' in publisher&&!assigned.includes(publisher.sector))assigned.push(publisher.sector);
 return {topics,sectors:assigned,region,material};
}
export function marketRelevantLocal(article:Article){
 const host=hostOf(article);
 const editorial=marketPublisher(host);
 if(!editorial&&!from(host,[...localUs,...localEurope]))return true;
 if(isGeopoliticalTopic(article))return isGeopolitical(article);
 const title=normalized(article.title),body=title+' '+normalized(article.excerpt??'');
 const actual=!filler.test(title)&&!publisherFiller.test(title)&&(classifyFeedNews(article).material||market.test(title)||company.test(title)||
  (energyMaterial.test(title)||materialMacro.test(title))&&(action.test(body)||market.test(body))||sectorEvent.test(title)||!!editorial&&'sector' in editorial&&(company.test(body)||market.test(body)||sectorEvent.test(body)));
 return actual;
}
export function isFeedBreaking(article:Article,now:number){
 const stamp=typeof article.publishedAt==='string'&&/T\d{2}:\d{2}/.test(article.publishedAt)?Date.parse(article.publishedAt):NaN;
 return Number.isFinite(stamp)&&stamp<=now&&now-stamp<=BREAKING_WINDOW&&Boolean((article.classification??classifyFeedNews(article)).material);
}
/** Keep the main editorial selection intact and reserve room for material
 * regional stories and sector categories when the published feed covers them. */
export function buildNewsDesk(main:Article[],geo:Article[],candidates:Article[],limit=78,now=Date.now()){
 const result=new Map<string,Article>();
 const add=(article:Article)=>{
  if(result.size>=limit)return;
  const key=newsKey(article.url);
  if(!result.has(key))result.set(key,{...article,classification:article.classification??classifyFeedNews(article)});
 };
 [...main,...geo].forEach(add);
 const pool=candidates.filter(article=>Number.isFinite(articleTime(article))&&articleTime(article)>=now-3*86400000&&articleTime(article)<=now+60000&&marketRelevantLocal(article)&&(!isGeopoliticalTopic(article)||isGeopolitical(article)))
   .map(article=>({...article,classification:classifyFeedNews(article)}))
   .filter(article=>article.classification.topics.length>0||article.classification.material||market.test(normalized(article.title))||article.classification.sectors.length>0)
   .sort(newsOrder);
 pool.filter(article=>isFeedBreaking(article,now)).slice(0,6).forEach(add);
 for(const region of ['us','europe'] as const)pool.filter(article=>article.classification.region===region&&(marketPublisher(hostOf(article))?.region===region||from(hostOf(article),region==='us'?localUs:localEurope))).slice(0,8).forEach(add);
 for(const key of Object.keys(FEED_NEWS_SECTORS) as Sector[])pool.filter(article=>article.classification.sectors.includes(key)).slice(0,5).forEach(add);
 diverseFeedNews(pool,limit,10).forEach(add);
 const titles=new Set<string>();
 const deduplicated=[...result.values()].filter(article=>{
  const key=normalized(article.title).replace(/[^\p{L}\p{N}]/gu,'');
  if(titles.has(key))return false;
  titles.add(key);return true;
 }).sort(newsOrder);
 return withOpenCoverage(deduplicated);
}


/** Screen the homepage and desk for publisher concentration and access.
 * Subscriber stories can be selected in the same ranking up to one quarter. */
function withOpenCoverage(rows:Article[]){
 const open=rows.filter(row=>newsAccess(row.url)==='likely-open').length;
 const allowed=Math.floor(open/3);
 let restricted=0;
 return rows.filter(row=>newsAccess(row.url)==='likely-open'||restricted++<allowed);
}

export function diverseFeedNews(items:Article[],limit:number,perPublisher=3):Article[]{
 const counts=new Map<string,number>(),seen=new Set<string>(),out:Article[]=[];
 let restricted=0;
 const budget=Math.floor(limit/4);
 const fill=(cap:number)=>{
  for(const item of items){
   if(out.length>=limit)break;
   const key=newsKey(item.url),host=hostOf(item),group=marketPublisher(host)?.host??(from(host,['cnbc.com'])?'cnbc.com':host);
   if(!group||seen.has(key)||(counts.get(group)??0)>=cap)continue;
   const paid=newsAccess(item.url)!=='likely-open';
   if(paid&&restricted>=budget)continue;
   restricted+=Number(paid);seen.add(key);counts.set(group,(counts.get(group)??0)+1);out.push(item);
  }
 };
 fill(perPublisher);
 if(out.length<limit)fill(limit);
 return withOpenCoverage(out);
}

export function selectFeedNews(
 articles:Article[],filter:FeedNewsFilter,region:''|FeedNewsRegion,sector:''|Sector,search:string,now:number,
){
 const phrase=normalized(search.trim());
 return articles.filter(article=>{
  const classified=article.classification??classifyFeedNews(article);
  if(region&&region!==classified.region||sector&&!classified.sectors.includes(sector))return false;
  if(phrase&&!normalized(article.title+' '+(article.excerpt??'')+' '+article.source).includes(phrase))return false;
  if(filter==='breaking')return isFeedBreaking(article,now);
  if(filter==='sector')return classified.sectors.length>0;
  if(filter==='all'||filter==='latest')return true;
  return classified.topics.includes(filter);
 });
}
