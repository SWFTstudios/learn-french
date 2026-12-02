// XP for texting. Rewards effort and quality, not volume: a real sentence beats
// "ok", natural French beats a message that needed fixing, a perfect message (nothing to fix)
// earns a bonus on top, trying a new move or using a pattern on your own earns a bonus, and spam
// earns nothing.
// Pure functions (tested).

import { normalize, similarity } from './answer.js';

export const DAILY_FULL_RATE = 60; // chat XP per day at the full rate; after that, half
export const MAX_PER_MESSAGE = 10;
export const PERFECT_BONUS = 2; // a message the coach found nothing to fix in (green bubble, glowing border)

const words = (text) => normalize(text).split(' ').filter((w) => /[a-z]/.test(w));

// previous: your earlier messages in this conversation (texts)
// feedback: the coach's verdict for this message ({ verdict }) or null (placement)
// moves: conversation-move ids you used in this message
// movesSoFar: move ids already used earlier in this conversation
// evidence: [{ kind: 'independent' | 'help' | 'seen' }] for this message
// suggestions: reply ideas you were offered last turn (texts)
// earnedToday: chat XP already earned today
export function messageXp({ text, previous = [], feedback = null, moves = [], movesSoFar = [], evidence = [], suggestions = [], earnedToday = 0 }) {
  const reasons = [];
  const n = words(text).length;
  if (n < 2) return { xp: 0, reasons: ['Too short to count'] };
  if (previous.slice(-6).some((p) => similarity(p, text) >= 0.85)) return { xp: 0, reasons: ['Repeated message'] };

  const copied = suggestions.some((s) => similarity(s, text) >= 0.9);
  const effort = copied ? 1 : Math.min(4, Math.ceil(n / 5));
  let xp = effort;
  reasons.push(copied ? '+1 reply idea used' : `+${effort} ${n >= 10 ? 'full message' : 'message'}`);

  if (feedback && !copied) {
    const q = { great: 3, ok: 1 }[feedback.verdict] || 0;
    if (q) {
      xp += q;
      reasons.push(`+${q} ${feedback.verdict === 'great' ? 'natural French' : 'understandable'}`);
    }
  }

  // Perfect: nothing to fix, in a real sentence (not a pasted reply idea, not a one-word greeting).
  if (feedback?.verdict === 'great' && !copied && n >= 3) {
    xp += PERFECT_BONUS;
    reasons.push(`+${PERFECT_BONUS} perfect message`);
  }

  const fresh = [...new Set(moves)].filter((m) => !movesSoFar.includes(m)).slice(0, 2);
  if (fresh.length && !copied) {
    xp += fresh.length;
    reasons.push(`+${fresh.length} new ${fresh.length === 1 ? 'move' : 'moves'}`);
  }

  const own = Math.min(2, evidence.filter((e) => e.kind === 'independent').length);
  if (own && !copied) {
    xp += own * 2;
    reasons.push(`+${own * 2} pattern used on your own`);
  }

  xp = Math.min(MAX_PER_MESSAGE, xp);
  if (earnedToday >= DAILY_FULL_RATE) {
    xp = Math.max(1, Math.floor(xp / 2));
    reasons.push('Half rate after 60 chat XP today');
  }
  return { xp, reasons };
}

// Placement: no per-turn verdict (it's a hidden test), so only effort counts,
// plus a bonus for staying in the conversation.
export function placementFinishXp(elapsed, minutes) {
  const share = Math.min(1, elapsed / Math.max(60, minutes * 60));
  return Math.max(3, Math.round(10 * share));
}

export const movesOf = (messages) => messages.flatMap((m) => (m.role === 'user' ? (m.fb?.moves_used || []).map((x) => x.fn) : []));
