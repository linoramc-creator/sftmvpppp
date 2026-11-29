import type {AnalyticsMetric,AnalyticsQuery} from './analytics-types.ts';

export const MACRO_SERIES = {
  DGS3MO: {label:'Tesoro EE. UU. · 3 meses',unit:'%'},
  DGS2: {label:'Tesoro EE. UU. · 2 años',unit:'%'},
  DGS5: {label:'Tesoro EE. UU. · 5 años',unit:'%'},
  DGS10: {label:'Tesoro EE. UU. · 10 años',unit:'%'},
  DGS30: {label:'Tesoro EE. UU. · 30 años',unit:'%'},
  T10Y2Y: {label:'Pendiente Tesoro EE. UU. · 10 años − 2 años',unit:'pp'},
  DFII10: {label:'Tipo real EE. UU. · 10 años',unit:'%'},
  DFF: {label:'Fondos federales · tipo efectivo',unit:'%'},
  T10YIE: {label:'Inflación implícita EE. UU. · 10 años',unit:'%'},
  BAMLC0A0CM: {label:'Diferencial de crédito IG EE. UU.',unit:'pp'},
  BAMLH0A0HYM2: {label:'Diferencial de crédito HY EE. UU.',unit:'pp'},
  VIXCLS: {label:'VIX · cierre',unit:'puntos'},
} as const;

export const ANALYTICS_MARKET_METRICS = new Set<AnalyticsMetric>([
  'volume','turnover','periodReturn','movingAverage','rsi','returnCorrelation','macroSeries',
]);
export const ANALYTICS_WINDOWS = new Set<AnalyticsMetric>([
  'realizedVolatility','rollingCorrelation','rollingBeta','movingAverage','rsi',
]);

export const CHART_LABELS: Record<AnalyticsQuery['chart'],string> = {
  line:'Líneas',area:'Área',bar:'Barras',scatter:'Dispersión',
  candles:'Velas',histogram:'Histograma',heatmap:'Mapa de calor',
};

export function chartOptions(query: Pick<AnalyticsQuery,'metric'|'operation'|'assets'|'currency'>): AnalyticsQuery['chart'][] {
  if (query.metric === 'returnCorrelation') return ['heatmap'];
  if (query.metric === 'portfolioExposure' || ['forwardPeCurrent','trailingPeCurrent','priceToBookCurrent','enterpriseToEbitdaCurrent'].includes(query.metric)) return ['bar'];
  const charts: AnalyticsQuery['chart'][] = ['line','area','bar'];
  if (query.assets.length === 2 && query.metric !== 'movingAverage') charts.push('scatter');
  if (query.metric === 'periodReturn') charts.push('histogram');
  if (query.metric === 'price' && query.operation === 'level' && query.currency === 'original' && query.assets.length === 1) charts.push('candles');
  return charts;
}

export function periodKey(date: string, frequency: AnalyticsQuery['frequency']): string {
  if (frequency === 'monthly') return date.slice(0,7);
  if (frequency === 'weekly') {
    const day = new Date(date+'T12:00:00Z');
    day.setUTCDate(day.getUTCDate() - (day.getUTCDay()+6)%7);
    return day.toISOString().slice(0,10);
  }
  return date;
}
