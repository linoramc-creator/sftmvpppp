
export const LAB_PANELS={
 valuation:'Valoración',expectations:'Expectativas',earnings:'Resultados',risk:'Riesgo',history:'Histórico NTM',
} as const;
export type LabPanel=keyof typeof LAB_PANELS;
export const LAB_RANGES={'3m':'3 meses','6m':'6 meses','1y':'1 año','2y':'2 años'} as const;
export const LAB_REFERENCES={SPY:'S&P 500 · SPY',QQQ:'Nasdaq 100 · QQQ',VT:'Mercado mundial · VT','^STOXX50E':'EURO STOXX 50',XLK:'Tecnología · XLK',XLI:'Industria · XLI',XLF:'Finanzas · XLF',XLE:'Energía · XLE',XLV:'Salud · XLV',XLY:'Consumo discrecional · XLY',XLP:'Consumo básico · XLP',XLC:'Comunicaciones · XLC',XLB:'Materiales · XLB',XLU:'Servicios públicos · XLU',XLRE:'Inmobiliario · XLRE'} as const;
export type LabRange=keyof typeof LAB_RANGES;
export type LabReference=keyof typeof LAB_REFERENCES;
export type LabComparisonDefinition={version:1;assets:string[];range:LabRange;reference:LabReference;panels:LabPanel[]};
export type LabCoverage={status:'ready'|'partial'|'unavailable';covered:string[];missing:string[];from:string|null;through:string|null};
export type LabPoint={date:string;value:number|null};
export type LabConsensus={target:string;previousTarget:string|null;readAt:string;reportedAt:string|null;currency:string|null;eps:number|null;growth:number|null;revision30:number|null;revision90:number|null;analysts:number|null;low:number|null;high:number|null;source:LabSource};
export type LabSource={label:string;url:string;exportAllowed?:boolean};
export type LabValuation={multiple:number;kind:'published'|'ntm';date:string;source:LabSource;epsAvailableAt?:string};
export type LabEarningsEvent={date:string;period:string|null;dateKind:'announcement'|'fiscal';actual:number;estimate:number|null;currency:string|null;surprise:number|null;session:'before'|'after'|null;reaction1:number|null;reaction5:number|null;reactionFrom:string|null;reactionThrough:string|null;reactionSources?:LabSource[];source:LabSource};
export type LabRisk={points:LabPoint[];from:string;through:string;window:number;observations:number;source:LabSource};
export type LabPITProvider='factset'|'lseg'|'licensed';
export type LabValuationObservation={symbol:string;session:string;closeAt:string;availableAt:string;close:number;eps:number;currency:string;shareBasis:string;basis:'adjusted'|'reported';provider:LabPITProvider;exportAllowed:boolean};
export type LabPITMetric={date:string;multiple:number|null;close:number;eps:number;currency:string;availableAt:string;closeAt:string};
export type LabValuationDrivers={from:string;to:string;price:number;eps:number;multiple:number};
export type LabHistory={provider:LabPITProvider;points:LabPITMetric[];drivers:LabValuationDrivers|null;exportAllowed:boolean;source:LabSource};
export type LabCompany={symbol:string;name:string;publishedPe:LabValuation|null;ntmPe:LabValuation|null;consensus:LabConsensus|null;earnings:LabEarningsEvent[];risk:LabRisk|null;history:LabHistory|null};
export type LabComparison={definition:LabComparisonDefinition;checkedAt:string;companies:LabCompany[];coverage:Partial<Record<LabPanel,LabCoverage>>};
export type LabSavedComparison={id:string;name:string;definition:LabComparisonDefinition;revision:number;updated_at:string;created_at:string};

export const COMPARISON_DEFAULT:LabComparisonDefinition={version:1,assets:[],range:'6m',reference:'SPY',panels:['valuation','expectations','risk']};
export const normalizeLabTicker=(symbol:string)=>symbol.trim().toUpperCase();
export const labTickerOk=(value:unknown):value is string=>typeof value==='string'&&/^[A-Z0-9^][A-Z0-9.^=-]{0,24}$/.test(value)&&!value.includes('..');
export function parseLabSymbols(text:string){return [...new Set(text.split(/[\s,;]+/).filter(Boolean).map(normalizeLabTicker))];}
export function validateLabComparison(input:unknown):LabComparisonDefinition|null{
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const value=input as Record<string,unknown>;
 if(Object.keys(value).some(key=>!['version','assets','range','reference','panels'].includes(key))||value.version!==1||!Array.isArray(value.assets)||value.assets.length<1||value.assets.length>8||!value.assets.every(labTickerOk)||typeof value.range!=='string'||!Object.hasOwn(LAB_RANGES,value.range)||typeof value.reference!=='string'||!Object.hasOwn(LAB_REFERENCES,value.reference)||!Array.isArray(value.panels)||value.panels.length<1||value.panels.length>3||value.panels.some(panel=>typeof panel!=='string'||!Object.hasOwn(LAB_PANELS,panel))||new Set(value.panels).size!==value.panels.length)return null;
 return {version:1,assets:[...new Set(value.assets.map(normalizeLabTicker))],range:value.range as LabRange,reference:value.reference as LabReference,panels:value.panels as LabPanel[]};
}
