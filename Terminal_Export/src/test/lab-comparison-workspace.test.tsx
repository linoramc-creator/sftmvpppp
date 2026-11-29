import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import LabComparisonWorkspace from '../components/LabComparisonWorkspace';
import MensorLabWorkspace from '../components/MensorLabWorkspace';
import {COMPARISON_DEFAULT,type LabComparison,type LabComparisonDefinition,type LabCompany} from '@/lib/lab-comparison-api';

const mocks=vi.hoisted(()=>({data:vi.fn(),list:vi.fn(),save:vi.fn(),remove:vi.fn(),interpret:vi.fn(),run:vi.fn(),download:vi.fn()}));
vi.mock('@/lib/beta-api',()=>({authenticatedFetch:vi.fn()}));
vi.mock('@/lib/lab-comparison-api',async()=>({...await vi.importActual('@/lib/lab-comparison-api'),labCompare:mocks.data,labCompareList:mocks.list,labCompareSave:mocks.save,labCompareDelete:mocks.remove}));
vi.mock('@/lib/analytics-api',async()=>({...await vi.importActual('@/lib/analytics-api'),analyticsInterpret:mocks.interpret,analyticsRun:mocks.run,analyticsList:async()=>({items:[]}),analyticsIdeas:async()=>({ideas:[]})}));
vi.mock('@/lib/analytics-export',async()=>({...await vi.importActual('@/lib/analytics-export'),downloadAnalyticsBlob:mocks.download}));
vi.mock('../components/AnalyticsPlot',()=>({default:()=> <svg className="recharts-surface" aria-label="Gráfico verificado de prueba"/>}));
const date='2026-11-27',checkedAt=date+'T21:00:00Z';
const source={label:'Fuente de prueba',url:'https://example.test/source',exportAllowed:true};
const definition={...COMPARISON_DEFAULT,assets:['GOOGL','MSFT','VRT']};
function fixture(value:LabComparisonDefinition):LabComparison{
 const companies:LabCompany[]=value.assets.map((symbol,index)=>({
  symbol,name:symbol,
  publishedPe:index===0?{multiple:26.7,kind:'published',date:checkedAt,source}:null,
  ntmPe:null,consensus:null,earnings:[],history:null,
  risk:{from:'2026-06-01',through:date,window:20,observations:120,source,points:[{date:'2026-06-01',value:24.3},{date,value:23.1}]},
 }));
 return {definition:value,companies,checkedAt,coverage:Object.fromEntries(value.panels.map(panel=>[panel,{status:panel==='risk'?'ready':panel==='valuation'?'partial':'unavailable',covered:panel==='risk'?value.assets:panel==='valuation'?value.assets.slice(0,1):[],missing:panel==='risk'?[]:panel==='valuation'?value.assets.slice(1):value.assets,from:panel==='risk'?'2026-06-01':null,through:panel==='risk'||panel==='valuation'?date:null}]))};
}
const item={id:'saved-one',name:'Riesgo de la cartera',definition,revision:1,updated_at:checkedAt,created_at:checkedAt};
beforeEach(()=>{
 for(const mock of Object.values(mocks))mock.mockReset();
 mocks.list.mockResolvedValue({items:[]});mocks.data.mockImplementation(async query=>fixture(query));
 mocks.save.mockResolvedValue(item);mocks.remove.mockResolvedValue({ok:true});
});
afterEach(cleanup);

