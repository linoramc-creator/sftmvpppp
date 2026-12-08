import test from 'node:test';
import assert from 'node:assert/strict';
import {classify} from '../supabase/functions/analyze-ticker/beta-security.ts';
import {parsePublisherRss} from '../supabase/functions/analyze-ticker/news-sources.ts';
import {diverseFeedNews,buildNewsDesk,selectFeedNews,marketRelevantLocal} from '../supabase/functions/analyze-ticker/feed-news-topics.ts';
import {sectorFlowReport,schwabSectorViews,FLOW_REPORTS} from '../supabase/functions/analyze-ticker/sector-trends-evidence.ts';
import {normalizeSectorFilings,TRACKED_MANAGERS} from '../supabase/functions/analyze-ticker/sector-trends-institutions.ts';
import {sectorPriceTrack} from '../supabase/functions/analyze-ticker/sector-trends.ts';
import {TREND_SECTORS} from '../supabase/functions/analyze-ticker/sector-trends-types.ts';
import type {History} from '../supabase/functions/analyze-ticker/relative-comparison.ts';
import type {Article} from '../supabase/functions/analyze-ticker/panels.ts';

const now=Date.parse('2026-12-08T19:00:00Z'),day=86400000;
test('trends endpoint accepts only the authenticated fixed data route',()=>{
 assert.equal(classify({panel:'sectorTrends'}).request_class,'data');
 assert.throws(()=>classify({panel:'sectorTrends',symbols:['AAA']}),/inválida/i);
 assert.throws(()=>classify({panel:'sectorTrends',url:'https://example.test/'}),/inválida/i);
});

test('open publisher sources and Atom preserve dates, while portfolio stories remain excluded',()=>{
 const feed='<feed><entry><title>FDA approves a clinical therapy following positive trials</title><link rel="alternate" href="https://www.biopharmadive.com/news/clinical/"/><published>2026-12-08T18:20:00Z</published><summary>Approval follows new data.</summary></entry></feed>';
 const rows=parsePublisherRss(feed,now);
 assert.equal(rows[0].source,'BioPharma Dive');
 assert.equal(rows[0].publishedAt,'2026-12-08T18:20:00.000Z');
 assert.ok(marketRelevantLocal(rows[0]));
 assert.ok(!marketRelevantLocal({...rows[0],url:'https://www.marketwatch.com/story/personal-money',title:'My brother will inherit his money',excerpt:''}));
 const desk=buildNewsDesk([],[],rows,40,now);
 assert.equal(selectFeedNews(desk,'sector','us','health','FDA',now).length,1);
 assert.equal(selectFeedNews(desk,'latest','','','',now).length,1);
});

test('front page reserves capacity for independent sources and limits restricted sources',()=>{
 const story=(i:number,host:string):Article=>({title:'Noticia sectorial número '+i,url:'https://'+host+'/articulo/'+i,source:host,date:'2026-12-08'});
 const stories=[...Array.from({length:10},(_,i)=>story(i,'www.cnbc.com')),...Array.from({length:10},(_,i)=>story(i,'www.ft.com')),...['www.bankingdive.com','www.biopharmadive.com','www.retaildive.com','www.eia.gov','www.manufacturingdive.com','www.dw.com'].map((host,i)=>story(i,host))];
 const result=diverseFeedNews(stories,12);
 assert.equal(result.length,12);
 assert.equal(result.filter(row=>row.source==='www.cnbc.com').length,3);
 assert.equal(result.filter(row=>row.source==='www.ft.com').length,3);
 assert.equal(new Set(result.map(row=>row.source)).size,8);
});

