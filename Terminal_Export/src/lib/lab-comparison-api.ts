import {analyticsApi} from './analytics-api';
import type {LabComparison,LabComparisonDefinition,LabCoverage,LabSavedComparison} from '../../../supabase/functions/analyze-ticker/lab-comparison-types';

export {
 COMPARISON_DEFAULT,LAB_PANELS,LAB_RANGES,LAB_REFERENCES,parseLabSymbols,validateLabComparison,
} from '../../../supabase/functions/analyze-ticker/lab-comparison-types';
export type {
 LabCompany,LabComparison,LabComparisonDefinition,LabCoverage,LabPanel,LabSavedComparison,LabSource,
} from '../../../supabase/functions/analyze-ticker/lab-comparison-types';

export const labCompare=(definition:LabComparisonDefinition,signal?:AbortSignal)=>
 analyticsApi<LabComparison>('labCompare',{definition},signal);
export const labCompareList=(signal?:AbortSignal)=>
 analyticsApi<{items:LabSavedComparison[]}>('labCompareList',{},signal);
export const labCompareSave=(value:{name:string;definition:LabComparisonDefinition}&({requestId:string}|Pick<LabSavedComparison,'id'|'revision'>),signal?:AbortSignal)=>
 analyticsApi<LabSavedComparison>('labCompareSave',value,signal);
export const labCompareDelete=({id,revision}:Pick<LabSavedComparison,'id'|'revision'>,signal?:AbortSignal)=>
 analyticsApi<{ok:true}>('labCompareDelete',{id,revision},signal);

export const statusLabel:Record<LabCoverage['status'],string>={ready:'Disponible',partial:'Parcial',unavailable:'Sin cobertura'};
export function comparisonDate(value:string,withTime=false){
 const date=new Date(value);
 if(!Number.isFinite(date.valueOf()))return value;
 return date.toLocaleString('es-ES',{day:'numeric',month:'short',year:'numeric',...(/^\d{4}-\d{2}-\d{2}$/.test(value)?{timeZone:'UTC'}:{}),...(withTime?{hour:'2-digit',minute:'2-digit'}:{})});
}
