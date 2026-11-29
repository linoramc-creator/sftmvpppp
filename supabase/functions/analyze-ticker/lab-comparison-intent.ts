import {COMPARISON_DEFAULT,LAB_REFERENCES,type LabComparisonDefinition,type LabPanel,type LabRange,type LabReference} from './lab-comparison-types.ts';

const normal=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
type Shape=Omit<LabComparisonDefinition,'version'|'assets'>;
export function comparisonIntent(input:string):Shape|null{
 const text=normal(input);
 const forward=/\b(?:(?:forward|foward)\s*(?:p\/?e|per)|(?:per|p\/?e)\s*(?:forward|foward|adelantado))\b/.test(text);
 const ntm=/\b(?:ntm|proximos doce meses|proximos 12 meses|next twelve months)\b/.test(text);
 const historical=/\b(?:historico|historica|evolucion|serie|durante|ultimos)\b/.test(text);
 const expectations=/\b(?:revisiones?(?:\s+(?:de[l]?\s+)?(?:bpa|eps|consenso|estimaciones))?|expectativas|previsiones de bpa|crecimiento esperado del bpa|consenso de bpa)\b/.test(text);
 const earnings=(/\bvaloracion\b/.test(text)&&/\bresultados\b/.test(text))||/\b(?:sorpresas? (?:de |en )?(?:resultados|beneficios|bpa)|tras (?:los )?resultados|reaccion (?:a|tras) (?:los )?resultados|compara[r]?(?:\s+[a-z]+){0,2}\s+resultados|resultados y (?:revisiones|riesgo|valoracion))\b/.test(text);
 const risk=/\b(?:volatilidad|volatility|riesgo)\b/.test(text)&&!/\b(?:implicita|implied|opciones)\b/.test(text);
 const generic=/\bvaloracion\b/.test(text);
 const decomposed=/\b(?:descompon(?:e|er)|desglose|explica|peso de)\b/.test(text)&&/\b(?:per|valoracion|multiple)\b/.test(text)&&/\b(?:precio|consenso|bpa|estimaciones)\b/.test(text);
 const fiscal=/\b(?:fy\s*[+−-]?\s*1|siguiente ejercicio|proximo ejercicio|next fiscal year)\b/.test(text);
 if(fiscal&&forward&&!expectations)return null;
 const panels:LabPanel[]=[];
 if((forward&&(historical||ntm)||decomposed))panels.push('history');
 else if(forward||generic&&(expectations||earnings||risk))panels.push('valuation');
 if(expectations)panels.push('expectations');
 if(earnings)panels.push('earnings');
 if(risk&&panels.length)panels.push('risk');
 if(!panels.length||panels.length>3||/\b(?:5|cinco|10|diez)\s*anos\b/.test(text))return null;
 const range:LabRange=/\b(?:3|tres)\s*meses\b/.test(text)?'3m':/\b(?:6|seis)\s*meses\b/.test(text)?'6m':/\b(?:1|un)\s*ano\b/.test(text)?'1y':/\b(?:2|dos)\s*anos\b/.test(text)?'2y':COMPARISON_DEFAULT.range;
 const rawRef=/\b(?:frente a|contra|respecto a|referencia)\s+(?:el\s+)?(\^?[a-z0-9.^=-]+)/.exec(text)?.[1]?.toUpperCase();
 const reference:LabReference=rawRef&&Object.hasOwn(LAB_REFERENCES,rawRef)?rawRef as LabReference:
  /euro\s*stoxx/.test(text)?'^STOXX50E':/\b(?:nasdaq\s*100)\b/.test(text)?'QQQ':COMPARISON_DEFAULT.reference;
 return {range,reference,panels};
}

export function modelPriority(input:string):'standard'|'advanced'{
 const content=normal(input);
 return input.length>150||/\b(?:simultaneamente|correlacion|sensibilidad|matriz|regresion|dispers[ií]on|percentil|normaliza|relacion entre|crecimiento compuesto|capex de ia|estacionalidad|diferencial|muchos activos)\b/.test(content)?'advanced':'standard';
}
