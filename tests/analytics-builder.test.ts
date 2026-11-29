import assert from 'node:assert/strict';
import test from 'node:test';
import {executeAnalytics,validateAnalyticsQuery} from '../supabase/functions/analyze-ticker/analytics-engine.ts';
import {interpretAnalytics} from '../supabase/functions/analyze-ticker/analytics-interpret.ts';
import {analyticsModel} from '../supabase/functions/analyze-ticker/analytics-model.ts';
import type {AnalyticsPriceInput,AnalyticsQuery} from '../supabase/functions/analyze-ticker/analytics-types.ts';

const now=Date.parse('2026-11-28T12:00:00Z');
const date=(day:number)=>new Date(Date.parse('2026-10-01')+day*86400000).toISOString().slice(0,10);
const source={id:'fixture',name:'QA',url:'https://example.test/series',fetchedAt:new Date(now).toISOString(),dataThrough:date(40),exportAllowed:false,exportNote:'Fixture'};
const query=(patch:Partial<AnalyticsQuery>):AnalyticsQuery=>({version:1,assets:['MSFT'],metric:'price',operation:'level',period:{range:'custom',from:date(0),to:date(3)},frequency:'daily',currency:'original',chart:'line',dataKind:'reported',...patch});
const fixture=(symbol:string,changes=false):AnalyticsPriceInput=>({symbol,currency:'USD',adjustment:'split-adjusted-price',volumeUnit:'shares',source,
 points:Array.from({length:41},(_,i)=>{
  const value=100+i+(changes&&i%2?i/8:0),base={date:date(i),value,volume:i===2?null:i*100};
  return i===3?base:{...base,candle:{open:value-1,high:value+2,low:value-3,close:value}};
 }),
});
test('aggregates only real OHLC and retains missing sessions and missing volume as gaps',async()=>{
 const load=async(symbol:string)=>fixture(symbol);
 const daily=await executeAnalytics(query({chart:'candles'}),{now,marketBars:load});
 assert.deepEqual(daily.candles?.[date(1)],{open:100,high:103,low:98,close:101});
 assert.equal(daily.candles?.[date(3)],undefined);assert.equal(daily.table.at(-1)?.values.MSFT,null);
 const weekly=await executeAnalytics(query({chart:'candles',frequency:'weekly',period:{range:'custom',from:date(0),to:date(2)}}),{now,marketBars:load});
 assert.deepEqual(weekly.candles?.[date(2)],{open:99,high:104,low:97,close:102});
 const volume=await executeAnalytics(query({metric:'volume',chart:'bar'}),{now,marketBars:load});
 assert.deepEqual(volume.table.map(row=>row.values.MSFT),[0,100,null,300]);
 assert.equal(volume.series[0].unit,'acciones');
});
test('calculates returns, a warmed simple mean and RSI without manufacturing prehistory',async()=>{
 const load=async(symbol:string)=>fixture(symbol);
 const period={range:'custom' as const,from:date(2),to:date(12)};
 const average=await executeAnalytics(query({metric:'movingAverage',window:5,period}),{now,prices:load});
 assert.equal(average.table[0].values['MSFT-sma'],null);
 assert.equal(average.table.find(row=>row.date===date(5))?.values['MSFT-sma'],103);
 const returns=await executeAnalytics(query({metric:'periodReturn',chart:'histogram',period}),{now,prices:load});
 assert.ok(Math.abs(returns.table[0].values.MSFT!-(102/101-1)*100)<1e-8);
 const rsi=await executeAnalytics(query({metric:'rsi',window:5,period}),{now,prices:load});
 assert.equal(rsi.table[0].values.MSFT,null);assert.equal(rsi.table.at(-1)?.values.MSFT,100);
});
test('pairs correlation by the two session dates and retains unavailable axes',async()=>{
 const outcome=await executeAnalytics(query({metric:'returnCorrelation',assets:['MSFT','SPY','NONE'],currency:'USD',chart:'heatmap',period:{range:'custom',from:date(0),to:date(32)}}),{now,prices:async symbol=>symbol==='NONE'?null:fixture(symbol)});
 assert.equal(outcome.status,'partial');
 assert.equal(outcome.matrix?.values[0][1],1);
 assert.equal(outcome.matrix?.values[1][2],null);
 assert.equal(outcome.matrix?.observations,32);
 assert.equal(outcome.export.table,false);
});
test('validates macro units and sources and uses publication dates rather than blank rows',async()=>{
 assert.throws(()=>validateAnalyticsQuery(query({metric:'macroSeries',assets:['DGS10','T10Y2Y']})));
 assert.throws(()=>validateAnalyticsQuery(query({metric:'macroSeries',assets:['NOT_FRED']})));
 const output=await executeAnalytics(query({metric:'macroSeries',assets:['DGS10','DGS2'],chart:'area'}),{now,macro:async id=>id==='DGS10'?{symbol:id,source,points:[{date:date(1),value:3.8}]}:null});
 assert.equal(output.status,'partial');assert.equal(output.series[0].unit,'%');
 assert.deepEqual(output.table,[{date:date(1),values:{DGS10:3.8,DGS2:null}}]);
});
test('interprets the new market formats and rejects unobservable metrics without silently changing them',async()=>{
 const matrix=await interpretAnalytics('Matriz de correlación de las Big 7 en los últimos seis meses','',{now});
 assert.equal(matrix.query?.chart,'heatmap');assert.equal(matrix.query?.assets.length,7);
 const average=await interpretAnalytics('Media móvil de 47 sesiones de AAPL durante tres meses','',{now});
 assert.equal(average.query?.metric,'movingAverage');assert.equal(average.query?.window,47);assert.deepEqual(average.query?.assets,['AAPL']);
 const histogram=await interpretAnalytics('Histograma de retornos diarios de Microsoft','',{now});
 assert.equal(histogram.query?.chart,'histogram');
 const flows=await interpretAnalytics('Evolución del volumen institucional de MSFT','',{now});
 assert.equal(flows.query,null);assert.ok(flows.alternatives?.length);
});
test('uses the best available model and sends the key only in headers; cached results never invoke another model',async()=>{
 const calls:string[]=[];
 const generate=async(input:string|URL|Request,init?:RequestInit)=>{
  assert.match((init?.headers as Record<string,string>)['x-goog-api-key'],/^unit-key$/);
  const url=String(input);assert.ok(!url.includes('unit-key'));calls.push(url);
  if(url.includes('gemini-4-carbon'))return new Response('',{status:403});
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({query:query({assets:['IBE.MC']})})}]}}]});
 };
 const value=await analyticsModel('fixture: test fallbacks','unit-key',generate);
 assert.equal(value?.model,'gemini-4-hydrogen');assert.equal(calls.length,2);
 assert.deepEqual(await analyticsModel('fixture: test fallbacks','unit-key',generate),value);assert.equal(calls.length,2);
});
