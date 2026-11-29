
import {useMemo,useId} from 'react';
import {Area,Bar,Brush,CartesianGrid,ComposedChart,Legend,Line,ReferenceLine,ResponsiveContainer,Scatter,ScatterChart,Tooltip,XAxis,YAxis} from 'recharts';
import type {AnalyticsQuery,AnalyticsResult,AnalyticsSeries} from '@/lib/analytics-api';

const number=(value:number,compact=false)=>value.toLocaleString('es-ES',{notation:compact?'compact':'standard',maximumFractionDigits:2});
const unit=(series:AnalyticsSeries)=>series.unit+(series.currency&&series.currency!==series.unit?' '+series.currency:'');
const labelDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)?new Date(value+'T12:00:00Z').toLocaleDateString('es-ES',{day:'numeric',month:'short',year:'2-digit',timeZone:'UTC'}):value;
const axis={stroke:'#475569',tick:{fill:'#a2afbf',fontSize:10},tickLine:false,axisLine:false};
const tooltip={contentStyle:{background:'#13171d',border:'1px solid #334155',borderRadius:9,color:'#e2e8f0',fontSize:11},labelStyle:{color:'#cbd5e1'}};
const grid=<CartesianGrid stroke="#27303b" strokeDasharray="3 5" vertical={false}/>;
const printable=(value:number|null|undefined):value is number=>typeof value==='number'&&Number.isFinite(value);

