// The tickers are tradable S&P 500 sector proxies. Flow categories are the
// publisher's aggregate US-listed sector ETF categories, not these tickers' NAV.
export const TREND_SECTORS=[
 {symbol:'XLK',name:'Tecnología',cusip:'81369Y803',labels:['Technology','Information Technology']},
 {symbol:'XLC',name:'Comunicaciones',cusip:'81369Y852',labels:['Communications','Communication Services']},
 {symbol:'XLY',name:'Consumo discrecional',cusip:'81369Y407',labels:['Consumer Discretionary']},
 {symbol:'XLP',name:'Consumo básico',cusip:'81369Y308',labels:['Consumer Staples']},
 {symbol:'XLE',name:'Energía',cusip:'81369Y506',labels:['Energy']},
 {symbol:'XLF',name:'Finanzas',cusip:'81369Y605',labels:['Financial','Financials']},
 {symbol:'XLV',name:'Salud',cusip:'81369Y209',labels:['Health Care','Healthcare']},
 {symbol:'XLI',name:'Industria',cusip:'81369Y704',labels:['Industrials']},
 {symbol:'XLB',name:'Materiales',cusip:'81369Y100',labels:['Materials']},
 {symbol:'XLRE',name:'Inmobiliario',cusip:'81369Y860',labels:['Real Estate']},
 {symbol:'XLU',name:'Servicios públicos',cusip:'81369Y886',labels:['Utilities']},
] as const;
export type SectorProxy=typeof TREND_SECTORS[number]['symbol'];
export type TrendSource={name:string;url:string;asOf:string};
export type SectorFlow={oneMonth:number|null;threeMonths:number|null};
export type SectorFlows={source:TrendSource;title:string;values:Partial<Record<SectorProxy,SectorFlow>>};
export const SECTOR_RATINGS={
 'most favored':'Muy favorable','more favored':'Favorable',neutral:'Neutral','less favored':'Menos favorable','least favored':'Desfavorable',
} as const;
export type SectorRating=keyof typeof SECTOR_RATINGS;
export type SectorViews={source:TrendSource;values:Partial<Record<SectorProxy,SectorRating>>};
export type SectorMapping={symbol:SectorProxy;name:string};
export type SectorPriceTrack={asOf:string;return20:number|null;return63:number|null;relative20:number|null;relative63:number|null;volatility20:number|null;turnover20:number|null;drawdown63:number|null;observations:number;points:{date:string;value:number}[]};
export type InstitutionalExposure={sector:SectorProxy;symbol:string;shares:number|null;previousShares:number|null;reportedValue:number|null};
export type InstitutionalFiling={manager:string;asOf:string;previousPeriod:string|null;filedAt:string;filingUrl:string;previousUrl:string|null;exposures:InstitutionalExposure[]};
export type SectorTrendRow=SectorMapping&{flow:SectorFlow|null;prices:SectorPriceTrack|null;rating:SectorRating|null};
export type SectorTrends={
 fetchedAt:string;
 rows:SectorTrendRow[];
 flows:{source:TrendSource;title:string}|null;
 views:TrendSource|null;
 market:{asOf:string;name:string;url:string;benchmark:'SPY'}|null;
 holdings:InstitutionalFiling[];
 managersChecked:number;
 holdingsSampleAsOf?:string;
};
