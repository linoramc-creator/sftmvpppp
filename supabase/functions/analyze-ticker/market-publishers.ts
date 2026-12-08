// Official feeds that supply market or industry reporting at a useful cadence.
export const MARKET_PUBLISHERS=[
 {host:'ft.com',name:'Financial Times',region:'europe',open:false,feeds:['https://www.ft.com/markets?format=rss','https://www.ft.com/companies?format=rss']},
 {host:'bloomberg.com',name:'Bloomberg',region:'international',open:false,feeds:['https://www.bloomberg.com/feeds/markets/news.rss']},
 {host:'marketwatch.com',name:'MarketWatch',region:'us',open:false,feeds:['https://feeds.content.dowjones.io/public/rss/mw_topstories']},
 {host:'lemonde.fr',name:'Le Monde Économie',region:'europe',open:false,feeds:['https://www.lemonde.fr/economie/rss_full.xml']},
 {host:'dw.com',name:'Deutsche Welle',region:'europe',open:true,feeds:['https://rss.dw.com/xml/rss-en-bus']},
 {host:'retaildive.com',name:'Retail Dive',region:'us',open:true,sector:'consumer',feeds:['https://www.retaildive.com/feeds/news/']},
 {host:'biopharmadive.com',name:'BioPharma Dive',region:'us',open:true,sector:'health',feeds:['https://www.biopharmadive.com/feeds/news/']},
 {host:'bankingdive.com',name:'Banking Dive',region:'us',open:true,sector:'financials',feeds:['https://www.bankingdive.com/feeds/news/']},
 {host:'manufacturingdive.com',name:'Manufacturing Dive',region:'us',open:true,sector:'industrials',feeds:['https://www.manufacturingdive.com/feeds/news/']},
 {host:'supplychaindive.com',name:'Supply Chain Dive',region:'us',open:true,sector:'industrials',feeds:['https://www.supplychaindive.com/feeds/news/']},
 {host:'utilitydive.com',name:'Utility Dive',region:'us',open:true,sector:'utilities',feeds:['https://www.utilitydive.com/feeds/news/']},
 {host:'bisnow.com',name:'Bisnow',region:'us',open:true,sector:'realEstate',feeds:['https://www.bisnow.com/rss-feed/national']},
 {host:'eia.gov',name:'U.S. Energy Information Administration',region:'us',open:true,sector:'energy',feeds:['https://www.eia.gov/rss/todayinenergy.xml']},
] as const;

export const marketPublisher=(host:string)=>MARKET_PUBLISHERS.find(item=>host===item.host||host.endsWith('.'+item.host));