function Matrix({matrix,height}:{matrix:NonNullable<AnalyticsResult['matrix']>;height:number}){
 const {symbols,values,observations}=matrix;
 const inset=90,cell=52,width=inset+symbols.length*cell+12;
 return <div className="overflow-x-auto"><svg className="mensor-chart-surface mx-auto block min-w-[280px] max-w-full" viewBox={'0 0 '+width+' '+(width+30)} width={width} height={Math.min(height,width+30)} style={{height:'auto',width:Math.min(height,width*(height>450?1.5:1))}} role="img" aria-label={'Matriz de correlación · '+observations+' observaciones emparejadas'}>
  <title>Correlaciones entre variaciones de precio</title>
  {symbols.map((symbol,index)=><g key={symbol} fill="#cbd5e1" fontSize={10} fontWeight="500"><text x={inset+index*cell+cell/2} y={inset-14} textAnchor="middle">{symbol}</text><text x={inset-12} y={inset+index*cell+cell/2+3} textAnchor="end">{symbol}</text></g>)}
  {symbols.flatMap((row,i)=>symbols.map((col,j)=>{
   const value=values[i]?.[j],available=printable(value),x=inset+j*cell,y=inset+i*cell;
   const fill=!available?'#20252c':value<0?'#be5471':'#5594d1';
   return <g key={row+':'+col}><title>{row} / {col} · {available?number(value):'N/D'}</title><rect x={x+1} y={y+1} width={cell-2} height={cell-2} rx={5} fill={fill} fillOpacity={available?.15+Math.abs(value)*.49:1}/><text x={x+cell/2} y={y+cell/2+4} textAnchor="middle" fontSize={11} fill="#f1f5f9">{available?number(value):'—'}</text></g>;
  }))}
  <text x={inset} y={width+10} fill="#94a3b8" fontSize={10}>Pearson · {observations} variaciones en fechas comunes</text>
 </svg></div>;
}
export function AnalyticsMatrixTable({matrix}:{matrix:NonNullable<AnalyticsResult['matrix']>}){
 return <div className="overflow-x-auto rounded-lg border border-slate-800">
  <table className="w-full min-w-[360px] text-right text-[11px] tabular-nums">
   <caption className="sr-only">Correlaciones de retornos con fechas comunes</caption>
   <thead><tr className="bg-slate-800/40"><th className="p-3 text-left">Activo</th>{matrix.symbols.map(symbol=><th key={symbol} scope="col" className="p-3 font-medium">{symbol}</th>)}</tr></thead>
   <tbody className="divide-y divide-slate-800">{matrix.symbols.map((symbol,index)=><tr key={symbol}><th scope="row" className="p-3 text-left font-medium">{symbol}</th>{matrix.symbols.map((other,column)=>{const value=matrix.values[index]?.[column];return <td key={other} className="p-3">{printable(value)?number(value):'N/D'}</td>;})}</tr>)}</tbody>
  </table>
 </div>;
}
export type AnalyticsPlotData=Pick<AnalyticsResult,'series'|'table'|'candles'|'matrix'>&{query:Pick<AnalyticsQuery,'metric'|'frequency'>};
function histogram(result:AnalyticsPlotData){
 const values=result.series.flatMap(item=>item.points.map(point=>point.value).filter(printable));
 if(!values.length)return [];
 const min=Math.min(...values),max=Math.max(...values),start=min===max?min-.5:min;
 const count=Math.min(18,Math.max(5,Math.ceil(Math.sqrt(values.length))));
 const step=(max===min?1:max-min)/count;
 const bins=Array.from({length:count},(_,i)=>({date:number(start+i*step)+' a '+number(start+(i+1)*step)+' %',...Object.fromEntries(result.series.map(item=>[item.id,0]))}));
 for(const item of result.series)for(const point of item.points)if(printable(point.value)){
  const index=Math.min(count-1,Math.max(0,Math.floor((point.value-start)/step)));
  bins[index][item.id]=Number(bins[index][item.id])+1;
 }
 return bins;
}
type CandleRow={date:string;open:number;high:number;low:number;close:number;range:[number,number]};
type CandleShape={x:number;y:number;width:number;height:number;payload:CandleRow};
function candleShape(value:unknown){
 const {x,y,width,height,payload}=value as CandleShape;
 if(!payload||![x,y,width,height].every(Number.isFinite))return null;
 const {open,close,high,low}=payload,span=high-low;
 const color=close>=open?'#47c3a3':'#f27586',center=x+width/2,bodyWidth=Math.max(1,Math.min(width,14));
 const at=(price:number)=>span>0?y+height*(high-price)/span:y;
 return <g><line x1={center} x2={center} y1={y} y2={y+height} stroke={color}/><rect x={center-bodyWidth/2} y={at(Math.max(open,close))} width={bodyWidth} height={Math.max(1,Math.abs(at(open)-at(close)))} fill={color} rx={1}/></g>;
}
export default function AnalyticsPlot({result,chart,colors,height}:{result:AnalyticsPlotData;chart:AnalyticsQuery['chart'];colors:string[];height:number}){
 const id=useId().replace(/[^A-Za-z0-9_-]/g,'');
 const rows=useMemo(()=>result.table.map(row=>({date:row.date,...row.values})),[result.table]);
 const bins=useMemo(()=>chart==='histogram'?histogram(result):[],[chart,result]);
 const candles=useMemo(()=>Object.entries(result.candles??{}).sort(([a],[b])=>a.localeCompare(b)).map(([date,candle]):CandleRow=>({date,...candle,range:[candle.low,candle.high]})),[result.candles]);
 const series=result.series.filter(item=>item.points.some(point=>printable(point.value)));
 const units=[...new Set(series.map(unit))];
 if(chart==='heatmap'&&result.matrix)return <Matrix matrix={result.matrix} height={height}/>;
 if(chart==='scatter'){
  const [first,second]=series;
  const data=first&&second?result.table.flatMap(row=>{const x=row.values[first.id],y=row.values[second.id];return printable(x)&&printable(y)?[{x,y,date:row.date}]:[];}):[];
  if(!data.length)return <p className="py-12 text-center text-xs text-slate-400">Sin fechas comunes para la dispersión.</p>;
  return <><p className="mb-2 text-[10px] text-slate-400">Eje X · {first.label} ({unit(first)}) · Eje Y · {second.label} ({unit(second)})</p>
   <ResponsiveContainer width="100%" height={height} minWidth={1}><ScatterChart margin={{top:14,left:4,right:18,bottom:4}}>
    {grid}<XAxis {...axis} type="number" dataKey="x" name={first.label} tickFormatter={value=>number(value,true)} domain={['auto','auto']}/><YAxis {...axis} type="number" dataKey="y" name={second.label} width={60} tickFormatter={value=>number(value,true)} domain={['auto','auto']}/>
    <Tooltip {...tooltip} cursor={{stroke:'#64748b',strokeDasharray:'3 3'}} content={({active,payload})=>active&&payload?.length?<div className="space-y-1 rounded-lg border border-slate-700 bg-[#13171d] p-3 text-[11px] text-slate-200"><p className="text-slate-400">{labelDate(payload[0].payload.date)}</p><p>{first.label} · {number(payload[0].payload.x)} {unit(first)}</p><p>{second.label} · {number(payload[0].payload.y)} {unit(second)}</p></div>:null}/>
    <Scatter data={data} fill={colors[0]} isAnimationActive={false}/>
   </ScatterChart></ResponsiveContainer></>;
 }
 if(chart==='candles'){
  if(!candles.length)return <p className="py-12 text-center text-xs text-slate-400">No hay sesiones con apertura, máximo, mínimo y cierre verificados.</p>;
  return <ResponsiveContainer width="100%" height={height} minWidth={1}><ComposedChart data={candles} margin={{top:14,left:4,right:18,bottom:4}}>
   {grid}<XAxis {...axis} dataKey="date" minTickGap={46} tickFormatter={labelDate}/><YAxis {...axis} width={62} domain={['auto','auto']} tickFormatter={value=>number(value,true)}/>
   <Tooltip cursor={{stroke:'#64748b',strokeDasharray:'3 3',fill:'transparent'}} content={({active,payload})=>{const candle=payload?.[0]?.payload as CandleRow|undefined;return active&&candle?<div className="rounded-lg border border-slate-700 bg-[#13171d] p-3 text-[11px] text-slate-200"><p className="mb-2 text-slate-400">{labelDate(candle.date)}</p><dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1">{([['Apertura',candle.open],['Máximo',candle.high],['Mínimo',candle.low],['Cierre',candle.close]] as const).map(([label,value])=><div key={label} className="contents"><dt>{label}</dt><dd className="text-right tabular-nums">{number(value)}</dd></div>)}</dl></div>:null;}}/>
   <Bar dataKey="range" shape={candleShape} isAnimationActive={false}/>{candles.length>35&&<Brush dataKey="date" height={21} travellerWidth={7} fill="#11151a" stroke="#475569" tickFormatter={labelDate}/>}
  </ComposedChart></ResponsiveContainer>;
 }
 const histogramMode=chart==='histogram',bars=histogramMode||chart==='bar';
 const fiscal=!bars&&(result.query.frequency==='quarterly'||result.query.frequency==='annual');
 const timestamp=(value:string)=>Date.parse(value+'T12:00:00Z');
 const dateFromValue=(value:number)=>labelDate(new Date(value).toISOString().slice(0,10));
 const data=histogramMode?bins:fiscal?rows.map(row=>({...row,timestamp:timestamp(row.date)})):rows;
 const hasNegativeBars=bars&&!histogramMode&&series.some(item=>item.points.some(point=>printable(point.value)&&point.value<0));
 const axisDomain:[number|'auto',number|'auto']=bars&&!hasNegativeBars?[0,'auto']:['auto','auto'];
 if(!histogramMode&&units.length>2)return <p className="py-12 text-center text-xs text-slate-400">Hay más de dos unidades. Selecciona una moneda común o divide los activos en gráficos separados. Los datos siguen disponibles en la tabla.</p>;
 return <ResponsiveContainer width="100%" height={height} minWidth={1}>
  <ComposedChart data={data} margin={{top:14,left:2,right:18,bottom:4}} barGap={2}>
   <defs>{series.map((item,i)=><linearGradient key={item.id} id={'analytics-'+id+'-'+i} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={colors[i%colors.length]} stopOpacity={.34}/><stop offset="100%" stopColor={colors[i%colors.length]} stopOpacity={.025}/></linearGradient>)}</defs>
   {grid}{fiscal?<XAxis {...axis} type="number" dataKey="timestamp" domain={['dataMin','dataMax']} minTickGap={50} tickFormatter={dateFromValue}/>:<XAxis {...axis} dataKey="date" minTickGap={histogramMode?20:50} tickFormatter={labelDate}/>}
   <YAxis {...axis} width={62} yAxisId="left" domain={axisDomain} allowDecimals={!histogramMode} tickFormatter={value=>number(value,true)}/>
   {!histogramMode&&units.length===2&&<YAxis {...axis} width={58} orientation="right" yAxisId="right" domain={axisDomain} tickFormatter={value=>number(value,true)}/>}
   {!histogramMode&&result.query.metric==='periodReturn'&&<ReferenceLine y={0} yAxisId="left" stroke="#475569"/>}
   <Tooltip {...tooltip} labelFormatter={value=>fiscal&&Number.isFinite(Number(value))?dateFromValue(Number(value)):labelDate(String(value))} cursor={{stroke:'#475569',strokeDasharray:'3 4',fill:'transparent'}}
    formatter={(value:number,label:string)=>{const item=series.find(row=>row.label===label);return [number(value)+(histogramMode?' observaciones':item?' '+unit(item):''),label];}}/>
   <Legend wrapperStyle={{fontSize:10,paddingTop:12}}/>
   {series.map((item,i)=>{
    const color=colors[i%colors.length],yAxisId=!histogramMode&&units.length===2&&unit(item)===units[1]?'right':'left';
    const props={dataKey:item.id,name:item.label,yAxisId,isAnimationActive:false};
    if(bars)return <Bar key={item.id} {...props} fill={color} maxBarSize={38} radius={[2,2,0,0]}/>;
    const observations=fiscal?item.points.map(point=>({timestamp:timestamp(point.date),[item.id]:point.value})):undefined;
    if(chart==='area')return <Area key={item.id} {...props} data={observations} stroke={color} fill={'url(#analytics-'+id+'-'+i+')'} strokeWidth={1.65} type="linear" connectNulls={false} baseValue="dataMin"/>;
    return <Line key={item.id} {...props} data={observations} stroke={color} strokeWidth={1.75} type="linear" connectNulls={false} dot={data.length<=20?{r:2}:false}/>;
   })}
   {!fiscal&&data.length>75&&<Brush dataKey="date" height={22} travellerWidth={6} fill="#11151a" stroke="#475569" tickFormatter={labelDate}/>}
  </ComposedChart>
 </ResponsiveContainer>;
}
