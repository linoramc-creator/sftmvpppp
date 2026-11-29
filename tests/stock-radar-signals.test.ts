import assert from 'node:assert/strict';
import test from 'node:test';
import {radarMarketSignals,radarRelative,radarScore} from '../supabase/functions/analyze-ticker/stock-radar-signals.ts';
import type {StockRadarHistory} from '../supabase/functions/analyze-ticker/stock-research-radar.ts';

const make=(symbol:string,step:number):StockRadarHistory=>({symbol,currency:'USD',points:Array.from({length:140},(_,i)=>({date:new Date(Date.parse('2026-01-01')+86400000*i).toISOString().slice(0,10),
 close:100+i*step,adjustedClose:100+i*step,volume:i===139?2000:1000}))});

test('uses synchronous dates in relative performance and reports insufficient coverage explicitly',()=>{
 const asset=make('AAA',2),bench=make('SPY',1);
 const relative=radarRelative(asset,bench,3);
 assert.ok(relative&&relative.value>0&&relative.returns>=45);
 assert.equal(radarRelative(asset,{...bench,points:bench.points.slice(0,-1)},3),null);
 assert.equal(radarRelative(asset,{...bench,currency:'EUR'},3),null);
 assert.equal(radarRelative(asset,bench,6),null);
});
test('uses share volumes in liquidity and separates zero drawdown from missing risk',()=>{
 const asset=make('AAA',1);
 const latest=radarMarketSignals(asset);
 assert.equal(latest.drawdown,0);assert.equal(latest.volumeRatio,2);
 assert.equal(latest.cash,asset.points.slice(-20).reduce((sum,p)=>sum+p.close*p.volume!,0)/20);
 const missing=radarMarketSignals({...asset,points:asset.points.slice(-10)});
 assert.equal(missing.cash,null);assert.equal(missing.volatility,null);assert.equal(missing.drawdown,null);
 assert.equal(radarScore(30,25,1.5,null,null,null,null).value,null);
 const relative=radarRelative(asset,make('SPY',.5),3);
 assert.ok(relative);assert.ok(radarScore(30,25,1.5,relative,relative,0,15).value!>70);
});
