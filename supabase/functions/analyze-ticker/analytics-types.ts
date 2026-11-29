import type {LabComparisonDefinition} from './lab-comparison-types.ts';

/** Versioned, serializable Analytics contract. No expressions, SQL or code. */
export type AnalyticsMetric = 'price'|'realizedVolatility'|'drawdown'|'rollingCorrelation'|'rollingBeta'|'relativeStrength'|'revenue'|'netIncome'|'grossProfit'|'operatingIncome'|'researchDevelopment'|'operatingCashFlow'|'freeCashFlow'|'capex'|'capexAI'|'cash'|'totalDebt'|'netDebt'|'equity'|'totalAssets'|'currentAssets'|'currentLiabilities'|'forwardPeCurrent'|'trailingPeCurrent'|'priceToBookCurrent'|'enterpriseToEbitdaCurrent'|'portfolioExposure'|'volume'|'turnover'|'periodReturn'|'movingAverage'|'rsi'|'returnCorrelation'|'macroSeries';
export type AnalyticsOperation = 'level'|'base100'|'growth_yoy'|'growth_qoq'|'ratio';
export type AnalyticsFrequency = 'daily'|'weekly'|'monthly'|'quarterly'|'annual';
export type AnalyticsRange = '1m'|'3m'|'6m'|'ytd'|'1y'|'2y'|'5y'|'custom';
export type AnalyticsCandle = { open:number; high:number; low:number; close:number };
export type AnalyticsMatrix = { symbols:string[]; values:(number|null)[][]; observations:number };
export type AnalyticsQuery = {
  version: 1;
  assets: string[];
  metric: AnalyticsMetric;
  operation: AnalyticsOperation;
  denominator?: AnalyticsMetric;
  period: { range: AnalyticsRange; from?: string; to?: string };
  frequency: AnalyticsFrequency;
  currency: 'original'|'USD'|'EUR'|'GBP';
  chart: 'line'|'bar'|'scatter'|'area'|'candles'|'histogram'|'heatmap';
  dataKind: 'reported'|'estimate';
  portfolioId?: string;
  /** Daily observed-return window, independent of display frequency. */
  window?:number;
  /** Explicit reference, included once among assets. */
  benchmark?:string;
};
export type AnalyticsSource = { id:string; name:string; url:string; fetchedAt:string; dataThrough:string|null; exportAllowed:boolean; exportNote:string };
export type AnalyticsPoint = { date:string; value:number|null; originalValue?:number|null; currency:string|null; fiscalPeriod?:string; filingDate?:string|null; periodType?:'3M'|'12M'|'instant'|'price'; status:'available'|'missing'|'incompatible'; sourceId:string; sourceIds?:string[]; detail?:string; sample?:{from:string|null;to:string;observations:number;returns:number;window:number|null;benchmark?:string;annualization?:number} };
export type AnalyticsSeries = { id:string; symbol:string; label:string; unit:string; currency:string|null; points:AnalyticsPoint[]; status:'complete'|'partial'|'unavailable'; sourceIds:string[]; notes:string[] };
export type AnalyticsResult = {
  version:1;
  query:AnalyticsQuery;
  generatedAt:string;
  from:string;
  to:string;
  title:string;
  status:'complete'|'partial'|'unavailable';
  series:AnalyticsSeries[];
  table: { date:string; values:Record<string,number|null> }[];
  sources:AnalyticsSource[];
  methodology:string[];
  warnings:string[];
  alternatives:{label:string;reason:string;query:AnalyticsQuery}[];
  export:{chart:boolean;table:boolean;reason:string};
  candles?: Record<string,AnalyticsCandle>;
  matrix?: AnalyticsMatrix;
};
export type AnalyticsSuggestion = {
  id:string;
  label:string;
  reason:string;
  query:AnalyticsQuery;
  kind:'alternative'|'theme'|'context';
  coverage:{status:'catalog'|'available'|'partial'|'unavailable';checkedAt?:string;availableAssets?:string[];missingAssets?:string[];notice?:string};
};
/** A recognized but unavailable request has no executable original query.
 * Alternatives always require a separate user selection. Optional new fields
 * keep previously stored interpretations and older clients readable. */
export type AnalyticsInterpretation = { query:AnalyticsQuery|null; comparison?:LabComparisonDefinition; defaults:string[]; notices:string[]; interpretedBy:'rules'|'model'; model:string|null; status?:'ready'|'unsupported'|'unavailable'; request?:string; alternatives?:AnalyticsSuggestion[] };
export type AnalyticsPricePoint = {date:string;value:number; candle?:AnalyticsCandle; volume?:number|null; vwap?:number|null};
export type AnalyticsPriceInput = {symbol:string;currency:string|null;points:AnalyticsPricePoint[];source:AnalyticsSource;adjustment:'split-adjusted-price'|'unadjusted-price';volumeUnit?:'shares'|'contracts';notes?:string[]};
export type AnalyticsMacroInput = {symbol:string;points:{date:string;value:number}[];source:AnalyticsSource};
export type AnalyticsFundamentalInput = {symbol:string;rows:{date:string;currency:string|null;filingDate:string|null;periodType:'3M'|'YTD'|'12M'|'instant';values:Partial<Record<AnalyticsMetric,number|null>>;valueSourceIds?:Partial<Record<AnalyticsMetric,string>>}[];source:AnalyticsSource;sources?:AnalyticsSource[];notes?:string[]};
export type AnalyticsPortfolioInput = {id:string;currency:string;asOf:string;positions:{symbol:string;marketValue:number|null;currency:string;quantity:number;priceAt:string|null}[];equity:number|null;cash:number|null;notes:string[]};
export type AnalyticsValuationMetric = 'forwardPeCurrent'|'trailingPeCurrent'|'priceToBookCurrent'|'enterpriseToEbitdaCurrent';
/** A provider snapshot, never a historical point-in-time estimate database. */
export type AnalyticsValuationInput = {symbol:string;asOf:string;quoteAt:string|null;currency:string|null;values:Partial<Record<AnalyticsValuationMetric,number|null>>;source:AnalyticsSource;notes:string[]};
export type AnalyticsDependencies = {
  now?:number;
  prices?:(symbol:string,from:string,to:string)=>Promise<AnalyticsPriceInput|null>;
  marketBars?:(symbol:string,from:string,to:string)=>Promise<AnalyticsPriceInput|null>;
  macro?:(series:string,from:string,to:string)=>Promise<AnalyticsMacroInput|null>;
  fundamentals?:(symbol:string,from:string,to:string)=>Promise<AnalyticsFundamentalInput|null>;
  valuation?:(symbol:string)=>Promise<AnalyticsValuationInput|null>;
  fx?:(fromCurrency:string,toCurrency:string,dates:string[])=>Promise<{date:string;rate:number;source?:AnalyticsSource}[]>;
  portfolio?:(portfolioId?:string)=>Promise<AnalyticsPortfolioInput|null>;
};
