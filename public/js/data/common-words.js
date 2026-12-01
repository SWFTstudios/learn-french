// The most common French words, in rough frequency bands. After a placement conversation,
// the bands below the learner's level are marked as known and their own band as "getting
// there", so the word library starts from a sensible picture instead of from zero.
// Words are lower case and written the way vocab.js tokenizes them (no elided l'/j'/d').

const band = (s) => s.trim().split(/\s+/);

export const COMMON_WORDS = {
  // Everyday core: articles, pronouns, the commonest verbs and their present forms, basic nouns.
  A1: band(`
    le la les un une des du de au aux et ou mais donc car avec sans pour par dans sur sous chez en à
    je tu il elle on nous vous ils elles me te se moi toi lui leur eux ce cet cette ces mon ma mes ton ta tes son sa ses notre nos votre vos
    qui que quoi où quand comment pourquoi combien quel quelle quels quelles
    oui non pas ne plus très bien mal aussi encore déjà toujours jamais souvent maintenant aujourd'hui demain hier ici là beaucoup peu trop
    être suis es est sommes êtes sont avoir ai as avons avez ont aller vais vas va allons allez vont faire fais fait faisons faites font
    vouloir veux veut voulons voulez veulent pouvoir peux peut pouvons pouvez peuvent aimer aime aimes aimons aimez aiment
    parler parle habiter habite manger mange boire bois boit prendre prends prend venir viens vient voir vois voit savoir sais sait
    bonjour bonsoir salut merci pardon excusez s'il plaît au revoir bienvenue d'accord
    homme femme enfant ami amie famille père mère frère sœur fils fille mari maison appartement ville rue pays école travail
    jour nuit matin soir semaine mois an année heure minute temps
    eau pain café thé vin lait fromage viande poisson fruit pomme restaurant table
    grand grande petit petite bon bonne beau belle nouveau nouvelle vieux vieille jeune chaud froid content contente
    un deux trois quatre cinq six sept huit neuf dix vingt cent mille premier dernier
    lundi mardi mercredi jeudi vendredi samedi dimanche
  `),
  // Getting around: past and future, plans, feelings, more everyday nouns and connectors.
  A2: band(`
    été eu allé fait pris vu dit venu mis voulu pu su
    étais était avais avait allais allait faisais faisait
    vais aller irai sera serai aurai ferai pourrai
    dire dis dit mettre mets met partir pars part sortir sors sort dormir dors dort lire lis lit écrire écris écrit
    acheter achète payer paie chercher cherche trouver trouve penser pense croire crois croit attendre attends entendre entends
    comprendre comprends comprend apprendre apprends connaître connais connaît devoir dois doit
    commencer finir finis rester reste rentrer rentre arriver arrive passer passe donner donne demander demande montrer
    travailler travaille jouer joue regarder regarde écouter écoute oublier oublie aider aide essayer appeler
    alors puis ensuite après avant pendant depuis jusqu parce comme si quand même peut-être vraiment surtout seulement
    quelque quelques chaque autre autres tout tous toute toutes rien personne quelqu'un quelque chose chose
    gare train bus voiture vélo avion billet hôtel chambre magasin marché prix argent carte
    week-end vacances fête anniversaire rendez-vous film musique livre sport match
    tête main pied ventre médecin malade fatigué fatiguée heureux heureuse triste
    facile difficile cher chère pratique sympa super génial nul
    ami copain copine collègue patron voisin voisine
    matin midi après-midi minuit tôt tard bientôt
  `),
  // Conversation: opinions, nuance, linking ideas, common abstract nouns.
  B1: band(`
    avis idée problème question réponse raison exemple façon manière moment fois cas chose côté fin début
    pense trouve crois semble paraît sembler paraître sentir sens sent devenir deviens devient tenir tiens tient
    pourrais voudrais devrais aimerais serais aurais ferais irais
    sois soit aies ait fasse puisse veuille aille
    cependant pourtant quand même d'ailleurs en fait du coup bref enfin plutôt carrément franchement
    malgré grâce selon lorsque tandis puisque afin
    essayer réussir réussi décider décidé choisir choisi expliquer expliqué raconter raconté proposer proposé
    vie monde société travail entreprise projet réunion choix besoin envie peur souvenir avenir passé
    vrai fausse faux important intéressant ennuyeux drôle bizarre normal possible impossible sûr sûre
    d'abord ensuite enfin finalement heureusement malheureusement
  `),
};

export const BAND_ORDER = ['A1', 'A2', 'B1'];
