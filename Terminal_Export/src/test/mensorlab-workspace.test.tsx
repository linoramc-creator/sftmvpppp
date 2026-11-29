import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {cloneElement,type ReactElement} from 'react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import MensorLabWorkspace from '../components/MensorLabWorkspace';
import KeepPanel from '../components/KeepPanel';
import {type LabDefinition,type LabProject,type LabRun} from '../lib/mensorlab-api';
import {analyticsFixture,analyticsParsed,analyticsQuery} from './fixtures/analytics';
const mocks=vi.hoisted(()=>({list:vi.fn(),run:vi.fn(),organize:vi.fn(),save:vi.fn(),open:vi.fn(),refresh:vi.fn(),remove:vi.fn(),interpret:vi.fn(),analyticsRun:vi.fn(),analyticsList:vi.fn(),ideas:vi.fn(),download:vi.fn()}));
vi.mock('@/lib/beta-api',()=>({authenticatedFetch:vi.fn()}));
vi.mock('@/lib/mensorlab-api',async()=>({...await vi.importActual('@/lib/mensorlab-api'),labList:mocks.list,labRun:mocks.run,labOrganize:mocks.organize,labSave:mocks.save,labOpen:mocks.open,labRefresh:mocks.refresh,labDelete:mocks.remove}));
vi.mock('@/lib/analytics-api',async()=>({...await vi.importActual('@/lib/analytics-api'),analyticsInterpret:mocks.interpret,analyticsRun:mocks.analyticsRun,analyticsList:mocks.analyticsList,analyticsIdeas:mocks.ideas}));
vi.mock('@/lib/analytics-export',async()=>({...await vi.importActual('@/lib/analytics-export'),downloadAnalyticsBlob:mocks.download}));
vi.mock('recharts',async()=>({...await vi.importActual('recharts'),ResponsiveContainer:({children}:{children:ReactElement})=>cloneElement(children,{width:800,height:380} as Record<string,unknown>)}));
const definition:LabDefinition={version:1,studies:[{id:'study-one',name:'Mi comparación',kind:'comparison',query:analyticsQuery,benchmark:'^GSPC'}]};
function runFixture(value:LabDefinition=definition):LabRun{return {runId:'server-run',definition:value,generatedAt:'2026-11-16T07:00:00Z',status:'partial',warnings:['No se sustituye una ausencia por cero.'],results:value.studies.map(study=>({id:study.id,name:study.name,kind:study.kind,analytics:{...analyticsFixture(),query:study.query},benchmark:study.benchmark??null,metrics:study.query.assets.map(symbol=>({symbol,observations:3,returns:2,from:'2026-01-01',to:'2026-01-03',priceChange:5,volatility:null,drawdown:-2,beta:null,correlation:null,relativeStrength:null,status:'partial',notes:['Muestra insuficiente para estimar riesgo.']})),correlations:{symbols:study.query.assets,values:study.query.assets.map(()=>study.query.assets.map(()=>null)),observations:2},sample:{from:'2026-01-01',to:'2026-01-03',observations:3,returns:2,annualization:252,minimumRiskReturns:20},methodology:['Variación de precio sin dividendos.'],warnings:[]}))};}
function projectFixture(run=runFixture()):LabProject{return {id:'project-one',name:'Proyecto privado',revision:1,created_at:'2026-11-16T07:00:00Z',updated_at:'2026-11-16T07:00:00Z',study_count:run.definition.studies.length,snapshot_count:1,definition:run.definition,snapshots:[{id:'snapshot-one',created_at:'2026-11-16T07:00:00Z',run}]};}
beforeEach(()=>{
 Object.values(mocks).forEach(mock=>mock.mockReset());mocks.list.mockResolvedValue({items:[]});mocks.open.mockResolvedValue({project:projectFixture()});
 mocks.refresh.mockResolvedValue({project:{...projectFixture(),revision:2}});mocks.remove.mockResolvedValue({ok:true});
 mocks.analyticsList.mockResolvedValue({items:[]});mocks.ideas.mockResolvedValue({ideas:[]});mocks.analyticsRun.mockImplementation(async query=>({...analyticsFixture(),query}));
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('opens a private custom quick-card query in the existing graphs workflow only when visible',async()=>{
 mocks.interpret.mockResolvedValue(analyticsParsed);
 const request={id:'quick-prompt',accountId:'owner',prompt:'MSFT · volatilidad móvil'},consumed=vi.fn();
 const view=render(<KeepPanel active={false}><MensorLabWorkspace accountId="owner" initialRequest={request} onRequestConsumed={consumed}/></KeepPanel>);
 expect(mocks.interpret).not.toHaveBeenCalled();
 view.rerender(<KeepPanel active><MensorLabWorkspace accountId="owner" initialRequest={request} onRequestConsumed={consumed}/></KeepPanel>);
 await screen.findByRole('heading',{name:'Microsoft frente al S&P 500 · QA'});
 expect(mocks.interpret).toHaveBeenCalledExactlyOnceWith(request.prompt,expect.any(AbortSignal),'lab');
 expect(mocks.analyticsRun).toHaveBeenCalledExactlyOnceWith(analyticsQuery,expect.any(AbortSignal));
 expect(consumed).toHaveBeenCalledExactlyOnceWith('quick-prompt');
 expect(screen.getByRole('button',{name:'Crear gráficos'})).toHaveAttribute('aria-pressed','true');
 expect(mocks.run).not.toHaveBeenCalled();
 view.rerender(<KeepPanel active><MensorLabWorkspace accountId="another" initialRequest={request}/></KeepPanel>);
 await act(async()=>{});expect(mocks.interpret).toHaveBeenCalledTimes(1);
 expect(screen.queryByRole('heading',{name:'Microsoft frente al S&P 500 · QA'})).toBeNull();
});

it('opens the chart creator first and uses templates without the model or the study builder',async()=>{
 render(<MensorLabWorkspace accountId="owner"/>);
 expect(screen.getByRole('button',{name:'Crear gráficos'})).toHaveAttribute('aria-pressed','true');
 expect(screen.queryByRole('button',{name:'Incluir estudio'})).toBeNull();
 expect(mocks.list).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Explorador'}));
 fireEvent.change(screen.getByLabelText('Activo del explorador'),{target:{value:'nvda'}});
 fireEvent.click(screen.getByRole('button',{name:/Precio y media móvil/}));
 await waitFor(()=>expect(mocks.analyticsRun).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({assets:['NVDA'],metric:'movingAverage',window:50}),expect.any(AbortSignal)));
 expect(mocks.interpret).not.toHaveBeenCalled();
 expect(mocks.run).not.toHaveBeenCalled();
});

async function openStored(run=runFixture()){
 const project=projectFixture(run);
 mocks.list.mockResolvedValue({items:[project]});
 mocks.open.mockResolvedValue({project});
 const view=render(<MensorLabWorkspace accountId="owner"/>);
 fireEvent.click(screen.getByRole('button',{name:'Proyectos anteriores'}));
 fireEvent.click(await screen.findByRole('button',{name:'Abrir proyecto Proyecto privado'}));
 await screen.findByText(/Resultado del proyecto ·/);
 return {project,view};
}

it('retains archive snapshots and refreshes by revision without changing the project definition or calling the model',async()=>{
 const {project}=await openStored();
 expect(screen.getByRole('heading',{name:'Mi comparación'})).toBeVisible();
 expect(mocks.analyticsRun).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Actualizar datos'}));
 await waitFor(()=>expect(mocks.refresh).toHaveBeenCalledExactlyOnceWith({id:project.id,revision:project.revision,requestId:expect.any(String)},expect.any(AbortSignal)));
 expect(mocks.run).not.toHaveBeenCalled();
 expect(mocks.interpret).not.toHaveBeenCalled();
});

it('selects individual earlier graphs and requires confirmation before deleting the chosen project',async()=>{
 const second={...definition.studies[0],name:'Gráfico anterior',id:'second-chart'};
 const run=runFixture({version:1,studies:[...definition.studies,second]});
 const {project}=await openStored(run);
 fireEvent.change(screen.getByLabelText('Gráfico del proyecto'),{target:{value:second.id}});
 expect(screen.getByRole('heading',{name:second.name})).toBeVisible();
 expect(screen.queryByRole('heading',{name:'Mi comparación'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Eliminar proyecto'}));
 expect(mocks.remove).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Confirmar eliminación'}));
 await waitFor(()=>expect(mocks.remove).toHaveBeenCalledExactlyOnceWith({id:project.id,revision:project.revision,requestId:expect.any(String)},expect.any(AbortSignal)));
 expect(screen.queryByRole('button',{name:'Abrir proyecto Proyecto privado'})).toBeNull();
});

it('leaving an owner aborts that account’s archive and hides all of its results from a second owner',async()=>{
 const project=projectFixture();
 mocks.list.mockResolvedValue({items:[project]});
 let resolve!:(value:{project:LabProject})=>void;
 mocks.open.mockImplementation(()=>new Promise(done=>{resolve=done;}));
 const view=render(<MensorLabWorkspace accountId="owner"/>);
 fireEvent.click(screen.getByRole('button',{name:'Proyectos anteriores'}));
 fireEvent.click(await screen.findByRole('button',{name:'Abrir proyecto Proyecto privado'}));
 expect(mocks.open).toHaveBeenCalledTimes(1);
 const signal=mocks.open.mock.calls[0][2] as AbortSignal;
 view.rerender(<MensorLabWorkspace accountId="other-owner"/>);
 expect(signal.aborted).toBe(true);
 await act(async()=>resolve({project}));
 expect(screen.queryByRole('heading',{name:project.name})).toBeNull();
 expect(screen.getByLabelText('Petición de Analytics')).toHaveValue('');
});

it('keeps a dated archived chart and its attribution after replacing the old editor',async()=>{
 const run=runFixture();run.results[0].warnings=['Muestra insuficiente.'];
 await openStored(run);
 expect(screen.getByText(/Resultado del proyecto ·/)).toBeVisible();
 expect(screen.getByLabelText('Limitaciones del resultado')).toHaveTextContent('Muestra insuficiente.');
 expect(screen.getByRole('link',{name:'Fuente de prueba'}).closest('[aria-label="Visualización de Analytics"]')).not.toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Definición JSON'}));
 expect(mocks.download).toHaveBeenCalledWith(expect.any(Blob),expect.stringContaining('mensorlab'));
});
