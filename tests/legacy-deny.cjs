const assert=require('node:assert/strict'), fs=require('node:fs');
function load(file,fn,mocks){
 const source=fs.readFileSync(file,'utf8').replace(/^import [^;]+;/gm,'').replace(/^export /gm,'');
 return Function(...Object.keys(mocks),source+';return '+fn)(...Object.values(mocks));
}
const row={id_lead:'x',lead_id:'x',telefone:'+5511999990000',sheet_row:2};
let mode, calls=[];
const protectPhone=load('lib/papo-denial.js','protectPhone',{
 phoneE164:x=>x, listarLeadsBaseGeral:async()=>[row],
 process:{env:{PAPO_RETO_API_TOKEN:'x'.repeat(64),PAPO_RETO_VOICE_URL:'https://mock.invalid'}},
 fetch:async(url,opts)=>{
  assert.deepEqual(JSON.parse(opts.body),{action:'legacy_deny',phone:row.telefone});
  calls.push('crm');
  if(mode==='offline')throw Error();
  return Response.json({saved:mode!=='reject'});
 }
});
const post=load('app/api/leads/bloquear/route.js','POST',{protectPhone,isBaseGeralConfigured:()=>true,
 bloquearLeadBaseGeral:async()=>{calls.push('sheet');if(mode==='sheet')throw Error();return {ok:true,lead:row}}});
(async()=>{
 for(mode of ['offline','reject','sheet','ok','mismatch']){
  calls=[];
  const res=await post({json:async()=>mode==='mismatch'?{...row,telefone:'other'}:row});
  assert.equal(res.ok,mode==='ok');
  assert.deepEqual(calls,mode==='mismatch'?[]:['offline','reject'].includes(mode)?['crm']:['crm','sheet']);
 }
})().catch(e=>{console.error(e);process.exitCode=1});
