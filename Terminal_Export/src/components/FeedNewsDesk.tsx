
import {useEffect,useMemo,useState} from 'react';
import {ChevronDown,Search,SlidersHorizontal,Zap} from 'lucide-react';
import {NewsCards} from './FeedCards';
import {usePanelActive} from './KeepPanel';
import type {MarketFeed} from '../../../supabase/functions/analyze-ticker/panels';
import {FEED_NEWS_FILTERS,FEED_NEWS_SECTORS,selectFeedNews,type FeedNewsFilter,type FeedNewsRegion} from '../../../supabase/functions/analyze-ticker/feed-news-topics';

const filters=Object.entries(FEED_NEWS_FILTERS) as [FeedNewsFilter,string][];
const regions={'':'Todas las fuentes',us:'EE. UU.',europe:'Europa',international:'Internacionales'};
const field='w-full rounded-md border border-slate-700/65 bg-[#0a0e15] px-3 py-2 text-[11px] text-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60';
const step=8;
type Sector=''|keyof typeof FEED_NEWS_SECTORS;

export default function FeedNewsDesk({feed}:{feed:MarketFeed}){
 const active=usePanelActive();
 const [filter,setFilter]=useState<FeedNewsFilter>('all'),[region,setRegion]=useState<''|FeedNewsRegion>(''),[sector,setSector]=useState<Sector>(''),[search,setSearch]=useState(''),[page,setPage]=useState(1),[now,setNow]=useState(Date.now);
 useEffect(()=>{
  if(!active)return;
  setNow(Date.now());
  const timer=window.setInterval(()=>setNow(Date.now()),60000);
  return()=>window.clearInterval(timer);
 },[active]);
 const desk=useMemo(()=>feed.newsDesk??[...feed.headlines,...(feed.geopolitics??[])],[feed]);
 const home=filter==='all'&&!region&&!sector&&!search.trim();
 const rows=useMemo(()=>selectFeedNews(desk,filter,region,sector,search,now),[desk,filter,region,sector,search,now]);
 const breaking=useMemo(()=>selectFeedNews(desk,'breaking','','','',now).length,[desk,now]);
 const items=home?feed.headlines:rows;
 const published=Date.parse(feed.fetchedAt);
 function tab(value:FeedNewsFilter){
  setFilter(value);setPage(1);
  if(value!=='sector')setSector('');
 }
 function reset(){setFilter('all');setRegion('');setSector('');setSearch('');setPage(1);}
 return <div className="min-w-0 space-y-4">
  <section className="min-w-0 border border-border bg-card p-4" aria-label="Noticias del feed">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <h3 className="text-xs font-semibold tracking-wider text-section-heading">NOTICIAS</h3>
    {Number.isFinite(published)&&<time dateTime={feed.fetchedAt} className="text-[10px] tabular-nums text-slate-500">Actualizado {new Date(published).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})}</time>}
   </div>
   <div role="group" aria-label="Categoría de noticias" className="my-4 flex flex-wrap gap-1.5 border-b border-border pb-3">
    {filters.map(([value,label])=><button key={value} type="button" aria-pressed={filter===value} onClick={()=>tab(value)} className={'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60 '+(filter===value?'border-blue-400/25 bg-blue-400/10 text-blue-100':'border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200')}>{value==='breaking'&&<Zap size={11} aria-hidden="true"/>}{label}{value==='breaking'&&breaking>0&&<span className="rounded px-1 text-[9px] tabular-nums text-blue-200">{breaking}</span>}</button>)}
   </div>
   <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_125px_145px]">
    <label className="relative"><span className="sr-only">Buscar noticias</span><Search size={13} aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 text-slate-500"/><input type="search" placeholder="Buscar titulares o medios" maxLength={80} value={search} onChange={event=>{setSearch(event.target.value);setPage(1);}} className={field+' pl-8'}/></label>
    <select aria-label="Origen del medio" value={region} onChange={event=>{setRegion(event.target.value as ''|FeedNewsRegion);setPage(1);}} className={field}>{Object.entries(regions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
    <select aria-label="Sector de las noticias" value={sector} onChange={event=>{setSector(event.target.value as Sector);setPage(1);}} className={field}><option value="">Todos los sectores</option>{Object.entries(FEED_NEWS_SECTORS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
   </div>
   <div className="mt-4 flex min-h-6 flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
    <p role="status">{home?'Portadas del día':items.length+' resultado'+(items.length===1?'':'s')}{filter==='breaking'?' · últimas 2 horas':''}</p>
    {!home&&<button onClick={reset} className="inline-flex items-center gap-1.5 text-slate-400 underline-offset-4 hover:text-slate-200 hover:underline"><SlidersHorizontal size={11}/>Restablecer filtros</button>}
   </div>
   {items.length?<div className="mt-2.5"><NewsCards articles={items.slice(0,page*step)} geo={filter==='geo'} compact={!home}/></div>:<p className="mt-2.5 rounded-lg border border-slate-800/80 px-4 py-6 text-xs text-slate-400">{filter==='breaking'?'Sin novedades materiales verificadas en las últimas dos horas.':'Sin noticias verificadas con esos filtros.'}</p>}
   {items.length>page*step&&<button type="button" onClick={()=>setPage(value=>value+1)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 px-3 py-2.5 text-[11px] text-slate-400 hover:border-slate-600 hover:text-slate-100">Ver más noticias <ChevronDown size={12}/></button>}
  </section>
  {home&&!!feed.geopolitics?.length&&<section aria-label="Geopolítica de mercado" className="min-w-0 border border-border bg-card p-4">
   <div className="mb-4 flex items-center justify-between gap-3"><h3 className="text-xs font-semibold tracking-wider text-section-heading">GEOPOLÍTICA DE MERCADO</h3><button type="button" onClick={()=>tab('geo')} className="text-[11px] text-blue-300 hover:underline">Ver todas</button></div>
   <NewsCards articles={feed.geopolitics.slice(0,4)} geo compact/>
  </section>}
 </div>;
}
