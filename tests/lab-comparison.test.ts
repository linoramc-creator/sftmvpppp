import {alphaVantageEarningsRows} from '../supabase/functions/analyze-ticker/lab-earnings-provider.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {interpretAnalytics} from '../supabase/functions/analyze-ticker/analytics-interpret.ts';
import {analyticsModel} from '../supabase/functions/analyze-ticker/analytics-model.ts';
import {consensusFor,comparisonEarnings,relativeReaction} from '../supabase/functions/analyze-ticker/lab-comparison-data.ts';
import {COMPARISON_DEFAULT,validateLabComparison} from '../supabase/functions/analyze-ticker/lab-comparison-types.ts';
import {executeLabComparison,handleLabComparison,labComparisonClass} from '../supabase/functions/analyze-ticker/lab-comparison-service.ts';
import {captureLabConsensus} from '../supabase/functions/analyze-ticker/lab-consensus-capture.ts';
import {valuationHistories,valuationImport} from '../supabase/functions/analyze-ticker/lab-valuation-history.ts';
import type {AnalyticsPriceInput} from '../supabase/functions/analyze-ticker/analytics-types.ts';

const day=86400000,now=Date.parse('2026-11-27T22:00:00Z');
const source={id:'fixture',name:'Fixture',url:'https://example.test',dataThrough:'2026-11-27',fetchedAt:new Date(now).toISOString(),exportAllowed:false,exportNote:''};
const definition=validateLabComparison({...COMPARISON_DEFAULT,assets:['GOOGL','MSFT','VRT']})!;
const quote=(symbol:string)=>({
 quoteType:{symbol,quoteType:'EQUITY',longName:symbol+' fixture'},
 price:{symbol,currency:'USD',regularMarketTime:{raw:(now-3600000)/1000}},
 summaryDetail:{forwardPE:{raw:25}},
 financialData:{financialCurrency:'USD'},
 earningsTrend:{trend:[
  {period:'0y',endDate:'2027-01-31',earningsEstimate:{avg:{raw:5}}},
  {period:'+1y',endDate:'2028-01-31',earningsEstimate:{avg:{raw:6},low:{raw:5},high:{raw:7},numberOfAnalysts:{raw:20}},epsTrend:{current:{raw:6},'30daysAgo':{raw:5},'90daysAgo':{raw:8}}},
 ]},
});
const prices=(symbol:string,amount=0,gap:string|null=null,currency='USD'):AnalyticsPriceInput=>({
 symbol,currency,source,adjustment:'split-adjusted-price',
 points:Array.from({length:260},(_,index)=>({date:new Date(Date.parse('2026-11-27')-(259-index)*day).toISOString().slice(0,10),value:95+Math.pow(index,1.1)*(0.2+amount)+Math.sin(index)*2})).filter(row=>row.date!==gap),
});
const pit={symbol:'GOOGL',session:'2026-11-24',closeAt:'2026-11-24T21:00:00Z',availableAt:'2026-11-24T20:00:00Z',close:120,eps:6,currency:'USD',epsCurrency:'USD',shareBasis:'share-v1',epsShareBasis:'share-v1',basis:'adjusted'};
const sample=(...observations:typeof pit[])=>({version:1,provider:'licensed',horizon:'NTM',observations});
const next=(changes:Partial<typeof pit>={})=>({...pit,session:'2026-11-27',closeAt:'2026-11-27T18:00:00Z',availableAt:'2026-11-26T13:00:00Z',close:144,eps:7.2,...changes});

