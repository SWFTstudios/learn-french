
import { PATTERNS } from './data/functions.js';
import { newCard } from './srs.js';

export const SKILL_BY_ID = new Map(PATTERNS.map(p => [p.id,p]));
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
export function recordEvidence(state,id,kind,now=Date.now()) {
  if (!SKILL_BY_ID.has(id) || !['seen','help','independent','review','miss'].includes(kind)) return false;
  state.skillEvidence ||= {};
  state.cards ||= {};
  const e = own(state.skillEvidence,id) ? state.skillEvidence[id] : {seen:0,help:0,independent:0,review:0,miss:0,last:0};
  e[kind] = (e[kind] || 0)+1; e.last=now;
  state.skillEvidence[id]=e;
  if (!own(state.cards,id)) state.cards[id]=newCard(id,now);
  if (kind==='help'||kind==='miss') state.cards[id].due=Math.min(state.cards[id].due,now);
  return true;
}
export function statusOf(state,id) {
  const e=state.skillEvidence?.[id];
  if (!e) return '';
  if (e.independent) return 'Used independently in chat';
  if (e.help || e.miss) return 'Needs practice';
  if (e.review) return 'Practised in lessons';
  return 'Encountered in conversation';
}
export function priorityIds(state,limit=8) {
  return Object.entries(state.skillEvidence||{}).filter(([id])=>SKILL_BY_ID.has(id)).sort((a,b)=>{
    const score=e=>(e.help||0)*2+(e.miss||0)*3-(e.independent||0)-(e.review||0);
    return score(b[1])-score(a[1]) || b[1].last-a[1].last;
  }).filter(([,e])=>(e.help||0)+(e.miss||0)+(e.seen||0)>(e.review||0)).slice(0,limit).map(([id])=>id);
}
