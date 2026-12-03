// #/about: who makes Parlons and why. Linked quietly from the bottom of You and Settings only.

import { icon } from '../ui.js';

const SITE = 'https://swftstudios.com';

const SECTIONS = [
  {
    h: 'We build for transformation',
    p: 'Every SWFT product has one purpose: positive transformation. We design strategic workflows that help you embody a goal until it becomes real. We are not the destination. We are the tool that connects you to it.',
  },
  {
    h: 'Why Parlons exists',
    p: 'Most apps teach you a language. We wanted to build the workflow that changes how you think, so French stops being something you study and becomes part of who you are.',
  },
  {
    h: 'A few minutes at a time',
    p: 'The way there is to use it every day, woven through your day: a phrase on the commute, a quick chat while the coffee brews, whenever you have a few minutes to spare. Those minutes grow, until one day you notice your days are full of French, learned naturally.',
  },
];

export function renderAbout() {
  return `<a href="#/account" class="back">${icon('back')}You</a>
  <header class="page-head"><h1>About SWFT Studios</h1><p class="lede">Parlons is a SWFT Studios app. We make tools for transformation.</p></header>
  <div class="about">
    ${SECTIONS.map((s) => `<section class="card about-card"><h3>${s.h}</h3><p>${s.p}</p></section>`).join('')}
    <p class="about-sign">Thank you for learning with us.<br><strong>SWFT Studios</strong></p>
    <div class="row-actions"><a class="btn" href="${SITE}" target="_blank" rel="noopener">Visit swftstudios.com ${icon('link')}</a></div>
  </div>`;
}

// The quiet link at the bottom of You and Settings.
export const aboutLink = () => `<p class="about-foot"><a href="#/about">About SWFT Studios</a></p>`;