test('MensorLab routes normal Spanish comparisons, NTM and earnings without AI for known securities',async()=>{
 const trials=[
  ['Compara valoración, revisiones y volatilidad de GOOGL, MSFT y VRT',['valuation','expectations','risk'],['GOOGL','MSFT','VRT'],'6m','SPY'],
  ['Evolución del forward PE de Apple y Nvidia durante dos años',['history'],['AAPL','NVDA'],'2y','SPY'],
  ['Sorpresa de BPA de Microsoft y Google frente a QQQ en los últimos seis meses',['earnings'],['MSFT','GOOGL'],'6m','QQQ'],
  ['Revisiones del BPA de las Magníficas en tres meses',['expectations'],[],'3m','SPY'],
  ['PER forward de GOOG',['valuation'],['GOOG'],'6m','SPY'],
 ] as const;
 for(const [prompt,panels,assets,range,reference] of trials){
  const result=await interpretAnalytics(prompt,'',{workspace:'lab',now});
  if(!assets.length){assert.equal(result.comparison,undefined);continue;}
  assert.equal(result.interpretedBy,'rules',prompt);
  assert.deepEqual(result.comparison,{version:1,assets:[...assets],panels:[...panels],range,reference},prompt);
 }
 const big=await interpretAnalytics('Revisiones de BPA de las Big 7 en tres meses','',{workspace:'lab',now});
 assert.deepEqual(big.comparison?.assets,['AAPL','MSFT','GOOGL','AMZN','META','NVDA','TSLA']);
 assert.equal((await interpretAnalytics('Evolución del PER forward de MSFT por dos años','',{now})).status,'unsupported');
});
test('only accepts valid interpretations and entitles no models to run queries',async()=>{
 const c=await interpretAnalytics('Compara valoración, revisiones y volatilidad de Iberdrola y Enel','test',{workspace:'lab',now,generate:async()=>({assets:['IBE.MC','ENEL.MI']})});
 assert.equal(c.interpretedBy,'model');assert.deepEqual(c.comparison?.assets,['IBE.MC','ENEL.MI']);
 assert.equal((await interpretAnalytics('PER forward de Iberdrola','test',{workspace:'lab',now,generate:async()=>({assets:['https://bad.test']})})).comparison,undefined);
 assert.equal(validateLabComparison({...definition,panels:['valuation','risk','earnings','history']}),null);
 assert.equal(validateLabComparison({...definition,assets:['MSFT','..']}),null);
 assert.throws(()=>labComparisonClass({accountAction:'labCompare',definition,uid:'other'}),/parámetros/);
 await assert.rejects(handleLabComparison({accountAction:'labCompare',definition},'',{env:()=>'',rpc:async()=>assert.fail('RPC reached without valid account')}),/Inicia sesión/);
});
test('model budget defaults to Hydrogen, complex uses Carbon, and repeated prompts reuse interpretation',async()=>{
 const models:string[]=[];
 const provider=async(input:RequestInfo|URL)=>{
  models.push(String(input).split('/').at(-1)!.split(':')[0]);
  return Response.json({candidates:[{content:{parts:[{text:'{"assets":["MSFT"]}'}]}}]});
 };
 await analyticsModel('fixture standard with company name','lab-test',provider,{priority:'standard',output:'symbols'});
 await analyticsModel('fixture advanced with company name','lab-test',provider,{priority:'advanced',output:'symbols'});
 await analyticsModel('fixture standard with company name','lab-test',provider,{priority:'standard',output:'symbols'});
 assert.deepEqual(models,['gemini-4-hydrogen','gemini-4-carbon']);
});
test('growth and revisions compare identical fiscal definitions and preserve absent values',()=>{
 const raw=quote('MSFT'),observed=consensusFor('MSFT',raw,new Date(now).toISOString(),now)!;
 assert.equal(observed.target,'2028-01-31');assert.equal(observed.previousTarget,'2027-01-31');assert.equal(observed.currency,'USD');
 assert.ok(Math.abs(observed.growth!-20)<1e-8);assert.ok(Math.abs(observed.revision30!-20)<1e-8);assert.equal(observed.revision90,-25);
 assert.equal(consensusFor('GOOGL',raw,new Date(now).toISOString(),now),null);
 const [previous,next]=raw.earningsTrend.trend;
 const changed={...raw,earningsTrend:{trend:[{...previous,endDate:'2026-01-31'},{...next,epsTrend:{current:0,'30daysAgo':0}}]}};
 assert.equal(consensusFor('MSFT',changed,new Date(now).toISOString(),now)?.growth,null);
 assert.equal(consensusFor('MSFT',changed,new Date(now).toISOString(),now)?.revision30,null);
});
test('published results react only in an explicit session and complete reference calendar',()=>{
 const asset=prices('MSFT',0.4),reference=prices('SPY'),release={day:'2026-11-18',period:'2026-09-30',session:'after' as const};
 const actual=relativeReaction(release,asset,reference)!;
 assert.equal(actual.from,'2026-11-18');assert.equal(actual.through,'2026-11-23');assert.ok(Number.isFinite(actual.one));
 assert.equal(relativeReaction({...release,session:'before'},asset,reference)?.from,'2026-11-17');
 assert.equal(relativeReaction(release,prices('MSFT',0.4,'2026-11-20'),reference)?.five,null);
 assert.equal(relativeReaction(release,asset,prices('SPY',0,null,'EUR')),null);
 const event={symbol:'MSFT',date:release.day,fiscalDateEnding:release.period,epsActual:2.1,epsEstimate:2,hour:'amc',currency:'USD'};
 const rows=comparisonEarnings('MSFT',null,quote('MSFT'),[event],asset,reference,'2026-08-30',now);
 assert.equal(rows.length,1);assert.equal(rows[0].surprise,5.000000000000004);
 assert.ok(rows[0].reactionSources?.length&&rows[0].reaction5!==null);
 const unknown=comparisonEarnings('MSFT',null,quote('MSFT'),[{...event,hour:'unknown'}],asset,reference,'2026-08-30',now)[0];
 assert.equal(unknown.reaction1,null);assert.equal(unknown.surprise,rows[0].surprise);
});
test('comparison preflight returns actual coverage without reading unlicensed archive',async()=>{
 const calls:string[]=[];
 const value=await executeLabComparison(definition,{
  rpc:async()=>assert.fail('Unlicensed archive was read'),env:()=>'',now:()=>now,
  summary:async(symbol)=>symbol==='VRT'?null:quote(symbol),
  fundamentals:async()=>null,
  prices:async symbol=>{calls.push(symbol);return prices(symbol,0.2);},
 });
 assert.deepEqual(value.coverage.valuation?.missing,['VRT']);assert.equal(value.coverage.valuation?.status,'partial');
 assert.equal(value.coverage.expectations?.status,'partial');assert.equal(value.coverage.risk?.status,'ready');
 assert.equal(value.companies[0].publishedPe?.kind,'published');assert.equal(value.companies[0].ntmPe,null);
 assert.equal(value.companies[2].consensus,null);assert.equal(new Set(calls).size,3);assert.equal(calls.length,3);
 const absent=await executeLabComparison({...definition,panels:['history']},{rpc:async()=>assert.fail(),env:()=>'',now:()=>now});
 assert.equal(absent.coverage.history?.status,'unavailable');
});
test('time-stamped historical P/E preserves share class, right flags and nonpositive EPS gaps',()=>{
 const observations=valuationImport(sample(pit,pit,next()),'licensed',false,now);
 assert.equal(observations.length,2);
 const history=valuationHistories(observations,'licensed','2026-01-01','2026-11-27',now).get('GOOGL')!;
 assert.equal(history.exportAllowed,false);assert.equal(history.points[0].multiple,20);assert.equal(history.points[1].multiple,20);
 assert.ok(Math.abs(history.drivers!.multiple)<1e-10);assert.ok(history.drivers!.price>0);assert.ok(history.drivers!.eps<0);
 const bad=valuationImport(sample(pit,next({eps:-1})),'licensed',false,now);
 const withGap=valuationHistories(bad,'licensed','2026-01-01','2026-11-27',now).get('GOOGL')!;
 assert.equal(withGap.points.at(-1)?.multiple,null);assert.equal(withGap.drivers,null);
 for(const mutated of [next({currency:'EUR'}),next({shareBasis:'other'}),next({availableAt:'2026-11-27T23:00:00Z'}),next({closeAt:'2026-11-28T00:00:00Z'})])assert.throws(()=>valuationImport(sample(mutated),'licensed',false,now),/LAB_PIT/);
 assert.throws(()=>valuationImport(sample(pit,{...pit,eps:8}),'licensed',false,now),/LAB_PIT_DUPLICATE/);
 assert.equal(valuationImport(sample({...pit,symbol:'GOOG'}),'licensed',false,now)[0].symbol,'GOOG');
 const newBasis=valuationImport(sample(pit,next({shareBasis:'share-v2',epsShareBasis:'share-v2'})),'licensed',true,now);
 const compatible=valuationHistories(newBasis,'licensed','2026-01-01','2026-11-27',now).get('GOOGL')!;
 assert.equal(compatible.points.length,1);assert.equal(compatible.drivers,null);
});
test('background capture stays inert without rights and validates before writing',async()=>{
 assert.deepEqual(await captureLabConsensus(()=>'',async()=>assert.fail(),now),{status:'disabled',inserted:0});
 const settings:Record<string,string>={MENSORLAB_PIT_PROVIDER:'licensed',MENSORLAB_PIT_STORAGE_ALLOWED:'1',SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_ROLE_KEY:'fixture-only'};
 const calls:string[]=[];
 const request=async(url:RequestInfo|URL,init?:RequestInit)=>{
  calls.push(String(url));
  if(!init?.method)return Response.json(sample(pit));
  const body=JSON.parse(String(init.body));assert.equal(body.op,'ingest');assert.equal(body.payload.observations[0].exportAllowed,false);
  assert.equal(body.payload.readStartedAt,new Date(now).toISOString());return Response.json({inserted:1});
 };
 assert.deepEqual(await captureLabConsensus(key=>settings[key]??'',request,now),{status:'imported',inserted:1});
 assert.equal(calls.length,2);assert.ok(calls.every(url=>url.startsWith('https://example.test/')));
});

