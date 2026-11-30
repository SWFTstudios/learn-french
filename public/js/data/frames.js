// Sentence frames: the fixed part you reuse word for word, plus a slot you fill
// with your own words. Learning a frame once gives you hundreds of sentences.
// The annotator highlights these frames (and every multi-word move in the
// library) wherever French appears in the app.
// Never change an existing frame `id`: drill progress is keyed by it.

export const SLOTS = {
  inf: { label: '+ infinitive', hint: 'A verb in its base form, then whatever follows it: aller au ciné, prendre un verre, te prévenir.' },
  imp: { label: '+ imparfait', hint: 'A verb in the imparfait (-ait): on allait, on partait, on regardait.' },
  clause: { label: '+ clause', hint: 'A full statement in the normal (indicative) form: il pleut, tu es fatigué.' },
  subj: { label: '+ subjunctive clause', hint: 'A statement in the subjunctive: ce soit, il vienne, tu partes, on puisse.' },
  cond: { label: '+ conditional', hint: 'What you would do, in the conditional (-rais / -rait): je l\'appellerais, j\'accepterais.' },
  noun: { label: '+ noun or de + infinitive', hint: 'A thing (l\'ambiance) or an activity (de voyager).' },
};

// frame: the fixed words, with [] where the slot goes.
const F = (id, frame, slot, en, note, swaps) => ({ id, frame, slot, en, note, swaps: swaps.map(([en, fill]) => ({ en, fill })) });

