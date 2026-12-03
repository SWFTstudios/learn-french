// #/about: who makes Parlons and why. Linked quietly from the bottom of You and Settings only.

import { icon } from '../ui.js';

const SECTIONS = [
  {
    h: 'Built for transformation',
    p: 'SWFT is all about transformation. Everything we make is meant to bring positive change, by applying strategic workflows that help you embody your goal and bring it to life. We are simply the tool that unites you with your goal.',
  },
  {
    h: 'Why we made Parlons',
    p: 'We set out to build the best workflow possible for transforming your mind, so that you are no longer learning a language. The language becomes a part of you.',
  },
  {
    h: 'A few minutes at a time',
    p: 'The best way to get there is to use it every day, throughout your day. Freely and naturally, whenever you have a few minutes to spare. Over time those minutes grow, until your days are filled with a language you learned naturally.',
  },
];

export function renderAbout() {
  return `<a href="#/account" class="back">${icon('back')}You</a>
  <header class="page-head"><h1>About SWFT Studios</h1><p class="lede">Parlons is made by SWFT Studios.</p></header>
  <div class="about">
    ${SECTIONS.map((s) => `<section class="card about-card"><h3>${s.h}</h3><p>${s.p}</p></section>`).join('')}
    <p class="about-sign">See you tomorrow, for a few more minutes.<br><strong>SWFT Studios</strong></p>
  </div>`;
}

// The quiet link at the bottom of You and Settings.
export const aboutLink = () => `<p class="about-foot"><a href="#/about">About SWFT Studios</a></p>`;
