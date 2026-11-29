import {labPITSettings,valuationImport} from './lab-valuation-history.ts';

export async function captureLabConsensus(env:(key:string)=>string,request:typeof fetch=fetch,now=Date.now()){
 const settings=labPITSettings(env);
 if(!settings.provider||!settings.store)return {status:'disabled',inserted:0};
 const origin=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY');
 if(!origin||!key)throw new Error('LAB_PIT_CONFIGURATION');
 const headers={apikey:key,Authorization:'Bearer '+key};
 const response=await request(origin+'/storage/v1/object/mensorlab-private/consensus-ntm.json',{headers,redirect:'error',signal:AbortSignal.timeout(12000)});
 if(response.status===404||response.status===400){await response.body?.cancel();return {status:'waiting',inserted:0};}
 if(!response.ok){await response.body?.cancel();throw new Error('LAB_PIT_FETCH');}
 const reader=response.body?.getReader();
 if(!reader)throw new Error('LAB_PIT_FETCH');
 const decoder=new TextDecoder();
 let data='',bytes=0;
 try{
  for(;;){
   const part=await reader.read();
   if(part.done)break;
   bytes+=part.value.byteLength;
   if(bytes>2400000)throw new Error('LAB_PIT_SIZE');
   data+=decoder.decode(part.value,{stream:true});
  }
  data+=decoder.decode();
 }finally{await reader.cancel().catch(()=>{});}
 const observations=valuationImport(JSON.parse(data),settings.provider,settings.exportAllowed,now);
 const result=await request(origin+'/rest/v1/rpc/beta_lab_consensus_history',{
  method:'POST',headers:{...headers,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000),
  body:JSON.stringify({op:'ingest',payload:{provider:settings.provider,horizon:'NTM',readStartedAt:new Date(now).toISOString(),observations}}),
 });
 if(!result.ok){await result.body?.cancel();throw new Error('LAB_PIT_WRITE');}
 const outcome=await result.json();
 return {status:'imported',inserted:Number.isSafeInteger(outcome?.inserted)?outcome.inserted:0};
}
