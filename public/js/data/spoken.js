// How French is really spoken: the rules textbooks skip. Once you know them,
// you start hearing them everywhere (and fast speech becomes easier to follow).

export const SPOKEN_RULES = [
  {
    id: 'ne',
    title: 'The "ne" disappears',
    rule: 'In speech, the "ne" of the negative is usually dropped. "Pas" carries the negation.',
    examples: [
      { written: 'Je ne sais pas.', spoken: 'Je sais pas. / Chais pas.', en: "I don't know." },
      { written: "Ce n'est pas grave.", spoken: "C'est pas grave.", en: "It doesn't matter." },
      { written: "Il n'y a plus de pain.", spoken: "Y a plus de pain.", en: "There's no bread left." },
    ],
    tip: 'Keep the "ne" at work and in writing; drop it with friends.',
  },
  {
    id: 'on',
    title: '"On" replaces "nous"',
    rule: '"On" (with a singular verb) is the everyday way to say "we". "Nous" sounds formal in conversation.',
    examples: [
      { written: 'Nous allons au cinéma.', spoken: 'On va au ciné.', en: "We're going to the cinema." },
      { written: 'Nous nous voyons demain ?', spoken: 'On se voit demain ?', en: 'Shall we meet tomorrow?' },
    ],
    tip: 'Adjectives still agree with the real group: "On est fatigués."',
  },
  {
    id: 'tu',
    title: 'Contractions: t\'as, t\'es, j\'suis',
    rule: 'Vowels collapse in fast speech, even where writing keeps them apart.',
    examples: [
      { written: 'Tu as faim ?', spoken: "T'as faim ?", en: 'Are you hungry?' },
      { written: 'Tu es où ?', spoken: "T'es où ?", en: 'Where are you?' },
      { written: 'Je suis crevé.', spoken: "J'suis crevé. / Chuis crevé.", en: "I'm knackered." },
      { written: 'Il y a quelqu\'un ?', spoken: "Y a quelqu'un ?", en: 'Is anyone there?' },
    ],
    tip: "You don't have to speak like this, but you need to recognise it.",
  },
  {
    id: 'questions',
    title: 'Questions by intonation',
    rule: 'Most spoken questions are just a statement with rising intonation. Inversion ("Viens-tu ?") is formal.',
    examples: [
      { written: 'Est-ce que tu viens ? / Viens-tu ?', spoken: 'Tu viens ?', en: 'Are you coming?' },
      { written: 'Où vas-tu ?', spoken: 'Tu vas où ?', en: 'Where are you going?' },
      { written: "Qu'est-ce que c'est ?", spoken: "C'est quoi ?", en: 'What is it?' },
      { written: 'Que fais-tu ce soir ?', spoken: 'Tu fais quoi ce soir ?', en: 'What are you doing tonight?' },
    ],
    tip: 'Question words often move to the end: "Tu pars quand ?", "Il est qui ?"',
  },
  {
    id: 'dislocation',
    title: 'Topic first: "Mon frère, il…"',
    rule: 'Spoken French names the topic first, then repeats it with a pronoun. It adds emphasis and keeps sentences easy to process.',
    examples: [
      { written: 'Mon frère habite à Lyon.', spoken: 'Mon frère, il habite à Lyon.', en: 'My brother lives in Lyon.' },
      { written: "J'adore le fromage.", spoken: "Le fromage, j'adore.", en: 'I love cheese.' },
      { written: 'Je ne comprends pas cela.', spoken: 'Ça, je comprends pas.', en: "That, I don't get." },
    ],
    tip: 'Using this yourself is an instant way to sound less "textbook".',
  },
  {
    id: 'cleft',
    title: '"C\'est… qui / que" and "Ce qui…, c\'est…"',
    rule: 'Cleft sentences put the important part in the spotlight. Very common in discussions.',
    examples: [
      { written: 'Je paie.', spoken: "C'est moi qui paie.", en: "I'm paying. / It's on me." },
      { written: 'Son attitude m\'énerve.', spoken: "Ce qui m'énerve, c'est son attitude.", en: 'What annoys me is his attitude.' },
      { written: 'Je veux du calme.', spoken: "Ce que je veux, c'est du calme.", en: 'What I want is some peace and quiet.' },
    ],
    tip: 'Great for opinions: "Ce qui me gêne, c\'est que…"',
  },
  {
    id: 'ca',
    title: '"Ça" is everywhere',
    rule: '"Ça" replaces "cela", "il" (impersonal) and often "le/la" for things. It\'s the workhorse of spoken French.',
    examples: [
      { written: 'Cela dépend.', spoken: 'Ça dépend.', en: 'It depends.' },
      { written: 'Le travail se passe bien ?', spoken: 'Ça se passe bien, le boulot ?', en: 'Is work going well?' },
      { written: "J'aime beaucoup cela.", spoken: "J'aime bien ça.", en: 'I really like that.' },
    ],
    tip: 'Ça marche, ça roule, ça me va, ça me dit: whole conversations run on "ça".',
  },
  {
    id: 'faut',
    title: '"Il" disappears: "Faut que…"',
    rule: 'The impersonal "il" is often dropped in casual speech.',
    examples: [
      { written: 'Il faut que je parte.', spoken: 'Faut que j\'y aille.', en: "I've got to go." },
      { written: 'Il y a un problème.', spoken: 'Y a un problème.', en: "There's a problem." },
      { written: "Il n'y a pas de quoi.", spoken: 'Y a pas de quoi.', en: "You're welcome." },
    ],
    tip: 'When you hear a sentence start with a verb, try adding "il".',
  },
  {
    id: 'tags',
    title: 'Tags: non ?, hein ?, quoi',
    rule: 'Little words at the end of a sentence invite agreement or wrap up a thought.',
    examples: [
      { written: "C'est sympa, n'est-ce pas ?", spoken: "C'est sympa, non ?", en: "It's nice, isn't it?" },
      { written: "Tu viens, d'accord ?", spoken: 'Tu viens, hein ?', en: "You're coming, right?" },
      { written: "C'était vraiment nul.", spoken: "C'était nul, quoi.", en: 'It was rubbish, you know.' },
    ],
    tip: '"N\'est-ce pas" is rare in speech: "non ?" is the natural tag.',
  },
  {
    id: 'verlan',
    title: 'Verlan: words said backwards',
    rule: 'Verlan swaps the syllables of a word ("l\'envers" → "verlan"). A handful of verlan words are mainstream.',
    examples: [
      { written: 'fou', spoken: 'ouf', en: 'crazy' },
      { written: 'louche', spoken: 'chelou', en: 'weird, dodgy' },
      { written: 'lourd', spoken: 'relou', en: 'annoying' },
      { written: 'bizarre', spoken: 'zarbi', en: 'weird' },
    ],
    tip: 'Recognise them; use them only with friends.',
  },
];
