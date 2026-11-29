// Annotated conversations. Phrases that do a conversational job are marked
// [fn:text], where fn is a conversation-move id (see functions.js) or "spoken".
// In the app you can read them with the moves highlighted, or hide the highlights
// and hunt for the moves yourself.

export const DIALOGUES = [
  {
    id: 'nouvelles',
    title: 'Des nouvelles',
    en: 'Catching up',
    level: 'B1',
    reg: 'fam',
    setting: 'Léa bumps into her friend Karim at a café in Paris.',
    speakers: { A: 'Léa', B: 'Karim' },
    lines: [
      ['A', 'Salut Karim ! [filler:Alors], quoi de neuf ?', 'Hi Karim! So, what\'s new?'],
      ['B', "[filler:Bah], pas grand-chose… Ah si, [story:figure-toi que] j'ai changé de boulot.", 'Well, not much… Oh actually, guess what, I changed jobs.'],
      ['A', "[react:Sans blague !] [spoken:T'as quitté] ta boîte ?", 'No way! You left your company?'],
      ['B', "Ouais. [story:Le truc, c'est que] [spoken:j'en pouvais plus]. Mon chef me mettait la pression tout le temps.", "Yeah. The thing is, I couldn't take it any more. My boss was always putting pressure on me."],
      ['A', "[react:J'imagine.] Et [story:du coup], tu fais quoi maintenant ?", 'I can imagine. So what are you doing now?'],
      ['B', "Je bosse dans une petite start-up. [hedge:C'est un peu] le chaos, mais l'ambiance est top.", "I'm working at a small start-up. It's a bit chaotic, but the atmosphere is great."],
      ['A', "[react:Trop bien !] [emphasis:Franchement], [opinion:je trouve que] ça te va bien, le changement.", "Awesome! Honestly, I think the change suits you."],
      ['B', "Merci ! Et toi, [topic:sinon] ? Toujours dans ton appart à Belleville ?", 'Thanks! And what about you? Still in your flat in Belleville?'],
      ['A', "[filler:Bah] oui… [connect:sauf que] le proprio veut vendre. [feel:Ça me saoule], [concede:quand même].", "Well yes… except the landlord wants to sell. It really gets on my nerves."],
      ['B', "[react:Quelle galère !] Et [spoken:t'as] trouvé autre chose ?", 'What a pain! And have you found anything else?'],
      ['A', "Pas encore. [topic:Rien à voir, mais]… tu viens à l'anniversaire de Sofia samedi ?", "Not yet. Totally unrelated, but… are you coming to Sofia's birthday on Saturday?"],
      ['B', "[agree:Carrément !] On y va ensemble ?", 'Absolutely! Shall we go together?'],
      ['A', "[suggest:Ça marche !] Je passe te prendre vers huit heures.", "Deal! I'll come and pick you up around eight."],
      ['B', "Parfait. [topic:Bon, je vais te laisser], j'ai une réunion. [topic:On se tient au courant] !", "Perfect. Right, I'll let you go, I've got a meeting. Let's keep each other posted!"],
    ],
  },
  {
    id: 'weekend',
    title: 'Ce week-end',
    en: 'Making weekend plans',
    level: 'B1',
    reg: 'fam',
    setting: 'Inès and Thomas, a couple, are planning a weekend away.',
    speakers: { A: 'Inès', B: 'Thomas' },
    lines: [
      ['A', "[suggest:Ça te dirait de] partir à la mer ce week-end ?", 'Would you fancy going to the seaside this weekend?'],
      ['B', "[filler:Euh]… [hedge:a priori] oui, mais il va faire moche, non ?", "Um… in principle yes, but the weather's going to be awful, isn't it?"],
      ['A', "[disagree:Pas forcément.] La météo annonce du soleil samedi.", 'Not necessarily. The forecast says sun on Saturday.'],
      ['B', "[disagree:Tu crois ?] Hier, ils disaient qu'il allait pleuvoir.", 'You think so? Yesterday they were saying it would rain.'],
      ['A', "[concede:Je te l'accorde], ça change tout le temps. [suggest:Et si on] partait vendredi soir ?", 'I\'ll grant you that, it changes all the time. How about we leave on Friday evening?'],
      ['B', "Vendredi soir… [filler:attends], j'ai un dîner avec mes collègues.", "Friday evening… hang on, I've got a dinner with my colleagues."],
      ['A', "[react:Ah bon ?] [spoken:Tu m'en avais pas parlé] !", "Really? You hadn't told me!"],
      ['B', "Si, je t'en ai parlé lundi ! [concede:Mais bon], je peux annuler.", "Yes I did, I told you on Monday! But oh well, I can cancel."],
      ['A', "[emphasis:Surtout pas !] [hypo:Tu ferais mieux d'y aller]. On part samedi matin, [concede:au moins] on évitera les bouchons.", "Whatever you do, don't! You'd better go. We'll leave Saturday morning; at least we'll avoid the traffic."],
      ['B', "[suggest:Ça me va.] Et on dort où ?", 'Works for me. And where do we sleep?'],
      ['A', "Ma tante a une maison à Saint-Malo. Je peux lui demander.", 'My aunt has a house in Saint-Malo. I can ask her.'],
      ['B', "[react:Trop bien !] [feel:J'ai hâte] !", "Awesome! I can't wait!"],
    ],
  },
  {
    id: 'teletravail',
    title: 'Le télétravail',
    en: 'A dinner-table debate',
    level: 'B2',
    reg: 'cour',
    setting: 'Claire and Marc disagree about working from home.',
    speakers: { A: 'Claire', B: 'Marc' },
    lines: [
      ['A', "[opinion:Si tu veux mon avis], le télétravail, c'est la meilleure chose qui soit arrivée aux salariés.", 'If you want my opinion, working from home is the best thing that\'s ever happened to employees.'],
      ['B', "[hedge:Je dirais que] ça dépend des métiers. [connect:Quant à] moi, je deviens fou tout seul chez moi.", 'I\'d say it depends on the job. As for me, I go crazy on my own at home.'],
      ['A', "[concede:C'est vrai que] ça peut isoler. [connect:Cela dit], on gagne deux heures de transport par jour !", "It's true it can be isolating. That said, you save two hours of commuting a day!"],
      ['B', "[concede:Certes], mais on perd le contact avec les collègues. [connect:D'ailleurs], [opinion:j'ai l'impression que] les jeunes en souffrent le plus.", "Admittedly, but you lose contact with your colleagues. In fact, I get the feeling young people suffer most."],
      ['A', "[clarify:Comment ça ?]", 'What do you mean?'],
      ['B', "[clarify:Ce que je veux dire, c'est que] quand on débute, on apprend en observant les autres. [connect:Or], sur Zoom, on n'observe rien du tout.", "What I mean is, when you're starting out, you learn by watching others. Yet on Zoom, you don't see anything at all."],
      ['A', "[concede:Tu n'as pas tort.] [concede:Il n'empêche que] la plupart des gens sont plus efficaces chez eux.", "You have a point. Even so, most people are more efficient at home."],
      ['B', "[disagree:Ça m'étonnerait.] [opinion:Il me semble que] les études disent un peu tout et son contraire.", 'I doubt it. It seems to me the studies say everything and its opposite.'],
      ['A', "[agree:Pas faux.] [hedge:Disons que] l'idéal, c'est un mélange : deux jours au bureau, trois à la maison.", "Fair point. Let's say the ideal is a mix: two days in the office, three at home."],
      ['B', "Là, [agree:je suis entièrement d'accord].", 'Now there, I completely agree.'],
      ['A', 'Ah, enfin un point commun !', 'Ah, finally something we agree on!'],
    ],
  },
  {
    id: 'galere',
    title: 'Une matinée de galère',
    en: 'Telling a story',
    level: 'B1',
    reg: 'fam',
    setting: 'Nadia tells her colleague Paul about her chaotic commute.',
    speakers: { A: 'Nadia', B: 'Paul' },
    lines: [
      ['A', "[story:Tu sais pas ce qui m'est arrivé] ce matin ?", "You won't believe what happened to me this morning."],
      ['B', 'Non, [react:raconte !]', 'No, tell me!'],
      ['A', "[story:Alors voilà], j'attendais le RER, comme d'hab. [story:Et là], annonce : « trafic interrompu ».", 'So here\'s the thing: I was waiting for the train as usual. And then, an announcement: "service suspended".'],
      ['B', 'Oh non…', 'Oh no…'],
      ['A', "[story:Du coup], je me suis dit : bon, je prends un taxi. [story:Le pire, c'est qu']il n'y en avait aucun !", "So I thought, OK, I'll get a taxi. The worst part is, there weren't any!"],
      ['B', "[react:Tu m'étonnes], avec la grève…", 'No wonder, with the strike…'],
      ['A', "[story:Ni une ni deux], j'ai loué un vélo. [connect:Sauf que] j'avais une jupe et des talons.", 'Without a second thought, I hired a bike. Except I was wearing a skirt and heels.'],
      ['B', "[react:C'est pas vrai !]", "You're kidding!"],
      ['A', "Si ! [story:Au final], je suis arrivée avec une heure de retard… et la réunion avait été annulée.", 'I\'m not! In the end, I arrived an hour late… and the meeting had been cancelled.'],
      ['B', "[react:C'est dingue !] [emphasis:Moi], [feel:j'aurais pété un câble].", "That's crazy! Me, I'd have lost it."],
      ['A', "[filler:Bah], [concede:au moins], j'ai fait du sport ! [story:Bref], et toi, ta matinée ?", 'Well, at least I got some exercise! Anyway, how was your morning?'],
    ],
  },
  {
    id: 'reunion',
    title: "Réunion d'équipe",
    en: 'A team meeting',
    level: 'B2',
    reg: 'sout',
    setting: 'Ms Durand, a manager, runs a meeting with Julien, a project lead. They use vous.',
    speakers: { A: 'Mme Durand', B: 'Julien' },
    lines: [
      ['A', "Bonjour à tous. [story:Pour commencer], j'aimerais faire le point sur le lancement du produit.", "Hello everyone. To start with, I'd like to take stock of the product launch."],
      ['B', "[hedge:Si je ne me trompe pas], la date est toujours fixée au 15 mars ?", 'If I\'m not mistaken, the date is still set for 15 March?'],
      ['A', "[hedge:En principe], oui. [connect:En revanche], le budget marketing a été réduit.", 'In principle, yes. On the other hand, the marketing budget has been cut.'],
      ['B', "[clarify:C'est-à-dire ?] De combien ?", 'Meaning? By how much?'],
      ['A', "D'environ vingt pour cent. [connect:Dans la mesure où] les ventes du trimestre ont baissé, la direction préfère rester prudente.", 'By about twenty per cent. Since sales are down this quarter, management prefers to be cautious.'],
      ['B', "[clarify:Si je comprends bien], on doit faire autant avec moins.", 'If I understand correctly, we have to do as much with less.'],
      ['A', "[hedge:En quelque sorte], oui. [suggest:Je vous propose de] revoir les priorités ensemble.", 'In a way, yes. I suggest we review the priorities together.'],
      ['B', "[suggest:Pourquoi ne pas] miser davantage sur les réseaux sociaux ? C'est moins coûteux.", "Why not focus more on social media? It's less costly."],
      ['A', "C'est une piste intéressante. [suggest:Pourriez-vous] préparer une proposition d'ici vendredi ?", "That's an interesting idea. Could you prepare a proposal by Friday?"],
      ['B', "Volontiers. [connect:Par ailleurs], [opinion:je suis convaincu que] nous devrions tester le produit auprès de quelques clients avant le lancement.", "Gladly. Furthermore, I'm convinced we should test the product with a few customers before the launch."],
      ['A', "[concede:Il faut reconnaître que] ce serait judicieux. On en reparle vendredi, alors. Merci à tous.", "You have to admit that would be wise. We'll talk about it again on Friday, then. Thank you, everyone."],
    ],
  },
  {
    id: 'diner',
    title: 'Un dîner chez Sophie',
    en: 'Dinner at a friend\'s',
    level: 'B1',
    reg: 'cour',
    setting: 'Amina arrives for dinner at her friend Sophie\'s place.',
    speakers: { A: 'Sophie', B: 'Amina' },
    lines: [
      ['A', "Entre, je t'en prie ! [filler:Alors], tu as trouvé facilement ?", 'Come in, please! So, did you find it easily?'],
      ['B', "Oui oui, pas de souci. Tiens, j'ai apporté une petite bouteille.", 'Yes, no problem. Here, I brought a little bottle.'],
      ['A', "Oh, [react:il ne fallait pas] !", "Oh, you shouldn't have!"],
      ['B', "Ça sent [emphasis:drôlement] bon ! Qu'est-ce que tu nous as préparé ?", 'It smells really good! What have you made for us?'],
      ['A', "Un bœuf bourguignon. C'est la première fois que j'en fais, [hedge:disons que] c'est un essai.", "A beef bourguignon. It's the first time I've made it, so let's say it's an experiment."],
      ['B', "Mmm… [emphasis:Franchement], c'est délicieux. Tu me donneras la recette ?", 'Mmm… Honestly, it\'s delicious. Will you give me the recipe?'],
      ['A', "[feel:Ça me fait plaisir] ! [topic:Au fait], tu as des nouvelles de Julien ?", "I'm so glad! By the way, have you heard from Julien?"],
      ['B', "[topic:À propos de] Julien, [story:figure-toi qu']il part vivre au Québec.", "Speaking of Julien, guess what, he's moving to Quebec."],
      ['A', "[react:Ça alors !] [clarify:Pour de bon ?]", 'Well I never! For good?'],
      ['B', "[hedge:A priori], oui. Il a trouvé un poste à Montréal.", 'As far as I know, yes. He found a job in Montreal.'],
      ['A', "[hypo:À sa place], j'hésiterais. Les hivers là-bas…", "In his shoes, I'd hesitate. The winters there…"],
      ['B', "[concede:Admettons], mais il adore le ski !", 'Fair enough, but he loves skiing!'],
      ['B', "[filler:Bon], [topic:il faut que j'y aille], je travaille tôt demain. [topic:Ça m'a fait plaisir de te voir] !", "Right, I've got to go, I'm working early tomorrow. It was great to see you!"],
      ['A', "Moi aussi ! [topic:On remet ça quand tu veux] !", "You too! Let's do it again any time!"],
    ],
  },
  {
    id: 'proprio',
    title: 'Le chauffe-eau',
    en: 'A polite complaint',
    level: 'B2',
    reg: 'sout',
    setting: 'Hugo calls his landlord, Mr Leroy, about the broken water heater. They use vous.',
    speakers: { A: 'Hugo', B: 'M. Leroy' },
    lines: [
      ['A', "Allô, monsieur Leroy ? C'est Hugo Martin, le locataire du troisième.", "Hello, Mr Leroy? It's Hugo Martin, the tenant on the third floor."],
      ['B', 'Ah, bonjour. Que puis-je pour vous ?', 'Ah, hello. What can I do for you?'],
      ['A', "Je suis désolé de vous déranger, mais le chauffe-eau est [emphasis:encore] en panne.", "I'm sorry to bother you, but the water heater has broken down again."],
      ['B', "[react:Ah bon ?] Le technicien est passé il y a deux semaines.", 'Really? The technician came two weeks ago.'],
      ['A', "[emphasis:Je vous assure.] Ça fait trois jours que je n'ai pas d'eau chaude.", "I promise you. I haven't had hot water for three days."],
      ['B', "[hedge:Il se peut que] ce soit un simple problème de réglage…", 'It may just be a settings problem…'],
      ['A', "C'est possible, [connect:sauf que] j'ai déjà tout vérifié avec la notice.", "That's possible, except I've already checked everything against the manual."],
      ['B', "[clarify:Si je comprends bien], vous voulez que je renvoie quelqu'un ?", 'If I understand correctly, you want me to send someone again?'],
      ['A', "Oui. [emphasis:Il faudrait absolument que] quelqu'un passe cette semaine. [suggest:Ça vous dérangerait d']appeler le technicien aujourd'hui ?", "Yes. Someone really needs to come this week. Would you mind calling the technician today?"],
      ['B', "[concede:Bon, d'accord.] Je l'appelle dans la matinée.", "OK, fine. I'll call him this morning."],
      ['A', "Merci beaucoup, [feel:je suis soulagé]. Vous me tenez au courant ?", "Thank you very much, I'm relieved. Will you keep me posted?"],
      ['B', 'Bien sûr. Bonne journée.', 'Of course. Have a good day.'],
    ],
  },
  {
    id: 'conseil',
    title: 'Un conseil',
    en: 'Asking for advice',
    level: 'B2',
    reg: 'fam',
    setting: 'Yanis asks his friend Chloé for advice about a job offer abroad.',
    speakers: { A: 'Yanis', B: 'Chloé' },
    lines: [
      ['A', "[topic:Dis], je peux te demander un conseil ?", 'Hey, can I ask you for some advice?'],
      ['B', 'Bien sûr, vas-y.', 'Of course, go ahead.'],
      ['A', "On m'a proposé un poste à Bruxelles. [feel:Ça me tente], mais [feel:ça m'angoisse un peu].", "I've been offered a job in Brussels. I'm tempted, but it makes me a bit anxious."],
      ['B', "Qu'est-ce qui t'angoisse, exactement ?", 'What makes you anxious, exactly?'],
      ['A', "[filler:Bah]… quitter mes potes, recommencer à zéro… [filler:tu vois].", 'Well… leaving my friends, starting from scratch… you know.'],
      ['B', "Je comprends. [hypo:Si j'étais toi], je me poserais une question : est-ce que tu regretterais de ne pas y aller ?", "I understand. If I were you, I'd ask myself one question: would you regret not going?"],
      ['A', "[hedge:Probablement], oui.", 'Probably, yes.'],
      ['B', "Bah alors ! [hypo:Ça vaut le coup d'essayer]. [hypo:Au pire], tu reviens.", "Well then! It's worth a try. Worst case, you come back."],
      ['A', "[concede:Tu n'as pas tort.] Et puis Bruxelles, ce n'est pas le bout du monde.", "You have a point. And Brussels isn't the end of the world."],
      ['B', "[agree:Exactement !] Et on viendra te voir, [emphasis:je te le promets].", "Exactly! And we'll come and see you, I promise."],
      ['A', "[feel:Ça me fait chaud au cœur]. Merci, Chloé.", 'That warms my heart. Thanks, Chloé.'],
    ],
  },
  {
    "id": "appel-manque",
    "title": "Je voulais t'appeler",
    "en": "A missed call and a change of plans",
    "level": "B2",
    "reg": "cour",
    "setting": "Camille and Alex catch up after a missed weekend plan.",
    "speakers": {
      "A": "Camille",
      "B": "Alex"
    },
    "lines": [
      [
        "A",
        "[topic:Au fait], tu devais m'appeler hier, non ?",
        "By the way, you were supposed to call me yesterday, right?"
      ],
      [
        "B",
        "[filler:En fait], [intent:je voulais t'appeler], mais j'ai oublié.",
        "Actually, I meant to call you, but I forgot."
      ],
      [
        "A",
        "[react:Ah bon ?] Tu comptais venir aussi ?",
        "Really? Were you planning to come too?"
      ],
      [
        "B",
        "Oui, [intent:j'avais prévu de] passer après le boulot, mais [intent:j'ai dû] rester plus tard.",
        "Yes, I'd planned to stop by after work, but I had to stay later."
      ],
      [
        "A",
        "[react:Quelle galère !]",
        "What a pain!"
      ],
      [
        "B",
        "[intent:J'allais] t'envoyer un message quand mon téléphone s'est éteint.",
        "I was about to text you when my phone died."
      ],
      [
        "A",
        "[suggest:Ça marche.] On se voit demain alors ?",
        "Okay. Shall we see each other tomorrow then?"
      ],
      [
        "B",
        "[agree:Carrément !] [intent:J'aurais dû] te prévenir plus tôt.",
        "Absolutely! I should have let you know sooner."
      ],
      [
        "A",
        "Pas de souci. [suggest:Ça te dirait de] prendre un café ?",
        "No worries. Feel like getting coffee?"
      ],
      [
        "B",
        "Oui, [topic:on se tient au courant] !",
        "Yes, let's keep each other posted!"
      ]
    ]
  },
];

// Splits "[fn:text]" markup into segments: { text, fn? }.
export function parseLine(text) {
  const segs = [];
  const re = /\[([a-z]+):([^\]]+)\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) segs.push({ text: text.slice(last, m.index) });
    segs.push({ text: m[2], fn: m[1] });
    last = re.lastIndex;
  }
  if (last < text.length) segs.push({ text: text.slice(last) });
  return segs;
}

export const plainText = (text) => text.replace(/\[([a-z]+):([^\]]+)\]/g, '$2');

export const DIALOGUE_BY_ID = new Map(DIALOGUES.map((d) => [d.id, d]));

// Every marked span in a dialogue, in order.
export function dialogueSpans(d) {
  return d.lines.flatMap(([, fr], line) =>
    parseLine(fr)
      .filter((s) => s.fn)
      .map((s) => ({ ...s, line })),
  );
}
