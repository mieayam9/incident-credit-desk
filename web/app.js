import './style.css';
import {createClient} from 'genlayer-js';
import {studioDevnet} from 'genlayer-js/chains';
import {fields, parseReceipt,maxFee,STUDIO_ID,EXPLORER} from './model.js';

const $=id=>document.getElementById(id);
const reader=createClient({chain:studioDevnet});
const saveKey='incident-desk-studio-pending';
let quote, busy=false, pending;
try{pending=JSON.parse(sessionStorage.getItem(saveKey))}catch{}
function persist(v){pending=v; try{sessionStorage.setItem(saveKey,JSON.stringify(v))}catch{}}
const writeArgs=q=>({address:q.address,functionName:'assess',args:[q.incident],value:0n});
const getFields=()=>fields($('contract').value.trim(),$('incident').value.trim());
const say=s=>{$('notice').textContent=s};
const provider=()=>window.okxwallet?.ethereum??window.okxwallet??window.ethereum;
const deadline=(p,ms=18000)=>{let timer;return Promise.race([p,new Promise((_,r)=>{timer=setTimeout(()=>r(Error('Network response timed out.')),ms)})]).finally(()=>clearTimeout(timer))};
function controls(){
  $('read').disabled=busy;
  $('prepare').disabled=busy||!!pending;
  $('send').hidden=!quote;
  $('send').disabled=busy||!!pending;
  $('check').hidden=!pending?.hash;
  $('check').disabled=busy;
  $('txlink').hidden=!pending?.hash && !$('txlink').dataset.finished;
  if(pending?.hash)$('txlink').href=EXPLORER+'/tx/'+pending.hash;
}
async function run(task){if(busy)return;busy=true;controls();try{await task()}catch(e){say(String(e.shortMessage||e.message||e).slice(0,260))}finally{busy=false;controls()}}
async function livePolicy(q){
  const r=await deadline(reader.readContract({address:q.address,functionName:'policy',args:[],transactionHashVariant:'latest-final'}));
  const p=JSON.parse(r);
  if(p.source!=='https://www.githubstatus.com/api/v2/incidents.json'||!Number.isInteger(p.threshold_minutes)||!Number.isInteger(p.credit_bps))throw Error('Address did not return an Incident Credit Desk policy.');
  $('rule').textContent='On-chain policy: '+p.threshold_minutes+' minutes minimum · advisory credit '+(p.credit_bps/100)+'%.';
  return p;
}
async function read(q){
  $('receipt').textContent='Reading finalized state…';
  try{
    await livePolicy(q);
    const r=await deadline(reader.readContract({address:q.address,functionName:'receipt',args:[q.incident],transactionHashVariant:'latest-final'}));
    const x=parseReceipt(r,q.incident);
    $('receipt').replaceChildren();
    if(!x){$('receipt').textContent='No finalized receipt for this incident.';return false;}
    const value=document.createElement('div');value.className='value';value.textContent=x.credit_bps/100+'% advisory credit';
    const details=document.createElement('dl');
    const labels={eligible:'Meets the policy',duration_below_threshold:'Incident window too short',impact_below_major:'Incident impact below major',actions_not_listed:'Actions not listed as affected'};
    for(const [k,v] of [['Decision',labels[x.reason]],['Provider incident window',(x.duration_ms/60000).toFixed(2)+' minutes'],['Published impact',x.incident_impact],['Opened (UTC)',x.started_at],['Resolved (UTC)',x.resolved_at]]){
      const dt=document.createElement('dt');dt.textContent=k;const dd=document.createElement('dd');dd.textContent=v;details.append(dt,dd);
    }
    const link=document.createElement('a');link.href='https://www.githubstatus.com/incidents/'+q.incident;link.textContent='Official incident evidence ↗';link.target='_blank';link.rel='noopener noreferrer';
    $('receipt').append(value,details,link);
    return true;
  }catch(e){$('receipt').textContent='No verified receipt displayed.';throw e;}
}
function resetView(){quote=null;$('receipt').textContent='No finalized receipt loaded.';$('rule').textContent='Read the live policy to verify the selected address.';controls();}
for(const id of ['contract','incident'])$(id).addEventListener('input',resetView);
for(const b of document.querySelectorAll('[data-id]')) b.onclick=()=>{$('incident').value=b.dataset.id;resetView()};
$('read').onclick=()=>run(async()=>{const ok=await read(getFields());say(ok?'Loaded from finalized Studio Dev state.':'No finalized decision recorded yet.');});
async function checkWallet(p,expected){
  if(!p?.request)throw Error('Connect OKX or another browser wallet first.');
  if(BigInt(await p.request({method:'eth_chainId'}))!==STUDIO_ID)throw Error('Switch your wallet to GenLayer Studio Dev (61997). No spend was requested.');
  const a=(await p.request({method:'eth_accounts'}))[0];
  if(!a||expected&&a.toLowerCase()!==expected.toLowerCase())throw Error('Wallet account changed or is disconnected.');
  return a;
}
$('prepare').onclick=()=>run(async()=>{
  if(pending)throw Error('A previous transaction is pending. Check the Explorer first.');
  const q=getFields();if(await read(q)){say('This receipt is already finalized. No new transaction is necessary.');return;}
  const p=provider();if(!p?.request)throw Error('Install or unlock a browser wallet for writes.');
  await p.request({method:'eth_requestAccounts'});
  const account=await checkWallet(p);
  const writer=createClient({chain:studioDevnet,account,provider:p});
  const fees=await deadline(writer.estimateTransactionFeesForWrite(writeArgs(q)));
  const fee=maxFee(fees);
  quote={...q,p,account,fees,until:Date.now()+60000};
  say('Fee deposit estimate: '+(Number(fee)/1e18).toFixed(8)+' test GEN. No payout. Review and confirm only in your wallet.');
});
async function check(){
  const q=pending;
  if(!q?.hash)return;
  if (!(await read(q))) {
    const tx=await deadline(reader.getTransaction({hash:q.hash}),14000);
    if ((tx?.statusName ?? tx?.status)!=='FINALIZED') {say('Not final yet. Do not resend.');return;}
    const ok=await read(q);
    if (!ok) {$('txlink').dataset.finished='yes';persist(null);say('Finalized without a recorded receipt. Inspect the transaction.');return;}
  }
  $('txlink').dataset.finished='yes';
  persist(null);
  say('Finalized and the incident receipt is readable.');
  return;

}
$('check').onclick=()=>run(check);
$('send').onclick=()=>run(async()=>{
  const q=quote;quote=null;
  if(!q||pending||Date.now()>q.until)throw Error('Prepare a fresh quote.');
  const selected=getFields();
  if(selected.address!==q.address||selected.incident!==q.incident)throw Error('Inputs changed. Prepare again.');
  await checkWallet(q.p,q.account);
  const writer=createClient({chain:studioDevnet,account:q.account,provider:q.p});
  persist({address:q.address,incident:q.incident});
  say('Waiting for wallet confirmation.');
  let hash;
  try {hash=await writer.writeContract({...writeArgs(q),fees:q.fees,validUntil:BigInt(Math.floor(Date.now()/1000)+150)});}
  catch(e){if(e.code===4001||e.cause?.code===4001){persist(null);throw Error('Wallet request declined.');}throw Error('Could not verify broadcast. Check wallet activity before trying again.');}
  if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('No verified transaction hash. Check wallet activity before retrying.');
  persist({address:q.address,incident:q.incident,hash});
  say('Broadcast. Check finality before sending again.');
  controls();
  await check();
});
const publishedAddress='0x88b9f15B7337069313956a04f65Da17441599CeB';
const local=['127.0.0.1','localhost'].includes(location.hostname);
const urlAddress=local?new URL(location.href).searchParams.get('contract'):publishedAddress;
if(!local)$('contract').readOnly=true;
if(urlAddress && /^0x[0-9a-fA-F]{40}$/.test(urlAddress))$('contract').value=urlAddress;
if(pending){$('contract').value=pending.address;$('incident').value=pending.incident;say(pending.hash?'Check finality for the saved transaction.':'Broadcast status is unknown. Check wallet activity before sending again.');}
controls();

if(!local&&!pending)$('read').click();