export const FRAMES = [
  F('ca-te-dit', 'Ça te dit de [] ?', 'inf', 'Feel like …?', 'The everyday casual invitation. Easy to say no to.', [
    ['Feel like going to the cinema tonight?', 'aller au ciné ce soir'],
    ['Feel like coming over?', 'passer à la maison'],
    ['Feel like going for a hike on Sunday?', 'faire une rando dimanche'],
  ]),
  F('et-si-on', 'Et si on [] ?', 'imp', 'What if we …? / How about we …?', 'A suggestion. The verb goes in the imparfait even though it\'s about the future.', [
    ['How about we go to the restaurant?', 'allait au resto'],
    ['What if we left earlier?', 'partait plus tôt'],
    ['How about we watch a film?', 'regardait un film'],
  ]),
  F('je-voulais', 'Je voulais []', 'inf', 'I meant to … / I wanted to …', 'Imparfait = a background intention, or a softened request right now ("je voulais te demander…").', [
    ['I wanted to ask you something.', 'te demander un truc'],
    ['I meant to call you yesterday.', "t'appeler hier"],
    ['I wanted to stop by and see you.', 'passer te voir'],
  ]),
  F('je-comptais', 'Je comptais []', 'inf', 'I was planning to …', 'Compter + infinitive = an intention, not counting.', [
    ['I was planning to leave this weekend.', 'partir ce week-end'],
    ['I was planning to text you.', "t'envoyer un message"],
    ['I was planning to come.', 'venir'],
  ]),
  F('j-ai-failli', "J'ai failli []", 'inf', 'I almost …', 'It nearly happened, but it didn\'t.', [
    ['I almost missed my train.', 'rater mon train'],
    ['I almost forgot.', 'oublier'],
    ['I almost fell.', 'tomber'],
  ]),
  F('j-aurais-du', "J'aurais dû []", 'inf', 'I should have …', 'Regret, looking back. Not "j\'ai dû" (= I had to).', [
    ['I should have warned you.', 'te prévenir'],
    ['I should have left earlier.', 'partir plus tôt'],
    ['I should have listened to you.', "t'écouter"],
  ]),
  F('je-viens-de', 'Je viens de []', 'inf', 'I have just …', 'Venir de + infinitive = something that just happened.', [
    ["I've just finished.", 'finir'],
    ["I've just got home.", 'rentrer'],
    ["I've just eaten.", 'manger'],
  ]),
  F('je-vais', 'Je vais []', 'inf', "I'm going to …", 'The everyday future: aller + infinitive.', [
    ["I'm going to go home.", 'rentrer'],
    ["I'm going to call him tomorrow.", "l'appeler demain"],
    ["I'm going to think about it.", 'y réfléchir'],
  ]),
  F('tu-devrais', 'Tu devrais []', 'inf', 'You should …', 'Advice in the conditional: softer than "tu dois".', [
    ['You should talk to your boss about it.', 'en parler à ton chef'],
    ['You should get some rest.', 'te reposer'],
    ['You should try it.', 'essayer'],
  ]),
  F('tu-pourrais', 'Tu pourrais [] ?', 'inf', 'Could you …?', 'A friendly request.', [
    ['Could you help me?', "m'aider"],
    ['Could you close the door?', 'fermer la porte'],
    ['Could you call me back?', 'me rappeler'],
  ]),
  F('ca-te-derangerait', 'Ça te dérangerait de [] ?', 'inf', 'Would you mind …?', 'The most polite request, easy to refuse.', [
    ['Would you mind turning the music down?', 'baisser la musique'],
    ['Would you mind waiting for me?', "m'attendre"],
    ['Would you mind lending me your charger?', 'me prêter ton chargeur'],
  ]),
  F('j-ai-du-mal-a', "J'ai du mal à []", 'inf', 'I have trouble …ing', 'Avoir du mal à. Without "du" it means it hurts!', [
    ['I struggle to find my words.', 'trouver mes mots'],
    ['I have trouble getting up in the morning.', 'me lever le matin'],
    ['I struggle to understand the accent.', "comprendre l'accent"],
  ]),
  F('ca-vaut-le-coup', 'Ça vaut le coup de []', 'inf', "It's worth …ing", 'Casual and very common.', [
    ["It's worth trying.", 'essayer'],
    ["It's worth visiting Lyon.", 'visiter Lyon'],
    ["It's worth waiting.", 'attendre'],
  ]),
  F('si-j-etais-toi', "Si j'étais toi, []", 'cond', 'If I were you, …', 'Si + imparfait, then the conditional.', [
    ["If I were you, I'd call him.", "je l'appellerais"],
    ["If I were you, I'd accept.", "j'accepterais"],
    ["If I were you, I'd say yes.", 'je dirais oui'],
  ]),
  F('j-ai-l-impression', "J'ai l'impression que []", 'clause', 'I get the feeling that …', 'Normal (indicative) verb after it.', [
    ['I get the feeling everyone is tired.', 'tout le monde est fatigué'],
    ["I get the feeling it's going to rain.", 'il va pleuvoir'],
    ["I get the feeling you're right.", 'tu as raison'],
  ]),
  F('le-truc-c-est-que', "Le truc, c'est que []", 'clause', 'The thing is, …', 'Sets up the problem in a story.', [
    ["The thing is, I didn't have my keys.", "j'avais pas mes clés"],
    ["The thing is, I'm working tomorrow.", 'je bosse demain'],
    ["The thing is, it's too expensive.", "c'est trop cher"],
  ]),
  F('ce-qui-me-plait', "Ce qui me plaît, c'est []", 'noun', 'What I like is …', 'A cleft sentence: puts your point in the spotlight.', [
    ['What I like is the atmosphere.', "l'ambiance"],
    ['What I like is travelling alone.', 'de voyager seul'],
    ['What I like is the music.', 'la musique'],
  ]),
  F('il-faut-que', 'Il faut que []', 'subj', 'I/you/we have to …', 'Always followed by the subjunctive.', [
    ['I have to go.', "j'y aille"],
    ['You have to come.', 'tu viennes'],
    ['We have to talk about it.', 'on en parle'],
  ]),
  F('je-ne-suis-pas-sur', 'Je ne suis pas sûr que []', 'subj', "I'm not sure that …", 'Doubt triggers the subjunctive.', [
    ["I'm not sure it's a good idea.", 'ce soit une bonne idée'],
    ["I'm not sure he's coming.", 'il vienne'],
    ["I'm not sure it'll work.", 'ça marche'],
  ]),
  F('pour-que', 'pour que []', 'subj', 'so that …', 'Purpose: subjunctive after it.', [
    ['so that you understand', 'tu comprennes'],
    ["so that it's clear", 'ce soit clair'],
    ['so that we can leave', 'on puisse partir'],
  ]),
];

export const FRAME_BY_ID = new Map(FRAMES.map((f) => [f.id, f]));

// The fixed words before the slot, e.g. "Ça te dit de".
export const frameLead = (f) => f.frame.split('[]')[0].trim().replace(/[,\s]+$/, '');
// The full sentence for a swap.
export const frameSentence = (f, fill) => {
  const [a, b] = f.frame.split('[]');
  return (a + fill + b).replace(/ de ([aeiouhéèêà])/i, " d'$1").replace(/ que ([aeiouhéèêà])/i, " qu'$1").replace(/\s+([,?!])/g, ' $1');
};