it('shows actual coverage before charts and reuses the response for rendering and exporting',async()=>{
 render(<LabComparisonWorkspace selection={null}/>);
 fireEvent.change(screen.getByRole('textbox',{name:/Activos/}),{target:{value:'GOOGL, MSFT, VRT'}});
 fireEvent.click(screen.getByRole('button',{name:'Comprobar cobertura'}));
 const coverage=await screen.findByRole('region',{name:'Cobertura de la comparativa'});
 expect(within(coverage).getByText('Sin datos · MSFT, VRT')).toBeVisible();
 expect(screen.queryByRole('figure',{name:'Múltiplos de beneficios'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Ver gráficos'}));
 expect(screen.getByRole('figure',{name:'Múltiplos de beneficios'})).toBeVisible();
 const risk=screen.getByRole('figure',{name:'Volatilidad realizada'});
 expect(within(risk).getByRole('link',{name:'Fuente de prueba'})).toHaveAttribute('href','https://example.test/source');
 fireEvent.click(within(risk).getByRole('button',{name:'Descargar CSV de Volatilidad realizada'}));
 expect(mocks.download).toHaveBeenCalledOnce();expect(mocks.data).toHaveBeenCalledOnce();
 expect(mocks.interpret).not.toHaveBeenCalled();
});
it('opens, updates, saves and deletes a comparison without requesting interpretation again',async()=>{
 mocks.list.mockResolvedValue({items:[item]});mocks.save.mockResolvedValue({...item,revision:2});
 render(<LabComparisonWorkspace selection={null}/>);
 fireEvent.click(screen.getByText('Guardadas',{exact:true}));
 fireEvent.click(await screen.findByRole('button',{name:/Riesgo de la cartera/}));
 await screen.findByRole('figure',{name:'Múltiplos de beneficios'});
 fireEvent.click(screen.getByRole('button',{name:'Actualizar datos'}));
 await waitFor(()=>expect(mocks.data).toHaveBeenCalledTimes(2));
 await screen.findByRole('figure',{name:'Múltiplos de beneficios'});
 fireEvent.click(screen.getByRole('button',{name:'Guardar cambios'}));
 fireEvent.click(screen.getByRole('button',{name:'Guardar'}));
 await waitFor(()=>expect(mocks.save).toHaveBeenCalledWith({id:item.id,revision:1,name:item.name,definition},expect.any(AbortSignal)));
 fireEvent.click(screen.getByRole('button',{name:'Eliminar '+item.name}));
 fireEvent.click(screen.getByRole('button',{name:'Eliminar comparativa'}));
 await waitFor(()=>expect(mocks.remove).toHaveBeenCalledWith({...item,revision:2},expect.any(AbortSignal)));
 expect(mocks.interpret).not.toHaveBeenCalled();
});
it('moves a multi-panel natural language request to the comparison when interpreted',async()=>{
 const prompt='Compara valoración, revisiones y volatilidad de GOOGL, MSFT y VRT';
 mocks.interpret.mockResolvedValue({query:null,comparison:definition,status:'ready',notices:[],defaults:[],model:null,interpretedBy:'rules'});
 render(<MensorLabWorkspace accountId="test-owner"/>);
 fireEvent.change(screen.getByRole('textbox',{name:'Petición de Analytics'}),{target:{value:prompt}});
 fireEvent.click(screen.getByRole('button',{name:'Crear gráfico'}));
 expect(await screen.findByRole('figure',{name:'Múltiplos de beneficios'})).toBeVisible();
 expect(screen.getByRole('button',{name:'Valoración y resultados'})).toHaveAttribute('aria-pressed','true');
 expect(mocks.interpret).toHaveBeenCalledExactlyOnceWith(prompt,expect.any(AbortSignal),'lab');
 expect(mocks.run).not.toHaveBeenCalled();
});
it('offers current valuations when historical series are unavailable and never enables an export',async()=>{
 const history={...definition,panels:['history'] as const};
 render(<LabComparisonWorkspace selection={{id:'request-history',definition:{...history,panels:[...history.panels]}}}/>);
 expect(await screen.findByText('Sin cobertura')).toBeVisible();
 expect(screen.queryByRole('figure',{name:'Evolución del PER NTM'})).toBeNull();
 expect(screen.queryByRole('button',{name:/Descargar CSV/})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Consultar valoración actual'}));
 await act(async()=>{});
 expect(mocks.data.mock.calls[1][0].panels).toEqual(['valuation','expectations']);
});
