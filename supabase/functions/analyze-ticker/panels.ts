import {feedSessionQuote,type SessionQuote} from './feed-quotes.ts';
import {defaultFeedPreferences,FEED_GROUP_LABELS,feedPreferenceLabel,feedPreferencesKey,type FeedPreferences} from './feed-preferences.ts';
import {ironReferenceQuote} from './iron-reference.ts';
import {geopoliticalNews,isGeopolitical,isGeopoliticalTopic} from './geopolitical-news.ts';
import {NEWS_DOMAINS,SPANISH_NEWS_DOMAINS,publisherNews,tickerPublisherNews,articleTime,newsKey,newsOrder,fundNewsPattern} from './news-sources.ts';
import {expandNewsSubject,companyNewsPattern,sectorNewsTag} from './news-topics.ts';
import { balanceAccess, type NewsAccess } from './news-access.ts';
import { massiveNews, sectorMassiveNews } from './massive-news.ts';
import { articleCover, photoUrl, publisherUrl } from './news-covers.ts';
import { buildOpinions, editBusiness, recentPartnerships, type OpinionsPanel, type BusinessSummary, type Partnership } from "./editorial.ts";
import { researchBusiness } from './business-research.ts';
import { tavilyJson,tavilyLimited } from './tavily-client.ts';
import { groundedNews } from './grounded-news.ts';
import { treasury, earnings, type TreasuryPoint, type EarningsEvent } from './feed-extras.ts';
import { summarizeNews } from './news-summary-ai.ts';
import {eodhdNews} from './eodhd-news.ts';
import {marketJson} from './eodhd-market-fetch.ts';
import {buildNewsDesk,classifyFeedNews,diverseFeedNews,marketRelevantLocal,type FeedNewsClass} from './feed-news-topics.ts';
export type { OpinionsPanel } from "./editorial.ts";
// On-demand panels with bounded per-isolate cache and request coalescing.
type Row = Record<string, any>;
export type Point = { date: string; value: number };
export type Article = { title: string; url: string; source: string; date: string; excerpt?: string; image?: string; publishedAt?: string; access?: NewsAccess; keyPoints?: string[]; companyAnnouncement?:boolean; classification?:FeedNewsClass };
export type Series = { id: string; label: string; unit: string; source: string; points: Point[] };
export type BondFund = { symbol: string; label: string; price: number | null; change: number | null; date: string | null; currency: string; points: Point[]; distributionYield: number | null; expenseRatio: number | null; assets: number | null };
export type BondsPanel = { fetchedAt: string; series: Series[]; etfs: BondFund[] };
export type Holder = { name: string; shares: number | null; value: number | null; pct: number | null; date: string | null; source: string; url: string };
export type InstitutionalPanel = { fetchedAt: string; holders: Holder[]; institutionalPct: number | null; documents: Article[]; sources: string[] };
export type SegmentPeriod = { date: string; currency: string; period?: 'annual' | 'quarterly'; documentUrl?: string; segments: { name: string; value: number }[] };
export type Channel = { name: string; evidence: string; url: string };
export type BusinessPanel = { fetchedAt: string; description: string; products: SegmentPeriod[]; geography: SegmentPeriod[]; productDisclosure: string; geographyDisclosure: string; channels: Channel[]; documents: Article[]; source: string; summary: BusinessSummary | null; partnerships: Partnership[] };
export type NewsPanel = { fetchedAt: string; articles: Article[]; sectorArticles?: Article[]; sectorName?: string; articleWindowDays?:14|30;sectorWindowDays?:14|30 };
export type FeedQuote = SessionQuote;
export type FeedGroup = { label: string; items: FeedQuote[] };
export type FeedEvent = { date: string; title: string; impact: string };
export type MarketFeed = { fetchedAt: string; groups: FeedGroup[]; headlines: Article[]; geopolitics:Article[]; newsDesk?:Article[]; treasury:TreasuryPoint[]; earnings:EarningsEvent[];watchlist?:FeedQuote[] };
type Env = { MASSIVE_API_KEY?: string; FMP_KEY: string; FRED_KEY: string; TAVILY_KEY: string; FINNHUB_KEY: string; GEMINI_API_KEY?: string };
type Dependencies = { summary: (ticker: string, modules: string) => Promise<Row | null> };
const cache = new Map<string, { expires: number; value: unknown }>();
const pending = new Map<string, Promise<unknown>>();
export async function cached<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  if (pending.has(key)) return pending.get(key) as Promise<T>;
  const promise = fn().then(value => {
    if (cache.size >= 150) cache.delete(cache.keys().next().value!);
    const incomplete = value === null || (key.startsWith('business:') && (!(value as any)?.products?.length || !(value as any)?.geography?.length)) || (key.startsWith('news:') && !(value as any)?.articles?.length) || (key.startsWith('feed:') && !(value as any)?.headlines?.length) || (key.startsWith('bonds-credit-series:') && !(value as any)?.points?.length);
    cache.set(key, { expires: Date.now() + (incomplete ? Math.min(ttl, 120000) : ttl), value });
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}
const HOUR = 3600000;
const num = (v: unknown): number | null => {
  if (v && typeof v === 'object' && 'raw' in v) return num((v as Row).raw);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
const day = (v: unknown): string | null => {
  const raw = v && typeof v === 'object' ? (v as Row).raw : v;
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const time = typeof raw === 'number' ? raw * 1000 : Date.parse(raw);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
};
async function get(url: string, init?: RequestInit): Promise<Row | Row[] | null> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}
export function curateNews(articles: Article[], subject: string, now = Date.now(), limit = 5, thematic = false, maxAgeDays = 14, options:{announcementsFor?:RegExp}={}): Article[] {
  const stop = new Set(['news', 'latest', 'sector', 'etf', 'inc', 'corp', 'co', 'holdings', 'holding', 'company', 'class', 'plc', 'ltd', 'the', 'and', 'of', 'de', 'del', 'la', 'trust', 'fund', 'funds', 'large', 'blend', 'index', 'state', 'street']);
  const tokens = expandNewsSubject(subject).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(t => t.length > 1 && !stop.has(t)) ?? [];
  const noise = /\b(stock market today|dow jones futures|eye buy points|stock forecast & analyst predictions|investor deadline|lead plaintiff|substantial losses|opportunity to lead|class action alert|ran the numbers|industry outlook|market size|market companies|market research|weekly review|what does she know|forecasts suggests?|will be worth|stocks? to buy|should you buy|best stocks|millionaire|motley fool|sponsored|promoted|price prediction|what is .*really changing|stock picks|industrial picks|top picks|picks ahead|picks for|earnings expected to grow|what you should know|some information for investors|where will .*stock be|stock looks.*fair value|top \d+ stocks|buy now|worth buying|stock alert|urgent message|emmy|oscars|what you give up|here.s exactly)\b/i;
  const catalyst = /\b(upgrades?|downgrades?|price target|ratings?|partnership|capacity|investment|earnings|revenue|guidance|merger|acquisition|regulat\w*|tariff\w*|lawsuits?|approval|contracts?|dividends?|buybacks?|rates?|inflation|flows?|holdings?|launch\w*|unveil\w*|debut\w*|introduc\w*|releas\w*|announc\w*|expan\w*|team(?:s)? to|rollout|tokeniz\w*|opt out|consumer AI|AI products?|AI features?|AI spending|AI factories|orders?|backlog|deals?|short[- ]seller|short report|outages?|vulnerabilit\w*|antitrust|capex|capital spending|data centers?|AI models?|results?|profits?|sales|yields?|policy|outflows?|inflows?|cyberattack|data breach|recall|bankrupt\w*|layoffs?|resigns?|CEO|chief executive|fraud|investigation|sanctions?|supply|export\w*|resultados|ingresos|beneficios?|tipos|fusi[oó]n|arancel\w*|demanda\w*|contrato\w*|inversi[oó]n|recort\w*|crecimiento|producci[oó]n|ciberataque|dimisi[oó]n|despid\w*|quiebra|fraude|investigaci[oó]n|adquisici[oó]n|sancion\w*|sanci[oó]n\w*)\b/i;
  const seenUrls = new Set<string>();
  const launches = new Map<string, number>();
  const titles: Set<string>[] = [];
  const headlineWords=(title:string)=>new Set((title.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]).filter(word=>!['the','and','for','with','from','that','this','have','has','are','behind','they','them','says','said','reveals','nothing','aren','not','into','over'].includes(word)).map(word=>word==='two'?'2':word.length>=5&&!word.endsWith('ss')?word.replace(/s$/,''):word));
  return articles.filter(a => {
    const date = articleTime(a);
    const announcement=Boolean(options.announcementsFor?.test(a.title)&&/announc|launch|introduc|partnership|collaborat|agreement|earnings|quarter|results|appoint|deploy|team(?:s)? to/i.test(a.title));
    if(/Eric Schmidt|Burning Man|least ethical person|his ex|her ex|Cami Clark|\b(?:ex|former)[ -](?:Google|Alphabet|Meta|Facebook|Microsoft|Amazon) (?:CEO|executive)\b/i.test(a.title))return false;
    if(/Jim Cramer|Morning Squawk|Mad Money|Investing Club/i.test(a.title))return false;
    if (!a.title || !Number.isFinite(date) || date < now - maxAgeDays * 86400000 || date > now + 60000 || noise.test(a.title) || /motley fool|fool\.com|stocktwits|zacks|24\/7 wall|247wallst/i.test(a.source+' '+a.url) || !announcement&&(a.companyAnnouncement||/prnewswire\.com|businesswire\.com|globenewswire\.com/i.test(a.source+' '+a.url)) || /\b(festival|presented by|sponsors?|sponsorship|stocks? is a better buy|monthly investment.*could grow|investing radar|take profits|hold on for the ride|ETFs? to benefit|I.m getting|I.m buying|I.m selling)\b/i.test(a.title) || /\/video\/|\/livecoverage\//i.test(a.url) || /^letter:/i.test(a.title)) return false;
    try { if (!['http:', 'https:'].includes(new URL(a.url).protocol)) return false; } catch { return false; }
    const content = `${a.title} ${(a.excerpt ?? '').slice(0, 300)}`.toLowerCase();
    // A passing mention in a market roundup is not direct coverage of the subject.
    const relevantText = thematic ? `${a.title} ${(a.excerpt ?? '').slice(0, 300)}` : a.title;
    const words = new Set(relevantText.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    return tokens.some(t => words.has(t)) && catalyst.test(content);
  }).sort(newsOrder).filter(a => {
    const url = new URL(a.url); url.search = ''; url.hash = '';
    const words = headlineWords(a.title);
    const duplicate = seenUrls.has(url.href) || titles.some(other => {
      const overlap = [...words].filter(word => other.has(word)).length;
      return overlap >= 5 && overlap / Math.max(1, Math.min(words.size, other.size)) >= 0.6;
    });
    const product = ['iphone', 'ipad', 'airpods', 'watch', 'foldable'].find(name => new RegExp(`\\b${name}\\b`, 'i').test(a.title));
    const launch = product && /launch|unveil|debut|lanzamiento/i.test(`${a.title} ${a.excerpt ?? ''}`);
    const time = Date.parse(a.date);
    if (duplicate || (launch && launches.has(product!) && Math.abs(time - launches.get(product!)!) < 4 * 86400000)) return false;
    if (launch) launches.set(product!, time);
    seenUrls.add(url.href); titles.push(words); return true;
  }).slice(0, limit).map(a => ({ ...a, excerpt: (a.excerpt ?? '').replace(/[#*_]/g, '').split(/(?<=[.!?])\s+/).filter(sentence => {
    const words = new Set(sentence.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    return tokens.some(t => words.has(t)) && sentence.length > 40 && !noise.test(sentence);
  }).slice(0, 2).join(' ').slice(0, 650) || (a.excerpt ?? '').replace(/[#*_]/g, '').slice(0, 650) }));
}
async function search(query: string, key: string, news = false, domains: string[] = [], days = 14, maxResults = news ? 5 : 3): Promise<Article[]> {
  if (!key) return [];
  return cached(`search:${news}:${query}:${domains.join(',')}:${days}:${maxResults}`, news ? (days<=7?600000:HOUR) : 24 * HOUR, async () => {
    const raw = await tavilyJson({query,search_depth:'basic',max_results:maxResults,include_answer:false,include_images:news,...(news?{topic:'news',days}:{}),...(domains.length?{include_domains:domains}:{})},key);
    const rows = (raw as Row)?.results;
    return Array.isArray(rows) ? rows.filter((r: Row) => /^https?:\/\//.test(r.url ?? '')).map((r: Row) => ({ title: String(r.title ?? ''), url: r.url, source: new URL(r.url).hostname, date: day(r.published_date) ?? '', publishedAt:typeof r.published_date==='string'&&Number.isFinite(Date.parse(r.published_date))&&/T|\d{2}:\d{2}/.test(r.published_date)?new Date(r.published_date).toISOString():undefined, excerpt: String(r.content ?? '').slice(0, 900), image: undefined })) : [];
  });
}
export async function newsPanel(subject: string, sector: boolean, env: Env, deps?: Dependencies): Promise<NewsPanel> {
  return cached(`news:v6:${sector}:${subject}`, 600000, async () => {
    const aliases: Record<string, string> = { semiconductores: 'semiconductors semiconductor chips Nvidia Micron AMD Broadcom Intel TSMC ASML memory DRAM NAND', 'inteligencia artificial': 'artificial intelligence AI', 'energía': 'energy oil gas', salud: 'healthcare pharmaceutical biotech', defensa: 'defense aerospace', consumo: 'consumer retail', 'tecnología': 'technology software', bancos: 'banks banking', 'inmobiliario': 'real estate REIT' };
    const topic = sector ? `${subject} ${aliases[subject.toLowerCase()] ?? ''}` : subject;
    const [primaryNews,profile]=await Promise.all([
      eodhdNews(subject,sector),
      !sector && deps ? cached(`news-name:${subject}`, 24 * HOUR, () => deps.summary(subject, 'quoteType,assetProfile,fundProfile,topHoldings')) : null,
    ]);
    const primaryCompany=sector?topic:profile?.quoteType?.longName??profile?.quoteType?.shortName??subject;
    const primaryThematic=sector||profile?.quoteType?.quoteType==='ETF',primaryRequired=!primaryThematic?companyNewsPattern(subject,primaryCompany):undefined;
    const completePrimary=curateNews(primaryRequired?primaryNews.filter(a=>primaryRequired.test(a.title)):primaryNews,`${subject} ${primaryCompany}`,Date.now(),24,primaryThematic,14,{announcementsFor:primaryRequired}).length>=5;
    const [raw, finnhubNews, fmpNews, massive, rss] = completePrimary?[null,null,null,[],[]]:await Promise.all([
      get(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(topic)}&newsCount=15&quotesCount=${sector ? 0 : 1}`, { headers: { 'User-Agent': 'Mozilla/5.0' } }),
      !sector && env.FINNHUB_KEY ? get(`https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(subject)}&from=${new Date(Date.now()-90*86400000).toISOString().slice(0,10)}&to=${new Date().toISOString().slice(0,10)}&token=${encodeURIComponent(env.FINNHUB_KEY)}`) : null,
      !sector && env.FMP_KEY ? get(`https://financialmodelingprep.com/stable/news/stock?symbols=${encodeURIComponent(subject)}&limit=50&apikey=${encodeURIComponent(env.FMP_KEY)}`) : null,
      massiveNews(env.MASSIVE_API_KEY,sector?'':subject),
      cached('publisher-rss-v2',300000,publisherNews),
    ]);
    const data = raw as Row;
    const company = sector ? topic : profile?.quoteType?.longName ?? profile?.quoteType?.shortName ?? data?.quotes?.[0]?.longname ?? data?.quotes?.[0]?.shortname ?? subject;
    const rows: Article[] = [...primaryNews,...(data?.news ?? []).map((r: Row) => ({ title: r.title, url: r.link, source: r.publisher, date: day(r.providerPublishTime) ?? '', publishedAt:typeof r.providerPublishTime==='number'?new Date(r.providerPublishTime*1000).toISOString():undefined }))];
    for(const r of Array.isArray(finnhubNews)?finnhubNews:[])if(r.url&&r.headline)rows.push({title:r.headline,url:r.url,source:r.source??'',date:day(r.datetime)??'',publishedAt:typeof r.datetime==='number'?new Date(r.datetime*1000).toISOString():undefined,excerpt:r.summary??''});
    for(const r of Array.isArray(fmpNews)?fmpNews:[])if(r.url&&r.title)rows.push({title:r.title,url:r.url,source:r.publisher??'',date:day(r.publishedDate)??'',publishedAt:Number.isFinite(Date.parse(r.publishedDate))?new Date(r.publishedDate).toISOString():undefined,excerpt:r.text??''});
    rows.push(...(sector?sectorMassiveNews(massive,subject):massive),...rss);
    const allowedDomains = [...NEWS_DOMAINS];
    try { if(profile?.assetProfile?.website) allowedDomains.push(new URL(profile.assetProfile.website).hostname.replace(/^www\./,'')); } catch {}
    const thematic = sector || profile?.quoteType?.quoteType === 'ETF' || data?.quotes?.[0]?.quoteType === 'ETF';
    const category = profile?.fundProfile?.categoryName ?? '';
    const broadUsMarket = thematic && /^(SPY|VOO|IVV|VTI|ITOT|SCHB)$/.test(subject);
    const nasdaqFund=thematic&&/^(QQQ|QQQM)$/.test(subject);
    const fundHoldings=Array.isArray(profile?.topHoldings?.holdings)?profile.topHoldings.holdings:[];
    const fundTopic=`${nasdaqFund?'QQQ Nasdaq 100 technology semiconductor':`${subject} ${company}`} ${fundHoldings.slice(0,15).map((h:Row)=>h.holdingName??h.symbol??'').join(' ')}`;
    const fundRequired=fundNewsPattern(subject,fundHoldings,nasdaqFund?['Nasdaq']:broadUsMarket?['S&P 500','S.P.500']:[]);
    const sectorName = sector ? subject : broadUsMarket ? 'Bolsa de EE. UU.' : nasdaqFund?'Tecnología y Nasdaq 100':profile?.assetProfile?.sector || category || (thematic ? company : '');
    const sectorContexts: Record<string, string> = { Technology: 'technology software semiconductor chips AI Nvidia Microsoft Apple cloud', 'Bolsa de EE. UU.': 'S&P 500 Nasdaq equities stocks market Fed inflation', Healthcare: 'healthcare pharmaceutical biotech FDA drugs', Financials: 'banks banking insurance financial', 'Financial Services': 'banks banking insurance financial', Energy: 'energy oil gas OPEC', 'Consumer Cyclical': 'consumer retail automotive sales', 'Consumer Defensive': 'consumer staples retail food', Industrials: 'industrial manufacturing aerospace transport electricity power hydrogen fuel cells infrastructure', 'Real Estate': 'real estate REIT property housing', Utilities: 'utilities electricity power', 'Basic Materials': 'materials metals mining chemicals', 'Communication Services': 'telecom streaming advertising media' };
    async function selection(name:string,initial:Article[],theme:boolean,query=name,required?:RegExp,primaryTopic?:string){
      const additionalPrimary=primaryTopic?await eodhdNews(primaryTopic,true):[];
      const primaryKeys=new Set([...primaryNews,...additionalPrimary].map(a=>newsKey(a.url)));
      const candidates=[...additionalPrimary,...initial];
      const trustworthy=(a:Article)=>{try{const host=new URL(a.url).hostname;return allowedDomains.some(d=>host===d||host.endsWith('.'+d));}catch{return false;}};
      const choose=(days:number)=>{const eligible=candidates.filter(a=>trustworthy(a)&&(!required||required.test(a.title))),prioritized=curateNews(eligible.filter(a=>primaryKeys.has(newsKey(a.url))),name,Date.now(),24,theme,days,{announcementsFor:!theme?required:undefined}),fallback=curateNews(eligible.filter(a=>!primaryKeys.has(newsKey(a.url))),name,Date.now(),24,theme,days,{announcementsFor:!theme?required:undefined});return balanceAccess(curateNews([...prioritized,...fallback],name,Date.now(),48,theme,days,{announcementsFor:!theme?required:undefined}).sort((a,b)=>Number(primaryKeys.has(newsKey(b.url)))-Number(primaryKeys.has(newsKey(a.url)))||newsOrder(a,b)),6);};
      let windowDays:14|30=14,selected=choose(windowDays);
      if(selected.length>=5)return {selected,windowDays};
      // Reuse the public publisher feeds already connected to the feed. The
      // ticker-specific Yahoo RSS is free and never guesses a publisher/date.
      const [publishers,tickerFeed]=await Promise.all([cached('publisher-rss-v2',300000,publisherNews),!sector&&!primaryTopic?cached('ticker-rss:'+subject,600000,()=>tickerPublisherNews(subject)):[]]);
      candidates.push(...publishers,...tickerFeed);selected=choose(windowDays);
      if(selected.length>=5)return {selected,windowDays};
      // Widen coverage explicitly only when recent verified coverage is sparse.
      // A larger page avoids losing useful articles behind syndicated listicles.
      const wider=await eodhdNews(primaryTopic??subject,Boolean(primaryTopic)||sector,undefined,Date.now(),30);
      wider.forEach(a=>primaryKeys.add(newsKey(a.url)));candidates.push(...wider);windowDays=30;selected=choose(windowDays);
      if(selected.length>=5)return {selected,windowDays};
      // Never spend several discovery/model calls merely to fill a quota. One
      // bounded existing search can recover truly empty categories if available.
      if(selected.length<3&&env.TAVILY_KEY&&!tavilyLimited()){
        candidates.push(...await search(query+' material business news earnings regulation contracts',env.TAVILY_KEY,true,allowedDomains,30,14));selected=choose(windowDays);
      }
      if(selected.length<2&&tavilyLimited()&&env.GEMINI_API_KEY){candidates.push(...await groundedNews(query,allowedDomains,env.GEMINI_API_KEY));selected=choose(windowDays);}
      return {selected,windowDays};
    }
    const industry=profile?.assetProfile?.industry??'';
    const sectorContext=/electrical equipment|electrical components/i.test(industry)?'electrical equipment power infrastructure data centers cooling Vertiv Eaton Schneider ABB Siemens':/internet content|interactive media/i.test(industry)?'internet search advertising social media streaming Google Alphabet Meta Facebook YouTube Netflix':/semiconduct/i.test(industry)?'semiconductor chips memory Nvidia AMD Intel TSMC ASML DRAM NAND':`${sectorContexts[sectorName]??sectorName} ${industry}`;
    const [corporateSelection,sectorSelection]=await Promise.all([
      selection(fundTopic,rows,thematic,nasdaqFund?'Nasdaq 100 technology stocks earnings markets':broadUsMarket?`${subject} S&P 500 ETF`:company,thematic&&!sector?fundRequired:!thematic&&company!==subject?companyNewsPattern(subject,company):undefined),
      !sector&&sectorName?selection(sectorContext,rows,true,broadUsMarket?'US stock market':`${industry||sectorName} industry`,undefined,sectorNewsTag(`${sectorName} ${industry}`)):Promise.resolve({selected:[] as Article[],windowDays:14 as const}),
    ]);
    const articles=corporateSelection.selected,sectorArticles=sectorSelection.selected;
    const selected=[...articles,...sectorArticles];
    const [summaries,covers]=await Promise.all([summarizeNews(selected,env.GEMINI_API_KEY),Promise.all(selected.map(article=>photoUrl(article.image)?Promise.resolve(photoUrl(article.image)):cached('cover:'+article.url,6*HOUR,()=>articleCover(article.url))))]);
    summaries.forEach((article,index)=>article.image=covers[index]);
    return { fetchedAt: new Date().toISOString(), articles: summaries.slice(0, articles.length), sectorArticles: summaries.slice(articles.length), sectorName,articleWindowDays:corporateSelection.windowDays,sectorWindowDays:sectorSelection.windowDays };
  });
}
const validFeedImage = photoUrl;
export function curateFeed(articles: Article[], limit=9): Article[] {
  const important = /\b(geopolitics|ceasefire|conflict|military|shipping|strait|fed|central bank|interest rates?|inflation|jobs?|payroll|gdp|tariff|trade|war|sanction|opec|oil|gold|energy|currency|dollar|bond yields?|treasury|earnings|guidance|merger|acquisition|markets?|stocks?|equities|recession|credit|china|europe|japan|ee\.\s?uu\.?|bancos? centrales?|inflaci[oó]n|empleo|arancel|petr[oó]leo|oro|divisa|bonos?|tipos|ibex|bolsas?|acciones|resultados|beneficios|deuda|renta variable)\b/i;
  const seen = new Set<string>();
  const words: Set<string>[] = [];
  return balanceAccess(articles.filter(article => {
    const stamp = articleTime(article);
    if(isGeopoliticalTopic(article)&&!isGeopolitical(article))return false;
    if(/globenewswire\.com|businesswire\.com|prnewswire\.com|news\.google\.com|\/video\//i.test(article.url)||/CCTV Script|transcript|press release|investor deadline/i.test(article.title))return false;
    if (/stocks? to buy|should you buy|investing radar|prediction:|sponsored|motley fool/i.test(article.title+' '+article.source)) return false;
    if (!article.title || !article.url || !Number.isFinite(stamp) || stamp < Date.now() - 3 * 86400000 || stamp > Date.now() + 60000 || !marketRelevantLocal(article) || !important.test(`${article.title} ${article.excerpt ?? ''}`)&&!isGeopolitical(article)&&!classifyFeedNews(article).material) return false;
    try { const url = new URL(article.url); if (!['http:', 'https:'].includes(url.protocol)) return false; const key=newsKey(url.href); if (seen.has(key)) return false; seen.add(key); } catch { return false; }
    const current = new Set(article.title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    const duplicate = words.some(other => {
      const overlap = [...current].filter(word => other.has(word)).length;
      return overlap >= 5 && overlap / Math.max(1, Math.min(current.size, other.size)) > 0.65;
    });
    if (duplicate) return false;
    words.push(current); return true;
  }).sort(newsOrder).map(article => ({ ...article, excerpt: (article.excerpt ?? '').replace(/[#*_]/g, '').slice(0, 650) })),limit);
}
export async function feedMarketsPanel(env:Env,symbols:string[]=[],preferences:FeedPreferences=defaultFeedPreferences(),includeEarnings=true):Promise<MarketFeed>{
  const quote=(symbol:string,label:string,extended:boolean)=>symbol==='SGX-IODEX'?cached('iron-iodex-v1',3600000,()=>ironReferenceQuote()):cached(`feed-price-v4:${symbol}:${extended}`,45000,()=>feedSessionQuote(symbol,label,extended));
  const editable=(key:keyof FeedPreferences)=>({label:FEED_GROUP_LABELS[key],items:preferences[key].map(symbol=>[symbol,feedPreferenceLabel(key,symbol)] as [string,string])});
  const groupsToLoad=[editable('indices'),editable('commodities'),editable('currencies'),editable('etfs')];
  return cached(await feedPreferencesKey(symbols,preferences)+(includeEarnings?'':':without-calendar'),45000,async()=>{
    const [groups,bonds,events,watchlist]=await Promise.all([
      Promise.all(groupsToLoad.map(async group=>({label:group.label,items:await Promise.all(group.items.map(async([symbol,label])=>{const result=await quote(symbol,label,group.label==='ETF PRINCIPALES'||symbol==='NQ=F');return {...result,label:label===symbol?result.label:label};}))}))),
      cached('feedTreasury-v1',600000,()=>treasury(env.FRED_KEY)),includeEarnings?cached('feedEarnings-v1',3600000,()=>earnings(env.FMP_KEY,env.FINNHUB_KEY)):Promise.resolve([]),
      Promise.all(symbols.map(symbol=>quote(symbol,symbol,!symbol.startsWith('^')&&!symbol.includes('=')&&!symbol.endsWith('-USD'))))
    ]);
    return {fetchedAt:new Date().toISOString(),groups,treasury:bonds,earnings:events,watchlist,headlines:[],geopolitics:[]};
  });
}
export async function findSectorFlowReports(key:string){
 const report=await search('State Street Investment Management Monthly ETF Flows sector flows Matthew Bartolini latest report',key,false,['ssga.com'],45,7);
 return report.map(item=>item.url);
}
export async function marketFeedPanel(env: Env, part: "all"|"news" = "all"): Promise<MarketFeed> {
  const cacheKey = `feed:v5:${part}:${new Date().toISOString().slice(0, 13)}`;
  return cached(cacheKey, 5 * 60000, async () => {
    const marketRequest=part==='all'?feedMarketsPanel(env):Promise.resolve(null);
    const [primary,rss,marketNews]=await Promise.all([eodhdNews(),cached('publisher-rss-v4',300000,publisherNews),massiveNews(env.MASSIVE_API_KEY)]),primaryKeys=new Set(primary.map(a=>newsKey(a.url)));
    const priority=(a:Article,b:Article)=>Number(primaryKeys.has(newsKey(b.url)))-Number(primaryKeys.has(newsKey(a.url)))||newsOrder(a,b);
    const headlines:Article[]=[...primary,...rss,...marketNews],geoCandidates:Article[]=[];
    const editions=(article:Article)=>Math.floor(articleTime(article)/(4*HOUR));
    const chooseHeadlines=()=>diverseFeedNews(curateFeed(headlines.filter(a=>!isGeopoliticalTopic(a)),120).sort((a,b)=>editions(b)-editions(a)||Number(classifyFeedNews(b).material)-Number(classifyFeedNews(a).material)||priority(a,b)),12);
    const chooseGeopolitics=()=>balanceAccess(curateFeed(geopoliticalNews([...geoCandidates,...headlines]),64).sort(priority),8);
    const needGeneral=chooseHeadlines().length<9,needGeo=chooseGeopolitics().length<6;
    const [yahoo,finnhub,fmp,web,geopolitical,spanishGeo]=needGeneral||needGeo?await Promise.all([
      needGeneral?get('https://query1.finance.yahoo.com/v1/finance/search?q=global%20markets%20oil%20gold%20currencies&newsCount=25&quotesCount=0',{headers:{'User-Agent':'Mozilla/5.0'}}):null,
      needGeneral&&env.FINNHUB_KEY?get(`https://finnhub.io/api/v1/news?category=general&token=${encodeURIComponent(env.FINNHUB_KEY)}`):null,
      needGeneral&&env.FMP_KEY?get(`https://financialmodelingprep.com/api/v3/stock_news?limit=40&apikey=${encodeURIComponent(env.FMP_KEY)}`):null,
      needGeneral?search('global markets stocks bonds oil gold currencies central banks latest',env.TAVILY_KEY,true,NEWS_DOMAINS,2,18):Promise.resolve([]),
      needGeo?search('latest geopolitical decisions sanctions tariffs sovereign bond yields equities oil supply commercial shipping disruption',env.TAVILY_KEY,true,NEWS_DOMAINS,1,20):Promise.resolve([]),
      needGeo?search('última hora geopolítica aranceles sanciones bonos soberanos bolsas petróleo interrupción suministro comercio',env.TAVILY_KEY,true,SPANISH_NEWS_DOMAINS,2,14):Promise.resolve([]),
    ]):[null,null,null,[],[],[]];
    for (const row of ((yahoo as Row)?.news ?? [])) headlines.push({ title: String(row.title ?? ''), url: String(row.link ?? ''), source: String(row.publisher ?? ''), date: day(row.providerPublishTime) ?? '', publishedAt:typeof row.providerPublishTime==='number'?new Date(row.providerPublishTime*1000).toISOString():undefined, excerpt: '', image: validFeedImage(row.thumbnail?.resolutions?.filter((r:Row)=>r.width>=400&&r.height>=220&&r.width/r.height>=1.25&&r.width/r.height<=2.6).sort((a:Row,b:Row)=>b.width-a.width)[0]?.url) });
    for (const row of (Array.isArray(finnhub) ? finnhub : [])) headlines.push({ title: String(row.headline ?? ''), url: String(row.url ?? ''), source: String(row.source ?? ''), date: day(row.datetime) ?? '', publishedAt:typeof row.datetime==='number'?new Date(row.datetime*1000).toISOString():undefined, excerpt: String(row.summary ?? ''), image: validFeedImage(row.image) });
    for (const row of (Array.isArray(fmp) ? fmp : [])) headlines.push({ title: String(row.title ?? ''), url: String(row.url ?? ''), source: String(row.site ?? row.publisher ?? ''), date: day(row.publishedDate) ?? '', publishedAt:typeof row.publishedDate==='string'&&Number.isFinite(Date.parse(row.publishedDate))?new Date(row.publishedDate).toISOString():undefined, excerpt: String(row.text ?? ''), image: validFeedImage(row.image) });
    headlines.push(...web);
    geoCandidates.push(...geopolitical,...spanishGeo);
    const geopolitics=chooseGeopolitics();
    // Partition BEFORE either limit. Political stories beyond the eight selected
    // must not spill into the main feed, including tracking URL variants.
    const selected=chooseHeadlines();
    const enrich=async (article:Article):Promise<Article>=>({...article,classification:classifyFeedNews(article),image:validFeedImage(article.image)??(!article.url.includes('texastribune.org/')?await cached('cover:'+article.url,6*HOUR,()=>articleCover(article.url)):undefined)});
    const [covers,geoCovers,summaries]=await Promise.all([Promise.all(selected.map(enrich)),Promise.all(geopolitics.map(enrich)),summarizeNews([...selected,...geopolitics],env.GEMINI_API_KEY)]);
    covers.forEach((article,index)=>article.keyPoints=summaries[index].keyPoints);
    geoCovers.forEach((article,index)=>article.keyPoints=summaries[selected.length+index].keyPoints);
    const newsDesk=buildNewsDesk(covers,geoCovers,curateFeed([...headlines,...geoCandidates].sort(newsOrder),190));
    const market=await marketRequest;
    return { fetchedAt: new Date().toISOString(), groups:market?.groups??[], headlines:covers, geopolitics:geoCovers, newsDesk, treasury:market?.treasury??[], earnings:market?.earnings??[] };
  });
}
const FRED_SERIES = [
  ['DGS1MO', '1 mes'], ['DGS3MO', '3 meses'], ['DGS6MO', '6 meses'], ['DGS1', '1 año'], ['DGS2', '2 años'], ['DGS5', '5 años'], ['DGS10', '10 años'], ['DGS30', '30 años'],
  ['DFII10', 'Tipo real a 10 años'], ['T10YIE', 'Inflación implícita a 10 años'], ['T10Y2Y', 'Diferencial 10–2 años'], ['BAMLC0A0CM', 'Crédito investment grade (OAS)'], ['BAMLH0A0HYM2', 'Crédito high yield (OAS)'], ['DFF', 'Fed Funds efectivo'],
];
const BOND_ETFS = [['BND', 'Mercado de bonos EE. UU.'], ['AGG', 'Bonos agregados EE. UU.'], ['SHY', 'Treasury 1–3 años'], ['IEF', 'Treasury 7–10 años'], ['TLT', 'Treasury más de 20 años'], ['TIP', 'Protección frente a inflación'], ['LQD', 'Corporativo investment grade'], ['HYG', 'Corporativo high yield']];
export async function bondsPanel(env: Env, deps?: Dependencies,preferred:Series[]=[]): Promise<BondsPanel> {
  // UTC date in the cache key guarantees a fresh request on each new day.
  const primaryIds=preferred.filter(s=>s.points.length).map(s=>s.id).sort().join(',');
  return cached(`bonds:${new Date().toISOString().slice(0, 10)}${primaryIds?':primary:'+primaryIds:''}`, HOUR, async () => {
    const start = new Date(Date.now() - 3660 * 86400000).toISOString().slice(0, 10);
    const seriesRequest = Promise.all(FRED_SERIES.map(async ([id, label]): Promise<Series> => {
      const primary=preferred.find(s=>s.id===id&&s.points.length);if(primary)return primary;
      const raw = env.FRED_KEY ? await get(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(env.FRED_KEY)}&file_type=json&observation_start=${start}`) : null;
      const points: Point[] = ((raw as Row)?.observations ?? []).filter((r: Row) => r.value !== '.' && r.value !== '' && Number.isFinite(Number(r.value))).map((r: Row) => ({ date: r.date, value: Number(r.value) }));
      return { id, label, unit: ['T10Y2Y', 'BAMLC0A0CM', 'BAMLH0A0HYM2'].includes(id) ? 'pp' : '%', source: `https://fred.stlouisfed.org/series/${id}`, points };
    }));
    const etfsRequest = Promise.all(BOND_ETFS.map(async ([symbol, label]): Promise<BondFund> => {
      const raw = await marketJson(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=5d&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' } },{timeoutMs:12000});
      const chart = (raw as Row)?.chart?.result?.[0];
      const close = chart?.indicators?.quote?.[0]?.close ?? [];
      const points: Point[] = (chart?.timestamp ?? []).map((t: number, i: number) => ({ date: day(t)!, value: num(close[i]) })).filter((p: Point) => p.value !== null && p.date);
      const meta = chart?.meta ?? {};
      const price = num(meta.regularMarketPrice);
      const quoteDay = day(meta.regularMarketTime);
      const previous = points.filter(p => quoteDay && p.date < quoteDay).at(-1)?.value ?? null;
      return { symbol, label, price, change: price !== null && previous && previous > 0 ? (price / previous - 1) * 100 : null, date: day(meta.regularMarketTime), currency: meta.currency ?? 'USD', points, distributionYield: null, expenseRatio: null, assets: null };
    }));
    const [series,etfs]=await Promise.all([seriesRequest,etfsRequest]);
    return { fetchedAt: new Date().toISOString(), series, etfs };
  });
}
export function fmpHolders(ticker: string, key: string) {
  return cached(`fmp-holders:${ticker}`, 24 * HOUR, () => key ? get(`https://financialmodelingprep.com/api/v3/institutional-holder/${encodeURIComponent(ticker)}?apikey=${encodeURIComponent(key)}`) : Promise.resolve(null));
}
export async function institutionalPanel(ticker: string, env: Env, deps: Dependencies): Promise<OpinionsPanel> {
  return cached(`opinions:${ticker}`, 24 * HOUR, async () => {
    const [summary, grades, targets] = await Promise.all([
      deps.summary(ticker, 'upgradeDowngradeHistory,financialData,quoteType,price'),
      env.FMP_KEY ? get(`https://financialmodelingprep.com/stable/grades?symbol=${encodeURIComponent(ticker)}&apikey=${encodeURIComponent(env.FMP_KEY)}`) : null,
      env.FMP_KEY ? get(`https://financialmodelingprep.com/stable/price-target-news?symbol=${encodeURIComponent(ticker)}&limit=50&apikey=${encodeURIComponent(env.FMP_KEY)}`) : null,
    ]);
    const isEtf = summary?.quoteType?.quoteType === 'ETF';
    return { holders: [], institutionalPct: null, documents: [], sources: [], fetchedAt: new Date().toISOString(), isEtf, opinions: buildOpinions(summary, grades, targets), currentPrice: num(summary?.price?.regularMarketPrice), consensusTarget: isEtf ? null : num(summary?.financialData?.targetMeanPrice), currency: summary?.price?.currency ?? 'USD' };
  });
}
export function segmentPeriods(raw: unknown): SegmentPeriod[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row: Row) => {
    const date = day(row.date);
    if (!date || !row.data || typeof row.data !== 'object') return [];
    const segments = Object.entries(row.data).filter(([name, value]) => num(value) !== null && !/^(total|total revenue|revenue|net sales)$/i.test(name)).map(([name, value]) => ({ name, value: num(value)! }));
    return segments.length ? [{ date, currency: row.reportedCurrency ?? 'N/D', segments }] : [];
  }).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
}
export function extractChannels(documents: Article[]): Channel[] {
  const patterns: [string, RegExp][] = [
    ['Venta directa', /\bdirect sales|\bdirect distribution|\bdirect-to-consumer|venta directa/i],
    ['Tiendas y comercio minorista', /retail (?:and online )?stores|retail outlets|tiendas|retail distribution/i],
    ['Distribuidores y socios', /resellers|distributors|channel partners|distribuidores|intermediarios/i],
    ['Canal digital', /online stores|online sales|e-commerce|ecommerce|venta online/i],
    ['Suscripciones', /subscription services|subscription revenue|suscripciones/i],
    ['Licencias', /licensing revenue|license sales|licensing agreements|licencias/i],
  ];
  return patterns.flatMap(([name, pattern]) => {
    for (const doc of documents) {
      const sentence = (doc.excerpt ?? '').split(/(?<=[.!?])\s+|\n/).find(s => pattern.test(s));
      if (sentence) return [{ name, evidence: sentence.trim().slice(0, 700), url: doc.url }];
    }
    return [];
  });
}
export async function businessPanel(ticker: string, env: Env, deps: Dependencies): Promise<BusinessPanel> {
  return cached(`business:v5:${ticker}`, 24 * HOUR, async () => {
    const summary=await deps.summary(ticker,'assetProfile,quoteType');
    const [annualProducts, quarterlyProducts, annualGeography, quarterlyGeography, profileRaw] = await Promise.all([
      env.FMP_KEY ? get(`https://financialmodelingprep.com/stable/revenue-product-segmentation?symbol=${encodeURIComponent(ticker)}&period=annual&apikey=${encodeURIComponent(env.FMP_KEY)}`) : null,
      env.FMP_KEY ? get(`https://financialmodelingprep.com/stable/revenue-product-segmentation?symbol=${encodeURIComponent(ticker)}&period=quarter&apikey=${encodeURIComponent(env.FMP_KEY)}`) : null,
      env.FMP_KEY ? get(`https://financialmodelingprep.com/stable/revenue-geographic-segmentation?symbol=${encodeURIComponent(ticker)}&period=annual&apikey=${encodeURIComponent(env.FMP_KEY)}`) : null,
      env.FMP_KEY ? get(`https://financialmodelingprep.com/stable/revenue-geographic-segmentation?symbol=${encodeURIComponent(ticker)}&period=quarter&apikey=${encodeURIComponent(env.FMP_KEY)}`) : null,
      env.FMP_KEY&&(!summary?.eodhd?.cik||!summary?.assetProfile?.website) ? get(`https://financialmodelingprep.com/stable/profile?symbol=${encodeURIComponent(ticker)}&apikey=${encodeURIComponent(env.FMP_KEY)}`) : null,
    ]);
    const profile = Array.isArray(profileRaw) ? profileRaw[0] : null;
    const company = summary?.quoteType?.longName ?? summary?.quoteType?.shortName ?? profile?.companyName ?? ticker;
    const description = summary?.assetProfile?.longBusinessSummary ?? profile?.description ?? '';
    const rows = (...values: (Row | Row[] | null)[]) => values.flatMap(value => Array.isArray(value) ? value : []);
    const structuredProducts=segmentPeriods(rows(annualProducts, quarterlyProducts)), structuredGeography=segmentPeriods(rows(annualGeography, quarterlyGeography));
    const researchPromise=(!structuredProducts.length||!structuredGeography.length) ? researchBusiness(company,ticker,summary?.assetProfile?.website??profile?.website??'',env.TAVILY_KEY,env.GEMINI_API_KEY??'',String(summary?.eodhd?.cik??profile?.cik??'')) : Promise.resolve({products:[],geography:[],context:''});
    const shortCompany = company.replace(/ (inc\.?|corporation|corp\.?)$/i, '');
    const partnershipDomains = [...NEWS_DOMAINS];
    try { if (profile?.website) partnershipDomains.push(new URL(profile.website).hostname); } catch { /* optional company website */ }
    let candidates = await search(`${shortCompany} partnership`, env.TAVILY_KEY, true, partnershipDomains, 365, 18);
    if (recentPartnerships(candidates).length < 3) candidates = [...candidates, ...await search(`${shortCompany} collaboration agreement`, env.TAVILY_KEY, true, partnershipDomains, 365, 18)];
    const documents = recentPartnerships(candidates).filter(doc => {
      const text = `${doc.title} ${doc.excerpt ?? ''}`.toLowerCase();
      return text.includes(ticker.toLowerCase()) || text.includes(company.toLowerCase().replace(/ (inc\.?|corporation|corp\.?)$/i, ''));
    });
    const research=await researchPromise;
    const editorial = await editBusiness([description,research.context].filter(Boolean).join('\n'), company, documents, env.GEMINI_API_KEY ?? '');
    const products = structuredProducts.length ? structuredProducts : research.products;
    const geography = structuredGeography.length ? structuredGeography : research.geography;
    return {
      fetchedAt: new Date().toISOString(), description: research.context || description, products, geography,
      productDisclosure: products.length ? '' : 'No se ha podido verificar un desglose completo de ingresos por producto o negocio para el último período.',
      geographyDisclosure: geography.length ? '' : 'No se ha podido verificar un desglose completo de ingresos por región para el último período.',
      channels: [], documents, source: '', summary: editorial.summary, partnerships: editorial.partnerships
    };
  });
}
