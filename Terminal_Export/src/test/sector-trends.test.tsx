import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,expect,it,vi} from 'vitest';
import SectorTrendsView from '../components/SectorTrendsView';
import type {SectorTrends} from '../../../supabase/functions/analyze-ticker/sector-trends-types';

const api=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/beta-api',()=>({authenticatedFetch:api}));
vi.mock('recharts',()=>Object.fromEntries(['Bar','BarChart','CartesianGrid','Cell','Line','LineChart','ReferenceLine','ResponsiveContainer','Tooltip','XAxis','YAxis'].map(name=>[name,()=>null])));
afterEach(()=>{cleanup();api.mockReset();});
it('shows dated flows and real disclosed holdings, opens asset detail and identifies missing data',async()=>{
 const asOf='2026-11-30',source={name:'Fuente de prueba',asOf,url:'https://example.test/flows'};
 const value:SectorTrends={fetchedAt:'2026-12-08T19:00:00Z',rows:[
  {symbol:'XLK',name:'Tecnología',flow:{oneMonth:210,threeMonths:780},rating:'more favored',prices:null},
  {symbol:'XLF',name:'Finanzas',flow:null,rating:null,prices:null},
 ],flows:{source,title:'Flujos verificados'},market:null,views:source,managersChecked:2,holdings:[
  {manager:'Gestora de prueba',asOf:'2026-09-30',previousPeriod:'2026-06-30',filedAt:'2026-11-16',filingUrl:'https://www.sec.gov/filing',previousUrl:null,exposures:[{sector:'XLK',symbol:'XLK',shares:1200,previousShares:1100,reportedValue:120000}]},
 ]};
 api.mockResolvedValue({ok:true,json:async()=>value});
 const select=vi.fn();
 const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
 render(<QueryClientProvider client={client}><SectorTrendsView accountId="test-owner" onSelect={select}/></QueryClientProvider>);
 expect(await screen.findByText('Favorable')).toBeVisible();
 expect(screen.getByText(/1.200 títulos declarados|1200 títulos declarados/)).toBeVisible();
 expect(screen.getByRole('link',{name:/Declaración SEC/})).toHaveAttribute('href','https://www.sec.gov/filing');
 fireEvent.click(screen.getByRole('button',{name:'Ficha de XLK'}));
 expect(select).toHaveBeenCalledWith('XLK');
 const table=screen.getByRole('table',{name:'Ranking y métricas de sectores'});
 fireEvent.click(within(table).getByRole('button',{name:/Finanzas/}));
 expect(screen.getByText('Sin posiciones de la muestra declaradas en este sector.')).toBeVisible();
 expect(screen.getByRole('button',{name:'Ficha de XLF'})).toBeVisible();
 expect(api).toHaveBeenCalledTimes(1);
});
