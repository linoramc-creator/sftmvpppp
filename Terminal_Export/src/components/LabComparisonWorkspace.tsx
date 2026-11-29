import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowRight,Bookmark,Check,ChevronDown,RefreshCw,Search,Trash2} from 'lucide-react';
import {usePanelActive} from './KeepPanel';
import LabComparisonPanels from './LabComparisonPanels';
import {labRequestIdentity} from '@/lib/mensorlab-api';
import {
 COMPARISON_DEFAULT,LAB_PANELS,LAB_RANGES,LAB_REFERENCES,labCompare,labCompareDelete,labCompareList,
 labCompareSave,parseLabSymbols,validateLabComparison,comparisonDate,statusLabel,
 type LabComparison,type LabComparisonDefinition,type LabPanel,type LabSavedComparison,
} from '@/lib/lab-comparison-api';

const action='inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/75 disabled:cursor-not-allowed disabled:opacity-40';
const primary=action+' bg-slate-100 text-slate-950 hover:bg-white';
const secondary=action+' border border-slate-700/80 text-slate-200 hover:border-slate-500 hover:bg-slate-800/40';
const input='min-h-10 w-full min-w-0 rounded-lg border border-slate-700/65 bg-[#101215] px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus-visible:border-blue-300/65 disabled:opacity-50';
const examples:{label:string;assets:string[];panels:LabPanel[];reference:LabComparisonDefinition['reference']}[]=[
 {label:'Valoración y riesgo',assets:['GOOGL','MSFT','VRT'],panels:['valuation','expectations','risk'],reference:'SPY'},
 {label:'Reacción a resultados',assets:['GOOGL','MSFT','NVDA'],panels:['earnings','expectations'],reference:'QQQ'},
 {label:'Evolución del PER NTM',assets:['GOOGL','MSFT'],panels:['history'],reference:'SPY'},
];
export type ComparisonSelection={id:string;definition:LabComparisonDefinition};