const flows=(currency='In millions ($)',month='November')=>'<h1>ETF flow research</h1><p>Figure 4: Sector flows</p><table><tr><th>'+currency+'</th><th>'+month+'</th><th>Trailing 3-Month</th></tr>'+TREND_SECTORS.map((item,index)=>'<tr><td>'+item.labels[0]+'</td><td>'+(index===2?'–':index===1?'(400)':'1,200')+'</td><td>425</td></tr>').join('')+'</table><p>Source: State Street Investment Management as of November 30, 2026.</p>';
test('monthly flows require the real report period, unit and official source, and keep unavailable cells null',()=>{
 const value=sectorFlowReport(flows(),FLOW_REPORTS[0],now)!;
 assert.equal(value.source.asOf,'2026-11-30');
 assert.equal(Object.keys(value.values).length,11);
 assert.equal(value.values.XLK?.oneMonth,1200);
 assert.equal(value.values.XLC?.oneMonth,-400);
 assert.equal(value.values.XLY?.oneMonth,null);
 assert.equal(sectorFlowReport(flows('In millions (€)'),FLOW_REPORTS[0],now),null);
 assert.equal(sectorFlowReport(flows('In millions ($)','October'),FLOW_REPORTS[0],now),null);
 assert.equal(sectorFlowReport(flows(),'https://example.test/insights/sectors',now),null);
});
test('professional sector opinions retain their explicit date and recognized analyst source',()=>{
 const markup='<h1>Sector Views: Monthly Stock Sector Outlook</h1><p>December 4, 2026<span>•</span><strong>Schwab Center for Financial Research</strong></p>'+TREND_SECTORS.map(item=>'<h3>'+item.labels.at(-1)+' sector (rating: Neutral)</h3>').join('');
 const result=schwabSectorViews(markup,now);
 assert.equal(Object.keys(result?.values??{}).length,11);
 assert.equal(result?.values.XLF,'neutral');
 assert.equal(result?.source.asOf,'2026-12-04');
 assert.equal(schwabSectorViews(markup.replace('Schwab Center for Financial Research','Example Research'),now),null);
});

test('comparative momentum requires identical closes and sector ETF activity stays separate from fund flows',()=>{
 const dates=Array.from({length:80},(_,i)=>new Date(now-(80-i)*day).toISOString().slice(0,10));
 const history=(symbol:string,step:number):History=>({symbol,kind:'etf',currency:'USD',dates,closes:dates.map((_,i)=>100+i*step),raw:dates.map((_,i)=>100+i*step),volumes:dates.map(()=>100000)});
 const etf=history('XLK',1),spy=history('SPY',0.5),result=sectorPriceTrack('XLK',etf,spy,now)!;
 assert.ok(result.relative20!==null&&result.relative20>0);
 assert.ok(result.relative63!==null&&result.relative63>0);
 assert.equal(result.points[0].value,100);
 assert.ok(result.volatility20!==null&&result.turnover20!==null);
 assert.equal(sectorPriceTrack('XLK',{...etf,volumes:dates.map(()=>null)},spy,now)?.turnover20,null);
 assert.equal(sectorPriceTrack('XLK',etf,{...spy,dates:dates.slice(0,-1)},now)?.relative20,null);
 assert.equal(sectorPriceTrack('XLF',etf,spy,now),null);
});

test('13F compares consecutive quarters, counts shares separately from options and leaves undisclosed positions null',()=>{
 const manager=TRACKED_MANAGERS[0],filing=(period:string,accession:string,cusip:string,shares:number,put_call:string|null=null)=>({filer_cik:manager.cik,period,filing_date:period==='2026-09-30'?'2026-11-16':'2026-08-15',accession_number:accession,form_type:'13F-HR',shares_or_principal_type:'SH',shares_or_principal_amount:shares,market_value:shares*100,put_call,cusip,filing_url:'https://www.sec.gov/Archives/edgar/data/1350694/'+accession+'.txt'});
 const current='0001350694-26-000004',previous='0001350694-26-000003';
 const rows=[
  filing('2026-09-30',current,'81369Y803',210),
  filing('2026-09-30',current,'81369Y803',800,'Call'),
  filing('2026-09-30',current,'81369Y605',100),
  filing('2026-09-30',current,'594918104',90),
  filing('2026-06-30',previous,'594918104',70),
  filing('2026-06-30',previous,'81369Y803',140),
 ];
 const out=normalizeSectorFilings(manager,rows,true,now)!;
 assert.equal(out.asOf,'2026-09-30');assert.equal(out.previousPeriod,'2026-06-30');
 assert.deepEqual(out.exposures.find(item=>item.symbol==='XLK'),{sector:'XLK',symbol:'XLK',shares:210,previousShares:140,reportedValue:21000});
 assert.equal(out.exposures.find(item=>item.symbol==='XLF')?.previousShares,null);
 assert.deepEqual(out.exposures.find(item=>item.symbol==='MSFT'),{sector:'XLK',symbol:'MSFT',shares:90,previousShares:70,reportedValue:9000});
 assert.equal(normalizeSectorFilings(manager,rows,false,now),null);
 assert.equal(normalizeSectorFilings(manager,[...rows,{...rows[0],form_type:'13F-HR/A'}],true,now),null);
});
