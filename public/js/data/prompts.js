// Speaking prompts: talk for 1–2 minutes, out loud, using the target moves.
// Self-talk is the cheapest conversation practice there is.

export const SPEAKING_PROMPTS = [
  { id: 'sp.1', fr: "Raconte ta journée d'hier, du réveil au coucher.", en: 'Tell the story of your day yesterday, from waking up to going to bed.', use: ['Alors voilà', 'Du coup', 'Et là', 'Au final', 'Bref'], fns: ['story'] },
  { id: 'sp.2', fr: 'Le télétravail : pour ou contre ?', en: 'Working from home: for or against?', use: ['À mon avis', 'Cela dit', 'Je te l\'accorde', "Il n'empêche que"], fns: ['opinion', 'concede', 'connect'] },
  { id: 'sp.3', fr: "Décris la dernière fois que quelque chose s'est mal passé.", en: 'Describe the last time something went wrong.', use: ["Tu sais pas ce qui m'est arrivé", "Le pire, c'est que", 'Ni une ni deux', 'Au final'], fns: ['story', 'feel'] },
  { id: 'sp.4', fr: 'Un ami hésite à changer de travail. Conseille-le.', en: 'A friend is unsure about changing jobs. Advise them.', use: ["Si j'étais toi", 'Tu devrais', 'Au pire', 'Ça vaut le coup'], fns: ['hypo'] },
  { id: 'sp.5', fr: 'Propose un plan pour samedi à un ami, puis réagis à son refus.', en: 'Suggest a plan for Saturday to a friend, then react to them saying no.', use: ['Ça te dirait de', 'Et si on', 'Pas forcément', 'Ça marche'], fns: ['suggest', 'disagree'] },
  { id: 'sp.6', fr: "Qu'est-ce qui t'énerve le plus dans la vie quotidienne ?", en: 'What annoys you most in everyday life?', use: ["Ce qui m'énerve, c'est", 'Ça me saoule', "J'en ai marre de", 'quand même'], fns: ['feel', 'emphasis'] },
  { id: 'sp.7', fr: 'Les réseaux sociaux rendent-ils les gens plus heureux ?', en: 'Do social networks make people happier?', use: ["J'ai l'impression que", 'Je dirais que', "D'ailleurs", 'En revanche'], fns: ['opinion', 'hedge', 'connect'] },
  { id: 'sp.8', fr: 'Décris ta ville à quelqu\'un qui ne la connaît pas.', en: "Describe your city to someone who doesn't know it.", use: ["Ce qui me plaît, c'est", 'Par contre', 'plutôt', 'drôlement'], fns: ['emphasis', 'connect', 'hedge'] },
  { id: 'sp.9', fr: 'Imagine : tu gagnes un million. Que fais-tu ?', en: 'Imagine you win a million. What do you do?', use: ['Imagine que', "Si ça ne tenait qu'à moi", 'Au cas où', 'Moi, je'], fns: ['hypo', 'emphasis'] },
  { id: 'sp.10', fr: 'Explique une idée compliquée de ton travail ou de tes études.', en: 'Explain a complicated idea from your work or studies.', use: ['Autrement dit', "Ce que je veux dire, c'est que", 'Or', 'Si bien que'], fns: ['clarify', 'connect'] },
  { id: 'sp.11', fr: 'Raconte le meilleur voyage de ta vie.', en: 'Tell the story of the best trip of your life.', use: ['Figure-toi que', "Je n'en reviens toujours pas", 'Je suis aux anges', 'Bref'], fns: ['story', 'feel'] },
  { id: 'sp.12', fr: 'Tu appelles un service client pour te plaindre poliment.', en: 'You call customer service to complain politely.', use: ['Je suis désolé de vous déranger', 'Je vous assure', 'Ça vous dérangerait de', 'Si je comprends bien'], fns: ['clarify', 'emphasis', 'suggest'] },
  { id: 'sp.13', fr: "Faut-il interdire les voitures en centre-ville ?", en: 'Should cars be banned from city centres?', use: ['Certes… mais', 'Pas forcément', 'Dans la mesure où', 'Il me semble que'], fns: ['concede', 'disagree', 'connect', 'opinion'] },
  { id: 'sp.14', fr: 'Parle d\'une personne qui compte beaucoup pour toi.', en: 'Talk about someone who means a lot to you.', use: ['Ça me tient à cœur', 'Franchement', 'Ce qui me plaît, c\'est', 'Ça me fait chaud au cœur'], fns: ['feel', 'emphasis'] },
  { id: 'sp.15', fr: 'Tu retrouves un vieil ami. Prends des nouvelles et change de sujet deux fois.', en: 'You run into an old friend. Catch up and change the subject twice.', use: ['Quoi de neuf', 'Sinon', 'Au fait', 'Bon, je vais te laisser'], fns: ['topic', 'react'] },
  { id: 'sp.16', fr: "Quelle est la meilleure façon d'apprendre une langue ?", en: "What's the best way to learn a language?", use: ['Personnellement', 'Je ne suis pas sûr que', 'Non seulement… mais en plus', 'De toute façon'], fns: ['opinion', 'disagree', 'connect'] },
];