export default function LabComparisonWorkspace({selection}:{selection:ComparisonSelection|null}){
 const active=usePanelActive();
 const [draft,setDraft]=useState(COMPARISON_DEFAULT),[symbols,setSymbols]=useState(''),[result,setResult]=useState<LabComparison|null>(null),[visible,setVisible]=useState(false);
 const [phase,setPhase]=useState(''),[error,setError]=useState(''),[items,setItems]=useState<LabSavedComparison[]>([]),[listError,setListError]=useState('');
 const [selected,setSelected]=useState<LabSavedComparison|null>(null),[name,setName]=useState(''),[saveOpen,setSaveOpen]=useState(false),[confirm,setConfirm]=useState(false),[saved,setSaved]=useState(false);
 const command=useRef<AbortController|null>(null),consumed=useRef(''),loaded=useRef(false),saveId=useRef<{key:string;id:string}|null>(null);
 const current=validateLabComparison({...draft,assets:parseLabSymbols(symbols)});
 const dirty=!!result&&JSON.stringify(current)!==JSON.stringify(result.definition),showing=dirty?null:result,ready=!!(showing&&showing.definition.panels.some(panel=>!!showing.coverage[panel]?.covered.length));
 const businessPanels=current?.panels??draft.panels;

 const operate=useCallback(async(label:string,execute:(signal:AbortSignal)=>Promise<void>)=>{
  if(command.current)return;
  const controller=new AbortController();command.current=controller;setPhase(label);setError('');setSaved(false);
  try{await execute(controller.signal);}
  catch(cause){if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'No se pudo completar la solicitud.');}
  finally{if(command.current===controller){command.current=null;setPhase('');}}
 },[]);
 useEffect(()=>()=>{command.current?.abort();command.current=null;},[]);
 const run=useCallback((definition:LabComparisonDefinition,reveal=false)=>operate('Comprobando datos de mercado…',async signal=>{
  setVisible(false);setResult(null);
  const data=await labCompare(definition,signal);
  if(!signal.aborted){setResult(data);setVisible(reveal);}
 }),[operate]);
 useEffect(()=>{
  if(!active||!selection||consumed.current===selection.id||phase)return;
  consumed.current=selection.id;setDraft(selection.definition);setSymbols(selection.definition.assets.join(', '));setSelected(null);setName('');setSaveOpen(false);setConfirm(false);
  void run(selection.definition,true);
 },[active,selection,phase,run]);
 const [listRetry,setListRetry]=useState(0);
 useEffect(()=>{
  if(!active||loaded.current)return;
  const controller=new AbortController();
  labCompareList(controller.signal).then(({items})=>{
   if(!controller.signal.aborted){loaded.current=true;setItems(items);setListError('');}
  }).catch(()=>{if(!controller.signal.aborted)setListError('No se pudieron cargar tus comparativas.');});
  return()=>controller.abort();
 },[active,listRetry]);

 function apply(definition:LabComparisonDefinition,item:LabSavedComparison|null=null){
  setDraft(definition);setSymbols(definition.assets.join(', '));setSelected(item);setName(item?.name??'');setSaveOpen(false);setConfirm(false);
  void run(definition,!!item);
 }
 function submit(event:FormEvent){
  event.preventDefault();if(current)void run(current,visible&&!!showing);
 }
 function save(event:FormEvent){
  event.preventDefault();if(!current||!name.trim()||!showing)return;
  const definition=current,label=name.trim();
  saveId.current=labRequestIdentity(saveId.current,JSON.stringify({definition,label}));
  const identity=selected?{id:selected.id,revision:selected.revision}:{requestId:saveId.current.id};
  void operate('Guardando comparativa…',async signal=>{
   const item=await labCompareSave({definition,name:label,...identity},signal);
   if(!signal.aborted){setSelected(item);setItems(previous=>[item,...previous.filter(other=>other.id!==item.id)]);setSaveOpen(false);setSaved(true);}
  });
 }
 function remove(){
  if(!selected)return;
  void operate('Eliminando comparativa…',async signal=>{
   await labCompareDelete(selected,signal);
   if(!signal.aborted){setItems(previous=>previous.filter(item=>item.id!==selected.id));setSelected(null);setName('');setConfirm(false);saveId.current=null;}
  });
 }
 function toggle(panel:LabPanel){
  setDraft(previous=>{
   const values=previous.panels;
   if(values.includes(panel))return values.length>1?{...previous,panels:values.filter(value=>value!==panel)}:previous;
   return values.length<3?{...previous,panels:[...values,panel]}:previous;
  });
 }
 const busy=!!phase;

 return <div className="space-y-5 py-5 sm:py-7">
  <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d10]">
   <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 p-5 sm:p-7">
    <div><h2 className="text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Valoración y resultados</h2>
     <p className="mt-1.5 text-sm leading-relaxed text-slate-400">Compara múltiplos, cambios en las expectativas y reacción a resultados.</p></div>
    <div className="flex flex-wrap gap-2">
     {showing&&<button type="button" className={secondary} disabled={busy} aria-expanded={saveOpen} onClick={()=>{setSaveOpen(!saveOpen);setName(selected?.name??showing.definition.assets.join(' / '));setSaved(false);}}><Bookmark size={15}/>{selected?'Guardar cambios':'Guardar comparativa'}</button>}
     <details className="group relative">
      <summary className={secondary+' cursor-pointer list-none [&::-webkit-details-marker]:hidden'}><Bookmark size={15}/>Guardadas<ChevronDown size={13} className="transition-transform group-open:rotate-180"/></summary>
      <div className="absolute right-0 top-full z-20 mt-2 max-h-80 w-[min(18rem,77vw)] overflow-auto rounded-xl border border-slate-700 bg-[#13161a] p-2 shadow-xl">
       {listError?<div className="p-2 text-sm text-slate-400">{listError} <button type="button" className="text-blue-200 underline" onClick={()=>setListRetry(value=>value+1)}>Reintentar</button></div>:
        items.length===0?<p className="p-2 text-sm text-slate-400">{loaded.current?'Aún no hay comparativas guardadas.':'Cargando comparativas…'}</p>:
        items.map(item=><button key={item.id} type="button" aria-current={selected?.id===item.id?'true':undefined} className="block w-full min-w-0 rounded-md px-3 py-2.5 text-left text-sm text-slate-100 hover:bg-white/10 focus-visible:bg-white/10 aria-[current=true]:bg-white/10" disabled={busy} onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');apply(item.definition,item);}}><span className="block break-words">{item.name}</span><span className="mt-0.5 block text-xs text-slate-400">{item.definition.assets.join(' · ')}</span></button>)}
      </div>
     </details>
    </div>
   </div>
   <div className="space-y-4 p-5 sm:p-7">
    {selected&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[.035] px-3 py-2.5 text-sm"><span className="min-w-0 break-words text-slate-300">{selected.name}</span><button aria-label={'Eliminar '+selected.name} title="Eliminar comparativa" type="button" onClick={()=>setConfirm(true)} disabled={busy} className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-rose-200"><Trash2 size={15}/></button></div>}
    {confirm&&selected&&<div role="group" aria-label="Confirmar eliminación" className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-200/20 p-3 text-sm"><span className="mr-auto">¿Eliminar {selected.name}?</span><button type="button" onClick={()=>setConfirm(false)} className={secondary}>Cancelar</button><button type="button" onClick={remove} className={secondary+' text-rose-200'} disabled={busy}>Eliminar comparativa</button></div>}
    {saveOpen&&<form onSubmit={save} className="flex flex-wrap items-end gap-2 rounded-lg border border-white/10 p-3"><label className="min-w-[180px] flex-1 space-y-1.5 text-xs font-medium text-slate-300">Nombre de la comparativa<input className={input} value={name} onChange={event=>setName(event.target.value)} required maxLength={100}/></label><button type="button" className={secondary} onClick={()=>setSaveOpen(false)}>Cancelar</button><button type="submit" className={primary} disabled={!name.trim()||busy||!showing}>Guardar</button></form>}
    {saved&&<p role="status" className="flex items-center gap-2 text-sm text-slate-300"><Check size={15} className="text-blue-200"/>Comparativa guardada</p>}
    <form onSubmit={submit} className="space-y-4">
     <div className="grid gap-3 md:grid-cols-[minmax(10rem,1.3fr)_minmax(8rem,.6fr)_minmax(12rem,1fr)]">
      <label className="space-y-1.5 text-xs font-medium text-slate-300">Activos <span className="font-normal text-slate-500">· hasta 8</span><input className={input} value={symbols} onChange={event=>setSymbols(event.target.value)} disabled={busy} placeholder="GOOGL, MSFT, VRT" maxLength={240}/></label>
      <label className="space-y-1.5 text-xs font-medium text-slate-300">Periodo<select className={input} disabled={busy} value={draft.range} onChange={event=>setDraft({...draft,range:event.target.value as LabComparisonDefinition['range']})}>{Object.entries(LAB_RANGES).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1.5 text-xs font-medium text-slate-300">Referencia para resultados<select className={input} disabled={busy||!draft.panels.includes('earnings')} value={draft.reference} onChange={event=>setDraft({...draft,reference:event.target.value as LabComparisonDefinition['reference']})}>{Object.entries(LAB_REFERENCES).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     </div>
     <fieldset className="space-y-2" disabled={busy}><legend className="text-xs font-medium text-slate-300">Paneles <span className="font-normal text-slate-500">· {businessPanels.length}/3</span></legend>
      <div className="flex flex-wrap gap-2">{Object.entries(LAB_PANELS).map(([key,label])=>{
       const id=key as LabPanel,pressed=businessPanels.includes(id);
       return <button key={id} type="button" aria-pressed={pressed} className={'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-300/70 disabled:opacity-40 '+(pressed?'border-blue-200/30 bg-blue-200/[.08] text-blue-100':'border-white/10 text-slate-400 hover:border-white/25 hover:text-white')} disabled={!pressed&&businessPanels.length===3||pressed&&businessPanels.length===1} onClick={()=>toggle(id)}>{pressed&&<Check size={12}/>} {label}</button>;
      })}</div>
     </fieldset>
     <div className="flex flex-wrap items-center gap-2.5">
      <button type="submit" className={primary} disabled={!current||busy}>{showing?<RefreshCw size={15}/>:<Search size={15}/>} {showing?'Actualizar datos':'Comprobar cobertura'}</button>
      {ready&&!visible&&<button type="button" className={secondary} onClick={()=>setVisible(true)}>Ver gráficos<ArrowRight size={15}/></button>}
      {phase&&<span role="status" className="inline-flex items-center gap-2 text-sm text-slate-400"><RefreshCw size={14} className="motion-safe:animate-spin"/>{phase}</span>}
      {!busy&&dirty&&<span className="text-xs text-slate-400">Comprueba la cobertura de la selección modificada.</span>}
      {!!symbols.trim()&&!current&&<span className="text-xs text-slate-400">Introduce hasta ocho tickers válidos, separados por comas.</span>}
     </div>
    </form>
    {error&&<p role="alert" className="rounded-lg border border-rose-200/20 bg-rose-200/[.035] p-3 text-sm text-rose-200">{error}</p>}
    {!showing&&!busy&&<div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4"><span className="mr-1 text-xs text-slate-400">Plantillas</span>{examples.map(example=><button className="rounded-full bg-white/[.045] px-3 py-1.5 text-xs text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60" key={example.label} type="button" onClick={()=>apply({...COMPARISON_DEFAULT,panels:example.panels,assets:example.assets,reference:example.reference})}>{example.label}</button>)}</div>}
   </div>
  </section>
  {showing&&<section aria-label="Cobertura de la comparativa" className="rounded-2xl border border-white/10 bg-[#0b0d10] p-4 sm:p-5">
   <div className="mb-3.5 flex flex-wrap items-center justify-between gap-1.5"><h3 className="text-sm font-semibold text-white">Cobertura</h3><p className="text-xs text-slate-400">Consulta del {comparisonDate(showing.checkedAt,true)}</p></div>
   <div className="grid gap-2.5 md:grid-cols-3">{showing.definition.panels.map(panel=>{
    const item=showing.coverage[panel];if(!item)return null;
    return <article key={panel} className="min-w-0 rounded-xl border border-white/[.08] bg-[#101216] px-3.5 py-3">
     <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h4 className="text-sm font-medium text-slate-100">{LAB_PANELS[panel]}</h4><span className={'rounded-md px-1.5 py-0.5 text-[11px] '+(item.status==='ready'?'bg-blue-200/10 text-blue-100':'bg-white/5 text-slate-400')}>{statusLabel[item.status]}</span></div>
     <p className="mt-1.5 text-xs text-slate-300">{item.covered.length} de {showing.definition.assets.length} activos</p>
     {item.through&&<p className="mt-1 text-xs text-slate-400">{item.from&&item.from!==item.through?comparisonDate(item.from)+' – ':''}{comparisonDate(item.through)}</p>}
     {item.missing.length>0&&<p className="mt-1 break-words text-xs text-slate-400">Sin datos · {item.missing.join(', ')}</p>}
     {panel==='history'&&item.status==='unavailable'&&<button type="button" className="mt-2 text-xs text-blue-200 underline decoration-blue-200/35 underline-offset-4 hover:decoration-blue-200" onClick={()=>apply({...showing.definition,panels:['valuation','expectations']},selected)}>Consultar valoración actual</button>}
    </article>;
   })}</div>
  </section>}
  {visible&&showing&&<LabComparisonPanels result={showing}/>}
 </div>;
}
