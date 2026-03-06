const STORAGE_KEY='bacc_v16_state',UNDO_KEY='bacc_v16_undo';
function roundUpToMultiple(v,m){return m<=0?Math.ceil(v):Math.ceil(v/m)*m}
function defaults(){return{settings:{startBankroll:15000,targetPercent:35,targetAmount:5250,keepTarget:true,autoStop:false,minBet:100,maxBet:3000,betMultiple:100,profitTarget:500,payoutMultiplier:8},bankroll:15000,lastResult:15000,player:{active:[],pl:0,history:[]},banker:{active:[],pl:0,history:[]},ladder:[],targetShown:false,pending:{player:null,banker:null},roundPairs:[],session:{shoesPlayed:0,totalProfitToday:0,largestDrawdown:0,largestWin:0,shoeProfits:[]}}}
function load(k,f){try{const r=localStorage.getItem(k);return r?JSON.parse(r):f}catch{return f}}
let state=load(STORAGE_KEY,defaults()),undoStack=load(UNDO_KEY,[]); if(!Array.isArray(undoStack)) undoStack=[];
function save(){localStorage.setItem(STORAGE_KEY,JSON.stringify(state));localStorage.setItem(UNDO_KEY,JSON.stringify(undoStack.slice(-50)))}
function snapshot(){undoStack.push(JSON.parse(JSON.stringify(state)));undoStack=undoStack.slice(-50)}
function syncTargetFromAmount(){const s=state.settings;s.targetPercent=+((s.targetAmount/s.startBankroll)*100).toFixed(2)}
function syncTargetFromPercent(){const s=state.settings;s.targetAmount=Math.round(s.startBankroll*s.targetPercent/100)}
function generateLadder(){const s=state.settings;let prev=0;state.ladder=[];for(let step=1;step<=25;step++){let req=(prev+s.profitTarget)/s.payoutMultiplier;let bet=Math.max(s.minBet,roundUpToMultiple(req,s.betMultiple));bet=Math.min(bet,s.maxBet);state.ladder.push({step,bet,netIfHit:bet*s.payoutMultiplier-prev});prev+=bet}}
function betForStage(stage){if(!state.ladder.length) generateLadder(); return state.ladder[Math.min(stage,state.ladder.length)-1].bet}
function totalBet(side){return side.active.reduce((s,x)=>s+betForStage(x.stage),0)}
function totalExposureNow(){return totalBet(state.player)+totalBet(state.banker)}
function projectedExposure(rounds){const calc = side => side.active.reduce((sum,x)=>{let local=0; for(let i=0;i<rounds;i++){ local += betForStage(Math.min(x.stage+i, state.ladder.length)); } return sum+local;},0); return calc(state.player)+calc(state.banker);}
function riskStatus(current, exposure){ const ratio = current>0 ? exposure/current : 1; if(ratio < 0.05) return 'SAFE'; if(ratio < 0.12) return 'CAUTION'; return 'HIGH RISK'; }
function nextShoeSuggestedBankroll(){ return state.settings.startBankroll + projectedExposure(3); }
function shoeProfit(){ return state.bankroll - state.settings.startBankroll; }
function recordShoeToSession(){
  const p = shoeProfit();
  if(state.roundPairs.length===0) return;
  state.session.shoesPlayed += 1;
  state.session.totalProfitToday += p;
  state.session.shoeProfits.push(p);
  if(p > state.session.largestWin) state.session.largestWin = p;
  if(p < state.session.largestDrawdown) state.session.largestDrawdown = p;
}
function keypadsLocked(){ return state.settings.autoStop && state.targetShown; }

