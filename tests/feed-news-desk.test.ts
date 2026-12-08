import assert from 'node:assert/strict';
import test from 'node:test';
import {buildNewsDesk,classifyFeedNews,isFeedBreaking,marketRelevantLocal,selectFeedNews} from '../supabase/functions/analyze-ticker/feed-news-topics.ts';
import type {Article} from '../supabase/functions/analyze-ticker/panels.ts';

const now=Date.parse('2026-11-29T16:00:00Z');
const article=(title:string,url:string,mins=30,excerpt=''):Article=>({title,url,source:new URL(url).hostname,publishedAt:new Date(now-mins*60000).toISOString(),date:'2026-11-29',excerpt});

test('local title relevance preserves market news and removes general-interest geopolitics and promotional pieces',()=>{
 const policy=article('Federal Reserve cuts interest rates by 25 basis points','https://www.federalreserve.gov/newsevents/pressreleases/test.htm');
 const energy=article('Texas regulators approve pipeline for LNG exports','https://www.utilitydive.com/news/energy/');
 const offTopic=article('School board invites community to annual fundraising gala','https://www.texastribune.org/topics/community/');
 assert.ok(marketRelevantLocal(policy));assert.ok(marketRelevantLocal(energy));assert.equal(marketRelevantLocal(offTopic),false);
 assert.deepEqual(classifyFeedNews(policy).topics,['macro']);assert.ok(classifyFeedNews(energy).sectors.includes('energy'));
});
test('filter combines material recency, originating region and sector and never gives date-only stories breaking status',()=>{
 const tech=article('European chipmaker cuts earnings guidance as costs rise','https://www.euronews.com/business/chips');
 const old={...article('Chipmaker upgrades earnings guidance','https://www.euronews.com/business/older',121)};
 const noTime={...tech,publishedAt:undefined};
 const teaser=article('Everything you need to know about semiconductor earnings before next week','https://www.euronews.com/business/teaser');
 assert.ok(isFeedBreaking(tech,now));assert.equal(isFeedBreaking(old,now),false);assert.equal(isFeedBreaking(noTime,now),false);assert.equal(isFeedBreaking(teaser,now),false);
 assert.deepEqual(selectFeedNews([tech,old,noTime,teaser],'breaking','europe','technology','chipmaker',now),[tech]);
});
test('preserves enriched entries and deduplicates tracking links while excluding non-financial war articles',()=>{
 const main=article('US Treasury yields fall as inflation slows','https://www.cnbc.com/markets/take');
 const title={...main,url:main.url+'?tracking=1',keyPoints:undefined};
 const geo=article('EU announces Russian oil sanctions as Brent rises and shares move','https://www.euronews.com/business/sanctions',25);
 const noise=article('Children flee fighting amid humanitarian crisis','https://www.bbc.com/news/world/story',15);
 const enriched={...main,keyPoints:['Los rendimientos cayeron.']};
 const desk=buildNewsDesk([enriched],[],[title,noise,geo],54,now);
 assert.equal(desk.filter(row=>row.title===main.title).length,1);
 assert.deepEqual(desk.find(row=>row.title===main.title)?.keyPoints,enriched.keyPoints);
 assert.equal(desk.some(row=>row.url===noise.url),false);
 assert.deepEqual(selectFeedNews(desk,'geo','','','',now).map(row=>row.url),[geo.url]);
});

test('sector specialists contribute concrete banking, real estate and utility developments',()=>{
 const updates=[
  article('Illinois credit union to buy Chicago-area bank','https://www.bankingdive.com/news/credit-union-bank/'),
  article('Mortgage REIT to be delisted from NYSE','https://www.bisnow.com/news/national/mortgage-reit'),
  article('PPL utilities disclose 19% cost increase for Kentucky gas-fired power project','https://www.utilitydive.com/news/power-project/'),
 ];
 const promotion=article('Sponsored content: New REIT to be delisted from NYSE','https://www.bisnow.com/studio-b/promotion');
 const desk=buildNewsDesk([],[],[...updates,promotion],54,now);
 for(const [index,sector] of (['financials','realEstate','utilities'] as const).entries()){
  const result=desk.find(row=>row.url===updates[index].url);
  assert.ok(result?.classification?.sectors.includes(sector));
  assert.ok(result.classification.material);
 }
 assert.equal(desk.some(row=>row.url===promotion.url),false);
});
