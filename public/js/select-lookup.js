// Highlight a word, a phrase or part of a sentence in any French text: once you stop
// adjusting the selection, a small "Look up" button appears next to it. Tapping it opens
// the dictionary card for exactly what you highlighted, explained in its sentence.

import { openDictionary, frenchHost, contextOf } from './dictionary.js';
import { esc, icon } from './ui.js';

const MAX_CHARS = 120;
const MAX_WORDS = 10;
const SETTLE = 450; // ms after the last change to the selection
const EDGES = /^[\s,.;:!?«»"“”()…–—-]+|[\s,.;:!?«»"“”()…–—-]+$/g;

let pill = null;
let current = null;
let timer = null;
let pointerDown = false;

function picked() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const text = sel.toString().replace(/\s+/g, ' ').replace(EDGES, '').trim();
  if (!text || text.length > MAX_CHARS || text.split(' ').length > MAX_WORDS || !/\p{L}/u.test(text)) return null;
  const range = sel.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const host = frenchHost(node.nodeType === 1 ? node : node.parentElement);
  if (!host) return null;
  const rect = range.getBoundingClientRect();
  if (!rect.width && !rect.height) return null;
  return { text, context: contextOf(host, text), rect };
}

function hide() {
  current = null;
  pill?.classList.remove('show');
}

function place(rect) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const w = pill.offsetWidth;
  const h = pill.offsetHeight;
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - 8);
  // On touch screens the system's own copy/paste menu sits above the selection: go below it.
  let top = coarse ? rect.bottom + 12 : rect.top - h - 10;
  if (top < 8) top = rect.bottom + 12;
  if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 10);
  pill.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function show() {
  timer = null;
  if (pointerDown) return;
  const p = picked();
  if (!p) return hide();
  current = p;
  const short = p.text.length > 28 ? `${p.text.slice(0, 26)}…` : p.text;
  pill.innerHTML = `${icon('search')}<span>Look up</span><b lang="fr">${esc(short)}</b>`;
  pill.setAttribute('aria-label', `Look up “${p.text}” in the dictionary`);
  pill.classList.add('show');
  place(p.rect);
}

const settle = (wait = SETTLE) => {
  clearTimeout(timer);
  timer = setTimeout(show, wait);
};

export function bindSelectLookup() {
  pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'sel-lookup';
  document.body.append(pill);
  // Keep the selection while the button is pressed.
  pill.addEventListener('pointerdown', (e) => e.preventDefault());
  pill.addEventListener('mousedown', (e) => e.preventDefault());
  pill.addEventListener('click', () => {
    const p = current;
    hide();
    if (!p) return;
    window.getSelection()?.removeAllRanges();
    openDictionary(p.text, p.context);
  });

  document.addEventListener('selectionchange', () => {
    if (current) hide();
    settle();
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target === pill || pill.contains(e.target)) return;
      pointerDown = true;
    },
    true,
  );
  document.addEventListener(
    'pointerup',
    () => {
      pointerDown = false;
      settle(200);
    },
    true,
  );
  document.addEventListener('pointercancel', () => (pointerDown = false), true);
  window.addEventListener('scroll', () => current && hide(), true);
  window.addEventListener('resize', hide);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hide());
}
