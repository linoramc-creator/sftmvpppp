import type {AnalyticsQuery,AnalyticsResult} from './analytics-api';
import {analyticsSnapshotMetrics} from './analytics-labels';

export function csvCell(value:unknown){const raw=value==null?'':String(value),safe=typeof value==='string'&&(/^[\s]*[=+\-@]/.test(raw)||/^[\t\r]/.test(raw))?`'${raw}`:raw;return `"${safe.replace(/"/g,'""')}"`;}
/** Null stays empty; the status and fiscal columns retain the evidence gaps. */
export function analyticsCsv(result:AnalyticsResult){
 if(!result.export.table)throw new Error(result.export.reason||'La licencia de los datos no permite exportar la tabla.');
 if(result.matrix){
  const {symbols,values}=result.matrix;
  return '\uFEFF'+[['Activo',...symbols],...symbols.map((symbol,index)=>[symbol,...values[index]])].map(row=>row.map(csvCell).join(',')).join('\r\n');
 }
 const heads=result.candles?['Apertura','Máximo','Mínimo','Cierre']:[];
 const headings=['Fecha',...heads,...result.series.flatMap(series=>[`${series.label} [${series.unit}${series.currency&&series.currency!==series.unit?' · '+series.currency:''}]`,`${series.label} · estado`,`${series.label} · período fiscal`,`${series.label} · publicación`,`${series.label} · fuente`])];
 const ohlc=(date:string)=>{if(!result.candles)return [];const bar=result.candles[date];return [bar?.open,bar?.high,bar?.low,bar?.close];};
 const rows=result.table.map(row=>[row.date,...ohlc(row.date),...result.series.flatMap(series=>{const point=series.points.find(item=>item.date===row.date),sourceIds=point?.sourceIds??(point?[point.sourceId]:[]),sourceUrls=result.sources.filter(item=>sourceIds.includes(item.id)).map(item=>item.url).join(' | ');return [row.values[series.id],point?.status??'missing',point?.fiscalPeriod??'',point?.filingDate??'',sourceUrls];})]);
 return '\uFEFF'+[headings,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n');
}
export function analyticsDefinition(query:AnalyticsQuery,execution?:AnalyticsResult){return JSON.stringify({application:'MensorTerminal',format:'mensor-analytics-query',version:1,query,...(execution?{execution:{generatedAt:execution.generatedAt,from:execution.from,to:execution.to,methodology:execution.methodology,warnings:execution.warnings,sources:execution.sources.map(({name,url,dataThrough,fetchedAt})=>({name,url,dataThrough,fetchedAt}))}}:{})},null,2);}
const NS='http://www.w3.org/2000/svg';
function textNode(value:string,x:number,y:number,size:number,fill='#cbd5e1'){const node=document.createElementNS(NS,'text');node.textContent=value;for(const [key,setting] of Object.entries({x,y,'font-size':size,fill,'font-family':'Arial, Helvetica, sans-serif'}))node.setAttribute(key,String(setting));return node;}
/** Export the actual rendered plot; external assets and executable elements are excluded. */
export function analyticsSvg(plot:SVGSVGElement,result:AnalyticsResult,colors:string[]){
 if(!result.export.chart)throw new Error(result.export.reason||'La licencia de los datos no permite descargar este gráfico.');
 const period=analyticsSnapshotMetrics.has(result.query.metric)?'Instantánea actual · '+result.to+(result.query.dataKind==='estimate'?' · Estimaciones':''):result.from+' — '+result.to;
 const {query,generatedAt,from,to,methodology,warnings,sources}=result;
 return marketChartSvg(plot,{title:result.title,period:period+' · '+query.frequency,series:result.series,sourceNames:sources.map(source=>source.name),metadata:{query,generatedAt,from,to,methodology,warnings,sources:sources.map(({name,url,dataThrough,fetchedAt})=>({name,url,dataThrough,fetchedAt}))}},colors);
}

export function marketChartSvg(plot:SVGSVGElement,description:{
 title:string;period:string;series:Pick<AnalyticsResult['series'][number],'symbol'|'unit'|'currency'>[];sourceNames:string[];metadata?:unknown;
},colors:string[]){
 const box=plot.viewBox?.baseVal,width=Math.max(420,box?.width||Number(plot.getAttribute('width'))||plot.getBoundingClientRect().width||960),height=box?.height||Number(plot.getAttribute('height'))||400;
 const chartY=75+Math.max(1,Math.ceil(description.series.length/4))*16,totalHeight=chartY+height+65;
 const root=document.createElementNS(NS,'svg');root.setAttribute('width',String(width));root.setAttribute('height',String(totalHeight));root.setAttribute('viewBox',`0 0 ${width} ${totalHeight}`);root.setAttribute('role','img');
 const background=document.createElementNS(NS,'rect');background.setAttribute('width','100%');background.setAttribute('height','100%');background.setAttribute('fill','#0d0f12');root.append(background);
 const title=document.createElementNS(NS,'title');title.textContent=description.title;root.append(title);
 root.append(textNode(description.title.slice(0,90),24,30,17,'#f8fafc'),textNode(description.period,24,50,10,'#94a3b8'));
 description.series.forEach((series,index)=>{const x=24+(index%4)*(width-48)/4,y=70+Math.floor(index/4)*16;root.append(textNode(`● ${series.symbol} · ${series.unit}${series.currency&&series.currency!==series.unit?' '+series.currency:''}`,x,y,10,colors[index%colors.length]));});
 const chart=plot.cloneNode(true) as SVGSVGElement;chart.removeAttribute('xmlns');chart.querySelectorAll('script,foreignObject,image').forEach(node=>node.remove());chart.querySelectorAll('*').forEach(node=>{for(const attr of [...node.attributes])if(/^on/i.test(attr.name)||/^(?:href|xlink:href)$/i.test(attr.name)&&!attr.value.startsWith('#'))node.removeAttribute(attr.name);});chart.setAttribute('x','0');chart.setAttribute('y',String(chartY));chart.setAttribute('width',String(width));chart.setAttribute('height',String(height));chart.setAttribute('font-family','Arial, Helvetica, sans-serif');root.append(chart);
 const sourceText=[...new Set(description.sourceNames.map(name=>name.trim()).filter(Boolean))].join(' · '),sourceLimit=Math.max(20,Math.floor((width-220)/5.5));root.append(textNode(sourceText.length>sourceLimit?sourceText.slice(0,sourceLimit-1)+'…':sourceText,24,chartY+height+48,9,'#94a3b8'));
 const credit=textNode('MensorTerminal',width-24,chartY+height+48,16,'#ffffff');credit.setAttribute('font-weight','700');credit.setAttribute('text-anchor','end');root.append(credit);
 if(description.metadata){const metadata=document.createElementNS(NS,'metadata');metadata.textContent=JSON.stringify(description.metadata);root.append(metadata);}
 return new XMLSerializer().serializeToString(root);
}
export function downloadAnalyticsBlob(blob:Blob,name:string){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1500);}
export function downloadAnalyticsPng(svg:string,name:string):Promise<void>{return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>{try{const canvas=document.createElement('canvas');canvas.width=image.naturalWidth*2;canvas.height=image.naturalHeight*2;const context=canvas.getContext('2d');if(!context)throw new Error('Tu navegador no permite crear la imagen PNG.');context.drawImage(image,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{if(!blob){reject(new Error('No se ha podido exportar la imagen.'));return;}downloadAnalyticsBlob(blob,name);resolve();},'image/png');}catch(cause){reject(cause);}};image.onerror=()=>reject(new Error('No se ha podido exportar la imagen. Prueba el formato SVG.'));image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);});}
