const assert = require('node:assert/strict');
const fs = require('node:fs');
const code = fs.readFileSync('app/api/token/route.js','utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
let reads=0;
const GET = Function('isPapoRequest','papoVoiceConfigured','phoneE164','papoLead','twilio','process',code+';return GET')(
  () => true,()=>true,x=>x,async()=>{reads++;return {state:'blocked'}},
  {jwt:{AccessToken:class {static VoiceGrant=class {};addGrant(){}toJwt(){return 'mock'}}}},
  {env:new Proxy({},{get:()=> 'mock'})});
async function run(source, policy){
  const req=new Request('https://mock.invalid/?mode=prepare&event='+ 'a'.repeat(36)+'&phone=fake&source='+source+'&policy='+policy,{headers:{authorization:'mock'}});
  return (await GET(req)).json();
}
(async()=>{
  assert.equal((await run('manual','crm-v1')).lead.state,'service');
  assert.equal(reads,0);
  assert.equal((await run('manual','')).lead.state,'blocked');
  assert.equal((await run('queue','crm-v1')).lead.state,'blocked');
  assert.equal(reads,2);
})().catch(e=>{console.error(e);process.exitCode=1});