function applyOne(sideName,result){
  const side=state[sideName];const tBet=totalBet(side);let delta=-tBet;const idx=side.active.findIndex(x=>x.number===result);
  if(result===0){side.active=side.active.map(x=>({...x,stage:x.stage+1}))}
  else if(idx>=0){const hit=side.active[idx];delta+=betForStage(hit.stage)*state.settings.payoutMultiplier;side.active=side.active.filter(x=>x.number!==result).map(x=>({...x,stage:x.stage+1}))}
  else{side.active=side.active.map(x=>({...x,stage:x.stage+1}));side.active.push({number:result,stage:1})}
  side.history.push({round:side.history.length+1,date:new Date().toISOString().slice(0,10),time:new Date().toLocaleTimeString('en-GB'),result,delta});
  side.pl+=delta;state.bankroll+=delta;state.lastResult=state.bankroll
}
function commitRound(){
  if(keypadsLocked()) return;
  if(state.pending.player===null||state.pending.banker===null) return;
  snapshot(); applyOne('player',state.pending.player); applyOne('banker',state.pending.banker);
  state.roundPairs.push({player:state.pending.player,banker:state.pending.banker}); state.roundPairs=state.roundPairs.slice(-50);
  state.pending={player:null,banker:null};
  if(!state.targetShown&&(state.bankroll-state.settings.startBankroll)>=state.settings.targetAmount) state.targetShown=true;
  save(); render()
}
function clearPending(){state.pending={player:null,banker:null}; save(); render()}
function nextBetText(which){const side=state[which];if(!side.active.length)return'–';return side.active.sort((a,b)=>a.number-b.number).map(x=>`${betForStage(x.stage)} on ${x.number}(S${x.stage})`).join(', ')}
function boardHTML(which){const side=state[which];const activeMap=new Map(side.active.map(x=>[x.number,x]));let wonSet=new Set();side.history.forEach(h=>{if(h.result!==0&&!activeMap.has(h.result)) wonSet.add(h.result)});let cards=[];for(let n=1;n<=9;n++){if(activeMap.has(n)){const x=activeMap.get(n),prog=Math.min(100,Math.round((x.stage/25)*100));cards.push(`<div class="num-card active"><div class="n">${n}</div><div class="label">S${x.stage}/25 • Bet ${betForStage(x.stage)}</div><div class="bar"><div style="width:${prog}%"></div></div></div>`)}else if(wonSet.has(n)){cards.push(`<div class="num-card excluded"><div class="n">${n}</div><div class="label">EXCLUDED</div><div class="small">✅</div><div class="bar"><div style="width:100%"></div></div></div>`)}else{cards.push(`<div class="num-card inactive"><div class="n">${n}</div><div class="label">INACTIVE</div><div class="bar"><div style="width:0%"></div></div></div>`)}}return cards.join('')}
function renderHistory(){let rows=[];const max=Math.max(state.player.history.length,state.banker.history.length);for(let i=max-1;i>=0;i--){const p=state.player.history[i],b=state.banker.history[i];const total=(p?.delta||0)+(b?.delta||0);const bankroll=state.settings.startBankroll+state.player.history.slice(0,i+1).reduce((s,r)=>s+r.delta,0)+state.banker.history.slice(0,i+1).reduce((s,r)=>s+r.delta,0);rows.push(`<tr><td>${i+1}</td><td>${p?.date||b?.date||''}</td><td>${p?.time||b?.time||''}</td><td>${p?.result??''}</td><td>${b?.result??''}</td><td>${p?.delta||0}</td><td>${b?.delta||0}</td><td>${total}</td><td>${bankroll}</td></tr>`)}document.getElementById('historyTable').innerHTML=`<table><thead><tr><th>#</th><th>Date</th><th>Time</th><th>P</th><th>B</th><th>P Δ</th><th>B Δ</th><th>Total</th><th>Bankroll</th></tr></thead><tbody>${rows.join('')||"<tr><td colspan='9'>No history</td></tr>"}</tbody></table>`}
function renderAnalyticsTable(){let rows=[];for(let n=1;n<=9;n++){const pSeen=state.player.history.filter(h=>h.result===n).length,bSeen=state.banker.history.filter(h=>h.result===n).length,pActive=state.player.active.find(x=>x.number===n),bActive=state.banker.active.find(x=>x.number===n);rows.push(`<tr><td>${n}</td><td>${pSeen}</td><td>${pActive?Math.max(0,pActive.stage-1):'-'}</td><td>${state.player.history.filter(h=>h.result===n&&h.delta>0).length}</td><td>${bSeen}</td><td>${bActive?Math.max(0,bActive.stage-1):'-'}</td><td>${state.banker.history.filter(h=>h.result===n&&h.delta>0).length}</td></tr>`)}document.getElementById('analyticsTable').innerHTML=`<table><thead><tr><th>Num</th><th>P Seen</th><th>P Wait</th><th>P Win</th><th>B Seen</th><th>B Wait</th><th>B Win</th></tr></thead><tbody>${rows.join('')}</tbody></table>`}
function renderHeatmaps(){
  const make=(sideName,prefix)=>{const counts=Array.from({length:9},(_,i)=>state[sideName].history.filter(h=>h.result===i+1).length); document.getElementById(prefix).innerHTML=counts.map((c,i)=>`<div class="heat-card ${sideName==='player'?(c?'p1':'p0'):(c?'b1':'b0')}"><div class="n">${i+1} (${c})</div><div class="label">${c?'ACTIVE':'LOW'}</div></div>`).join('');};
  make('player','playerHeatmap'); make('banker','bankerHeatmap');
}
function renderLadder(){document.getElementById('ladderList').innerHTML=state.ladder.map(r=>`<div class="ladder-row"><div>${r.step}</div><input type="number" value="${r.bet}" data-step="${r.step}" class="ladder-input"><div>≥ ${Math.round(r.netIfHit)}</div></div>`).join('');document.querySelectorAll('.ladder-input').forEach(inp=>inp.onchange=e=>{const step=+e.target.dataset.step,val=+e.target.value;if(val>0){state.ladder[step-1].bet=val;let prev=0;state.ladder.forEach(r=>{r.netIfHit=r.bet*state.settings.payoutMultiplier-prev;prev+=r.bet});save();render()}})}
function render(){
  document.getElementById('bigResult').textContent=state.bankroll;
  document.getElementById('pStep').textContent=state.player.active.length?Math.min(...state.player.active.map(x=>x.stage)):1;
  document.getElementById('pActive').textContent=state.player.active.length;
  document.getElementById('pBet').textContent=state.player.active.length?Math.max(...state.player.active.map(x=>betForStage(x.stage))):0;
  document.getElementById('bStep').textContent=state.banker.active.length?Math.min(...state.banker.active.map(x=>x.stage)):1;
  document.getElementById('bActive').textContent=state.banker.active.length;
  document.getElementById('bBet').textContent=state.banker.active.length?Math.max(...state.banker.active.map(x=>betForStage(x.stage))):0;
  document.getElementById('targetMsg').textContent=state.targetShown?'TARGET REACHED FOR THIS SHOE':'';
  document.getElementById('nextPlayer').innerHTML=nextBetText('player');
  document.getElementById('nextBanker').innerHTML=nextBetText('banker');
  document.getElementById('nextTotal').textContent=totalExposureNow();
  document.getElementById('nextExposure').textContent=totalExposureNow();
  const playRiskVal = riskStatus(state.bankroll,totalExposureNow());
  const playRiskEl = document.getElementById('playRisk');
  playRiskEl.textContent = playRiskVal;
  playRiskEl.className = playRiskVal==='SAFE'?'safe':(playRiskVal==='CAUTION'?'caution':'risk');
  document.getElementById('profitThisShoe').textContent = shoeProfit();
  document.getElementById('targetProgress').textContent = `${targetProgressPct()}%`;
  document.getElementById('playerBoardGrid').innerHTML=boardHTML('player');
  document.getElementById('bankerBoardGrid').innerHTML=boardHTML('banker');
  document.getElementById('playerActiveWarn').textContent=state.player.active.length + (state.player.active.length>7?' ⚠':'');
  document.getElementById('bankerActiveWarn').textContent=state.banker.active.length + (state.banker.active.length>7?' ⚠':'');
  document.getElementById('startBankroll').value=state.settings.startBankroll;
  document.getElementById('targetPercent').value=state.settings.targetPercent;
  document.getElementById('targetAmount').value=state.settings.targetAmount;
  document.getElementById('keepTarget').checked=state.settings.keepTarget;
  document.getElementById('autoStop').checked=state.settings.autoStop;
  document.getElementById('autoStop').checked=state.settings.autoStop;
  document.getElementById('minBet').value=state.settings.minBet;
  document.getElementById('maxBet').value=state.settings.maxBet;
  document.getElementById('betMultiple').value=state.settings.betMultiple;
  document.getElementById('profitTarget').value=state.settings.profitTarget;
  document.getElementById('lastRound').textContent=state.roundPairs.length?`P${state.roundPairs[state.roundPairs.length-1].player}  B${state.roundPairs[state.roundPairs.length-1].banker}`:'—';
  document.getElementById('lastThree').textContent=state.roundPairs.slice(-3).reverse().map(r=>`P${r.player} B${r.banker}`).join('  |  ')||'—';
  
  document.getElementById('handsCount').textContent = state.roundPairs.length;
  document.getElementById('playerRepeats').textContent = state.player.history.filter(h=>h.delta>0).length;
  document.getElementById('bankerRepeats').textContent = state.banker.history.filter(h=>h.delta>0).length;
  const currentProfit = shoeProfit();
  const safeNow = state.bankroll - totalExposureNow();
  const safe3 = state.bankroll - projectedExposure(3);
  const lockedProfit = safeNow - state.settings.startBankroll;
  document.getElementById('shoeProfit').textContent = currentProfit;
  document.getElementById('safeNow').textContent = safeNow;
  document.getElementById('safe3').textContent = safe3;
  document.getElementById('lockedProfit').textContent = lockedProfit;
  const analyticsRiskVal = riskStatus(state.bankroll, totalExposureNow());
  const riskStatusEl = document.getElementById('riskStatus');
  riskStatusEl.textContent = analyticsRiskVal;
  riskStatusEl.className = analyticsRiskVal==='SAFE'?'safe':(analyticsRiskVal==='CAUTION'?'caution':'risk');
  document.getElementById('nextShoeSuggestion').textContent = nextShoeSuggestedBankroll();
  document.getElementById('shoesPlayed').textContent = state.session.shoesPlayed;
  document.getElementById('profitToday').textContent = state.session.totalProfitToday;
  document.getElementById('avgProfitShoe').textContent = state.session.shoesPlayed ? Math.round(state.session.totalProfitToday/state.session.shoesPlayed) : 0;
  document.getElementById('largestDrawdown').textContent = state.session.largestDrawdown;
  document.getElementById('largestWin').textContent = state.session.largestWin;
  document.querySelectorAll('#playerPad button,#bankerPad button').forEach(el=>el.disabled=keypadsLocked());
  document.querySelectorAll('#playerPad button,#bankerPad button').forEach(el=>el.classList.toggle('disabled', keypadsLocked()));
  document.getElementById('handsCount').textContent = state.roundPairs.length;
  document.getElementById('playerRepeats').textContent = state.player.history.filter(h=>h.delta>0).length;
  document.getElementById('bankerRepeats').textContent = state.banker.history.filter(h=>h.delta>0).length;
  const currentProfit = shoeProfit();
  const safeNow = state.bankroll - totalExposureNow();
  const safe3 = state.bankroll - projectedExposure(3);
  const lockedProfit = safeNow - state.settings.startBankroll;
  document.getElementById('shoeProfit').textContent = currentProfit;
  document.getElementById('safeNow').textContent = safeNow;
  document.getElementById('safe3').textContent = safe3;
  document.getElementById('lockedProfit').textContent = lockedProfit;
  document.getElementById('nextShoeSuggestion').textContent = nextShoeSuggestedBankroll();
  document.getElementById('shoesPlayed').textContent = state.session.shoesPlayed;
  document.getElementById('profitToday').textContent = state.session.totalProfitToday;
  document.getElementById('avgProfitShoe').textContent = state.session.shoesPlayed ? Math.round(state.session.totalProfitToday/state.session.shoesPlayed) : 0;
  document.getElementById('largestDrawdown').textContent = state.session.largestDrawdown;
  document.getElementById('largestWin').textContent = state.session.largestWin;
  document.querySelectorAll('#playerPad button,#bankerPad button').forEach(el=>el.disabled=keypadsLocked());
  document.querySelectorAll('#playerPad button,#bankerPad button').forEach(el=>el.classList.toggle('disabled', keypadsLocked()));
  renderHistory(); renderAnalyticsTable(); renderHeatmaps(); renderPredictor(); renderLadder();
}
function switchTab(tab){
  document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
  document.querySelectorAll('.navbtn').forEach(x=>x.classList.remove('active'));
  document.getElementById(`tab-${tab}`).classList.add('active');
  document.querySelector(`.navbtn[data-tab="${tab}"]`).classList.add('active');
  window.scrollTo({top:0, behavior:'instant'});
}`).classList.add('active');document.querySelector(`.navbtn[data-tab="${tab}"]`).classList.add('active');}
function buildPad(elId,side){
  const el = document.getElementById(elId);
  el.innerHTML = "";
  [0,1,2,3,4,5,6,7,8,9].forEach(n => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = n;
    b.dataset.pad = side;
    b.dataset.value = String(n);
    b.addEventListener('click', (e) => {
      e.preventDefault();
      setPending(side, n);
    });
    b.addEventListener('touchstart', (e) => {
      e.preventDefault();
      setPending(side, n);
    }, {passive:false});
    el.appendChild(b);
  });
})}
document.getElementById('undoBtn').onclick=()=>{if(!undoStack.length)return;state=undoStack.pop();save();render()}
document.getElementById('clearBtn').onclick=()=>{if(state.roundPairs.length && !confirm(`Confirm reset shoe? Current profit: ${shoeProfit()}`)) return; snapshot(); recordShoeToSession(); const session=JSON.parse(JSON.stringify(state.session)); const settings=JSON.parse(JSON.stringify(state.settings)); state=defaults(); state.settings=settings; state.session=session; state.bankroll=settings.startBankroll; state.lastResult=state.bankroll; generateLadder(); save(); render()}
document.getElementById('saveResults').onclick=()=>{const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='baccarat_results.json';a.click()}
document.getElementById('exportReport').onclick=()=>{ const rows=[['Shoes Played',state.session.shoesPlayed],['Total Profit Today',state.session.totalProfitToday],['Average Profit Per Shoe',state.session.shoesPlayed?Math.round(state.session.totalProfitToday/state.session.shoesPlayed):0],['Largest Drawdown',state.session.largestDrawdown],['Largest Win',state.session.largestWin],['Current Shoe Profit',shoeProfit()],['Safe Bankroll Now',state.bankroll-totalExposureNow()],['Safe Bankroll 3 Rounds',state.bankroll-projectedExposure(3)],['Suggested Bankroll Next Shoe',nextShoeSuggestedBankroll()]]; const csv=rows.map(r=>r.join(',')).join('\n'); const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='baccarat_report.csv'; a.click(); }
document.getElementById('exportReport').onclick=()=>{ const rows=[['Shoes Played',state.session.shoesPlayed],['Total Profit Today',state.session.totalProfitToday],['Average Profit Per Shoe',state.session.shoesPlayed?Math.round(state.session.totalProfitToday/state.session.shoesPlayed):0],['Largest Drawdown',state.session.largestDrawdown],['Largest Win',state.session.largestWin],['Current Shoe Profit',shoeProfit()],['Safe Bankroll Now',state.bankroll-totalExposureNow()],['Safe Bankroll 3 Rounds',state.bankroll-projectedExposure(3)],['Suggested Bankroll Next Shoe',nextShoeSuggestedBankroll()]]; const csv=rows.map(r=>r.join(',')).join('\n'); const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='baccarat_report.csv'; a.click(); }
document.getElementById('importResultsBtn').onclick=()=>document.getElementById('importResultsFile').click()
document.getElementById('importResultsFile').onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{try{state=JSON.parse(r.result);save();render()}catch{}};r.readAsText(f)}
document.getElementById('applySettings').onclick=()=>{const s=state.settings;s.startBankroll=+document.getElementById('startBankroll').value||30000;s.targetPercent=+document.getElementById('targetPercent').value||35;s.targetAmount=+document.getElementById('targetAmount').value||10500;s.keepTarget=document.getElementById('keepTarget').checked;s.autoStop=document.getElementById('autoStop').checked;s.minBet=+document.getElementById('minBet').value||100;s.maxBet=+document.getElementById('maxBet').value||3000;s.betMultiple=+document.getElementById('betMultiple').value||100;s.profitTarget=+document.getElementById('profitTarget').value||500;generateLadder();save();render()}
document.getElementById('generateLadder').onclick=()=>{const s=state.settings;s.minBet=+document.getElementById('minBet').value||100;s.maxBet=+document.getElementById('maxBet').value||3000;s.betMultiple=+document.getElementById('betMultiple').value||100;s.profitTarget=+document.getElementById('profitTarget').value||500;generateLadder();save();render()}
document.getElementById('targetAmount').addEventListener('input',()=>{state.settings.startBankroll=+document.getElementById('startBankroll').value||30000;state.settings.targetAmount=+document.getElementById('targetAmount').value||0;syncTargetFromAmount();document.getElementById('targetPercent').value=state.settings.targetPercent})
document.getElementById('targetPercent').addEventListener('input',()=>{state.settings.startBankroll=+document.getElementById('startBankroll').value||30000;state.settings.targetPercent=+document.getElementById('targetPercent').value||0;syncTargetFromPercent();document.getElementById('targetAmount').value=state.settings.targetAmount})

buildPad('playerPad','player');buildPad('bankerPad','banker');if(!state.ladder.length) generateLadder();render();switchTab('play');
if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js'))}


function bindNavTabs(){
  document.querySelectorAll('.navbtn').forEach(btn => {
    const handler = (e) => {
      e.preventDefault();
      const tab = btn.dataset.tab;
      if(tab) switchTab(tab);
    };
    btn.addEventListener('click', handler, {passive:false});
    btn.addEventListener('touchstart', handler, {passive:false});
  });
}

window.addEventListener('DOMContentLoaded', () => {
  bindNavTabs();
});