test('structured earnings backup supplies dated EPS and confirmed sessions without treating fiscal dates as releases',()=>{
 const value={symbol:'MSFT',quarterlyEarnings:[
  {reportedDate:'2026-11-18',fiscalDateEnding:'2026-09-30',reportedEPS:'2.10',estimatedEPS:'2.00',reportTime:'pre-market'},
  {reportedDate:'2027-01-01',fiscalDateEnding:'2026-12-31',reportedEPS:'3',estimatedEPS:'2.00',reportTime:'post-market'},
 ]};
 const reported=alphaVantageEarningsRows('MSFT',value,'2026-11-27');
 assert.equal(reported.length,1);assert.equal(alphaVantageEarningsRows('VRT',value,'2026-11-27').length,0);
 const summary={...quote('MSFT'),earningsHistory:{history:[{quarter:{fmt:'2026-09-30'},epsActual:{raw:2.1},epsEstimate:{raw:2}}]}};
 const rows=comparisonEarnings('MSFT',null,summary,reported,prices('MSFT',0.3),prices('SPY'),'2026-08-30',now);
 assert.equal(rows.length,1);assert.equal(rows[0].date,'2026-11-18');
 assert.equal(rows[0].period,'2026-09-30');assert.equal(rows[0].session,'before');
 assert.equal(rows[0].reactionFrom,'2026-11-17');assert.ok(rows[0].reactionSources?.some(source=>source.label.includes('Alpha Vantage')));
 assert.equal(rows[0].source.label,'Alpha Vantage · resultados publicados');
});
