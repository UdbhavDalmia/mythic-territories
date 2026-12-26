/** Resumable fixed-seed strength runs. State is a JSON array, rewritten after each game. */
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as Logic from '../shared/logic.js';
import { legalActions, applyAction, isTerminal } from '../shared/ai/engine.js';
import { actionSig } from '../shared/ai/candidates.js';
import { seededRng } from '../shared/ai/helpers.js';
import { eloDiff } from './lib/stats.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REGISTER_HOOKS_PATH = fileURLToPath(new URL('../test/helpers/registerHooks.js', import.meta.url));
const PAIRS = {
  'normal-vs-greedy1ply': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'module', file: 'bots/greedy1ply.mjs' }],
  'hard-vs-normal': [{ kind: 'ai', level: 'hard', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'balanced' }],
  'normal-vs-approach': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'module', file: 'bots/approach.mjs' }],
  'balanced-vs-aggressor': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'aggressor' }],
  'balanced-vs-turtle': [{ kind: 'ai', level: 'normal', personality: 'balanced' }, { kind: 'ai', level: 'normal', personality: 'turtle' }]
};
const BUDGET = { normal: 1000, hard: 3000, module: 1000 };
const rngFor = seededRng;
async function play(job) {
  const [a,b] = job.spec;
  const modules = await Promise.all([a,b].map(async s => s.kind === 'module' ? import(pathToFileURL(path.join(HERE,s.file)).href) : null));
  const gs={testMode:false,quiet:true}; Logic.initGame(gs); gs.gameStarted=true;
  const totals={}; for (const s of [a,b]) { const k=s.level||'module'; totals[k] ||= {ms:0,moves:0}; }
  let illegal=0, overCap=0, emptyPool=0, plies=0;
  const rand=rngFor(job.seed);
  for (; plies<200; plies++) {
    const term=isTerminal(gs); if (term.over) return result(term.winner,plies);
    const actions=legalActions(gs); if (!actions?.length) { emptyPool++; return result('draw',plies); }
    const snow=gs.currentTurn==='snow'; const botIndex=(snow===job.snowIsA)?0:1; const spec=job.spec[botIndex];
    const level=spec.level||'module', budget=BUDGET[level]||1000, start=process.hrtime.bigint();
    let picked;
    try {
      const out=spec.kind==='module' ? modules[botIndex].chooseAction(gs,{timeMs:budget,seed:(job.seed*10007+plies)>>>0,rng:rand}) : await (await import('../shared/ai/bot.js')).chooseAction(gs,{level:spec.level,personality:spec.personality,timeMs:budget,seed:(job.seed*10007+plies)>>>0,rng:rand});
      picked=out?.action ?? out;
    } catch { picked=null; }
    const elapsed=Number(process.hrtime.bigint()-start)/1e6; totals[level].ms+=elapsed; totals[level].moves++;
    if(elapsed>budget*1.15) overCap++;
    const valid=picked && actions.some(x=>actionSig(x)===actionSig(picked));
    if(!valid) { illegal++; picked=actions[Math.floor(rand()*actions.length)]; }
    try { Logic.withGameState(gs,()=>applyAction(gs,picked)); } catch { illegal++; const fallback=actions[0]; try { Logic.withGameState(gs,()=>applyAction(gs,fallback)); } catch { emptyPool++; return result('draw',plies+1); } }
  }
  return result('draw',200);
  function result(winner, count) {
    const winningBot=winner==='draw'||winner===null?'draw':((winner==='snow')===job.snowIsA?'A':'B');
    return {pair:job.pair,seed:job.seed,snowIsA:job.snowIsA,result:winningBot,winningFaction:winner||'draw',plies:count,ms:totals,illegal,overCap,emptyPool};
  }
}
if (!isMainThread) {
  const r=await play(workerData); parentPort.postMessage(r);
} else {
  const args=Object.fromEntries(process.argv.slice(2).map(x=>{const i=x.indexOf('=');return [x.slice(2,i),x.slice(i+1)];}));
  const pairName=args.pair, games=Number(args.games), workers=Math.max(1,Number(args.workers||1)), statePath=path.resolve(args.state||'strength-state.json');
  if(!PAIRS[pairName]||!Number.isInteger(games)||games<1) throw new Error('Use --pair=<supported pair> --games=N [--workers=K] --state=path.json');
  const rows=fs.existsSync(statePath)?JSON.parse(fs.readFileSync(statePath,'utf8')):[]; if(!Array.isArray(rows)) throw new Error('State file must contain a JSON array');
  const existing=new Set(rows.filter(r=>r.pair===pairName).map(r=>`${r.seed}:${r.snowIsA}`));
  const pending=Array.from({length:games},(_,i)=>({pair:pairName,seed:42000+i,snowIsA:i%2===0,spec:PAIRS[pairName]})).filter(j=>!existing.has(`${j.seed}:${j.snowIsA}`));
  fs.mkdirSync(path.dirname(statePath),{recursive:true});
  const saveState=()=>{const tmp=`${statePath}.tmp`;fs.writeFileSync(tmp,JSON.stringify(rows,null,2)+'\n');fs.renameSync(tmp,statePath);};
  let next=0, active=0;
  await new Promise((resolve,reject)=>{ const launch=()=>{while(active<workers&&next<pending.length){const j=pending[next++];active++;const w=new Worker(fileURLToPath(import.meta.url),{workerData:j,execArgv:['--import',REGISTER_HOOKS_PATH]});w.once('message',r=>{rows.push(r);try{saveState();}catch(e){reject(e);return;}active--;launch();if(!active&&next>=pending.length)resolve();});w.once('error',reject);w.once('exit',c=>{if(c!==0)reject(new Error(`worker exited ${c}`));});} if(!active&&next>=pending.length)resolve();};launch(); });
  const selected=rows.filter(r=>r.pair===pairName&&r.seed>=42000&&r.seed<42000+games).sort((x,y)=>x.seed-y.seed);
  const wins=selected.filter(r=>r.result==='A').length, losses=selected.filter(r=>r.result==='B').length, draws=selected.filter(r=>r.result==='draw').length;
  const wilson=(w,n)=>{if(!n)return [0,0];const z=1.96,p=w/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;return [c-h,c+h];};
  console.log('| Metric | Value |'); console.log('|---|---|');
  console.log(`| ${pairName} W / D / L (Elo) | ${wins} / ${draws} / ${losses} (${eloDiff(wins,losses,draws) >= 0 ? '+' : ''}${eloDiff(wins,losses,draws)}) |`);
  console.log(`| Bot A win rate (Wilson 95%) | ${(wins/Math.max(1,selected.length)*100).toFixed(1)}% [${(wilson(wins,selected.length)[0]*100).toFixed(1)}%, ${(wilson(wins,selected.length)[1]*100).toFixed(1)}%] |`);
  for(const faction of ['snow','ash']){const n=selected.length,w=selected.filter(r=>r.winningFaction===faction).length;console.log(`| ${faction} faction win rate | ${(100*w/Math.max(1,n)).toFixed(1)}% (${w}/${n}) |`);}
  const levels={};for(const r of selected)for(const [k,v] of Object.entries(r.ms)){levels[k] ||= {ms:0,moves:0};levels[k].ms+=v.ms;levels[k].moves+=v.moves;} for(const [k,v] of Object.entries(levels)) console.log(`| ${k} ms per move | ${(v.ms/Math.max(1,v.moves)).toFixed(2)} |`);
  const illegal=selected.reduce((s,r)=>s+r.illegal,0), over=selected.reduce((s,r)=>s+r.overCap,0), empty=selected.reduce((s,r)=>s+r.emptyPool,0), decisive=wins+losses, drawsPct=100*draws/Math.max(1,selected.length);
  const gates=[];if(pairName==='normal-vs-greedy1ply') gates.push(['normal wins >=75% decisive',wins/Math.max(1,decisive)>=.75],['draws <25%',drawsPct<25]);if(pairName==='hard-vs-normal')gates.push(['hard wins >=60% decisive',wins/Math.max(1,decisive)>=.60]);gates.push(['0 illegal',illegal===0],['0 moves over cap by >15%',over===0],['0 empty pools',empty===0]); for(const [name,ok] of gates)console.log(`${name}: ${selected.length===games?(ok?'PASS':'FAIL'):'NOT MEASURED'}${name==='0 illegal'?` (${illegal})`:name.includes('over cap')?` (${over})`:name==='0 empty pools'?` (${empty})`:''}`);
}
