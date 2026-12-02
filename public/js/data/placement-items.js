// Question bank for the placement test that needs no AI. Every item has a level (1 = A1 … 5 = C1),
// a skill ('vocab' | 'grammar' | 'reading'), a prompt, and its options with the RIGHT ANSWER FIRST
// (they are shuffled when the test runs). Never reuse an `id`. 16 items per level.

const V = (level, word, ...options) => ({ skill: 'vocab', level, q: `Que veut dire « ${word} » ?`, hint: 'What does it mean?', options });
const G = (level, sentence, ...options) => ({ skill: 'grammar', level, q: sentence, hint: 'Choose the word or form that fits.', options });
const R = (level, passage, question, ...options) => ({ skill: 'reading', level, passage, q: question, hint: 'Read, then answer.', options });

const RAW = [
  // --- A1 ---
  V(1, 'bonjour', 'Hello', 'Goodbye', 'Thank you', 'Please'),
  V(1, 'une pomme', 'an apple', 'a house', 'a car', 'a dog'),
  V(1, 'manger', 'to eat', 'to sleep', 'to run', 'to read'),
  V(1, 'la maison', 'the house', 'the school', 'the street', 'the door'),
  V(1, 'rouge', 'red', 'blue', 'green', 'yellow'),
  V(1, 'demain', 'tomorrow', 'yesterday', 'today', 'always'),
  G(1, 'Je ___ étudiant.', 'suis', 'es', 'est', 'sommes'),
  G(1, 'Elle ___ un chat.', 'a', 'as', 'ai', 'avons'),
  G(1, 'Nous ___ au cinéma ce soir.', 'allons', 'allez', 'vont', 'vais'),
  G(1, 'Tu ___ français ?', 'parles', 'parle', 'parlons', 'parlez'),
  G(1, 'J’habite ___ Paris.', 'à', 'en', 'dans', 'au'),
  G(1, 'C’est ___ livre.', 'mon', 'ma', 'mes', 'nos'),
  R(1, 'Je m’appelle Léa. J’ai vingt ans. J’habite à Lyon.', 'Où habite Léa ?', 'À Lyon', 'À Paris', 'À Nice', 'À Lille'),
  R(1, 'Il est huit heures. Paul prend le bus pour aller à l’école.', 'Comment Paul va-t-il à l’école ?', 'En bus', 'À pied', 'En train', 'En voiture'),
  R(1, 'Au café, Marc commande un café et un croissant.', 'Que commande Marc ?', 'Un café et un croissant', 'Un thé et un gâteau', 'Un jus et du pain', 'De l’eau et un sandwich'),
  R(1, 'Aujourd’hui, il fait chaud et il y a du soleil.', 'Quel temps fait-il ?', 'Il fait chaud', 'Il pleut', 'Il neige', 'Il fait froid'),

  // --- A2 ---
  V(2, 'la gare', 'the train station', 'the garage', 'the garden', 'the square'),
  V(2, 'fatigué', 'tired', 'happy', 'hungry', 'angry'),
  V(2, 'la semaine dernière', 'last week', 'next week', 'this week', 'every week'),
  V(2, 'prendre rendez-vous', 'to make an appointment', 'to take a break', 'to take a taxi', 'to make a mistake'),
  V(2, 'un voisin', 'a neighbour', 'a relative', 'a colleague', 'a customer'),
  V(2, 'acheter', 'to buy', 'to sell', 'to pay', 'to look for'),
  G(2, 'Hier, je ___ au cinéma.', 'suis allé', 'ai allé', 'vais allé', 'allé'),
  G(2, 'Demain, il ___ beaucoup de travail.', 'aura', 'avait', 'a eu', 'ayant'),
  G(2, 'Elle est plus grande ___ moi.', 'que', 'de', 'à', 'comme'),
  G(2, 'Tu veux ___ eau ?', 'de l’', 'du', 'de la', 'des'),
  G(2, 'Ce sont ___ amis.', 'mes', 'ma', 'mon', 'm’'),
  G(2, 'Je me ___ à sept heures.', 'lève', 'lèves', 'levons', 'lever'),
  R(2, 'Samedi, nous allons chez des amis. Nous prenons le train à 9 h et nous arrivons à midi.', 'Quand arrivent-ils ?', 'À midi', 'À neuf heures', 'Le dimanche', 'Le soir'),
  R(2, 'Le magasin ferme à 18 h le samedi, mais il est fermé le dimanche.', 'Quand le magasin est-il fermé ?', 'Le dimanche', 'Le samedi', 'Le lundi', 'Tous les soirs'),
  R(2, 'Julie cherche un appartement avec deux chambres près du métro.', 'Que cherche Julie ?', 'Un appartement', 'Un métro', 'Une chambre d’hôtel', 'Un travail'),
  R(2, 'Je n’aime pas le poisson, mais j’adore les pâtes.', 'Qu’est-ce que cette personne aime ?', 'Les pâtes', 'Le poisson', 'Les deux', 'Rien'),

  // --- B1 ---
  V(3, 'déménager', 'to move house', 'to remove', 'to dream', 'to demand'),
  V(3, 'un souci', 'a worry', 'a ceiling', 'a sauce', 'a suit'),
  V(3, 'd’habitude', 'usually', 'suddenly', 'finally', 'obviously'),
  V(3, 'se débrouiller', 'to manage, to get by', 'to get dressed', 'to argue', 'to hurry'),
  V(3, 'un quartier', 'a neighbourhood', 'a corner shop', 'a crossroads', 'a tourist'),
  V(3, 'davantage', 'more', 'less', 'rarely', 'almost'),
  G(3, 'Si j’avais plus de temps, je ___ plus souvent.', 'voyagerais', 'voyagerai', 'voyage', 'voyageais'),
  G(3, 'Il faut que tu ___ à l’heure.', 'sois', 'es', 'seras', 'étais'),
  G(3, 'Le film ___ j’ai parlé est sorti hier.', 'dont', 'que', 'qui', 'où'),
  G(3, 'Quand je suis arrivé, le train ___ déjà parti.', 'était', 'avait', 'sera', 'serait'),
  G(3, 'J’ai acheté des pommes et j’___ ai mangé deux.', 'en', 'y', 'les', 'leur'),
  G(3, 'Je ___ ai parlé hier. (à Marie)', 'lui', 'la', 'leur', 'y'),
  R(3, 'Depuis qu’il travaille à domicile, Thomas a plus de temps pour sa famille, mais il se sent parfois isolé.', 'Quel inconvénient le texte mentionne-t-il ?', 'Il se sent parfois isolé', 'Il a moins de temps', 'Il gagne moins', 'Il voyage trop'),
  R(3, 'La bibliothèque propose désormais des cours d’informatique gratuits pour les seniors, tous les mardis après-midi.', 'Pour qui sont ces cours ?', 'Pour les seniors', 'Pour les enfants', 'Pour les étudiants', 'Pour les employés'),
  R(3, 'Malgré la pluie, le match a eu lieu, car le terrain est couvert.', 'Pourquoi le match a-t-il eu lieu ?', 'Le terrain est couvert', 'Il a cessé de pleuvoir', 'Il a été reporté', 'Les joueurs l’ont voulu'),
  R(3, 'Je pensais que le voyage serait fatigant, mais finalement, c’était très agréable.', 'Comment était le voyage ?', 'Agréable', 'Fatigant', 'Trop long', 'Annulé'),

  // --- B2 ---
  V(4, 'soi-disant', 'so-called, allegedly', 'frankly', 'exactly', 'hopefully'),
  V(4, 'se rendre compte de', 'to realise', 'to hand over', 'to count', 'to surrender'),
  V(4, 'un enjeu', 'what is at stake', 'an entry fee', 'a rule', 'a rival'),
  V(4, 'aboutir à', 'to lead to, to end up in', 'to start from', 'to give up', 'to hold back'),
  V(4, 'd’ailleurs', 'besides, by the way', 'from elsewhere', 'abroad', 'for rent'),
  V(4, 'un manque de', 'a lack of', 'a march', 'a mask', 'a make-up'),
  G(4, 'Bien qu’il ___ malade, il est venu travailler.', 'soit', 'est', 'sera', 'était'),
  G(4, 'Je regrette de ne pas ___ plus tôt.', 'être venu', 'avoir venu', 'venu', 'être viens'),
  G(4, 'C’est le meilleur film que j’___ jamais vu.', 'aie', 'ai', 'avais', 'aurai'),
  G(4, 'Quoi que tu ___, je te soutiendrai.', 'dises', 'dis', 'diras', 'disais'),
  G(4, 'Elle a mal dormi ; ___, elle est de mauvaise humeur.', 'par conséquent', 'pourtant', 'sinon', 'alors que'),
  G(4, 'Si j’avais su, je ne ___ pas venu.', 'serais', 'suis', 'serai', 'étais'),
  R(4, 'Si les ventes en ligne ont progressé de 12 %, c’est surtout grâce aux jeunes de moins de trente ans, plus enclins à acheter depuis leur téléphone.', 'À qui doit-on surtout cette hausse ?', 'Aux moins de trente ans', 'Aux seniors', 'Aux magasins', 'Aux touristes'),
  R(4, 'L’auteur ne conteste pas l’utilité du télétravail ; il s’inquiète plutôt de la perte des échanges informels entre collègues.', 'Quelle est la position de l’auteur ?', 'Il reconnaît l’utilité du télétravail mais s’inquiète de ses effets', 'Il rejette le télétravail', 'Il l’encourage sans réserve', 'Il n’a pas d’avis'),
  R(4, 'Faute de budget, le projet a été suspendu, sans pour autant être abandonné.', 'Où en est le projet ?', 'Il est suspendu, mais pas abandonné', 'Il est abandonné', 'Il est terminé', 'Il a été refusé'),
  R(4, 'Contrairement à ce qu’on pourrait croire, la ville est plus calme l’été, quand beaucoup d’habitants partent en vacances.', 'Pourquoi la ville est-elle plus calme l’été ?', 'Beaucoup d’habitants sont partis', 'Il y a moins de touristes', 'Il fait trop chaud pour sortir', 'Les commerces sont fermés'),

  // --- C1 ---
  V(5, 'tenir en haleine', 'to keep in suspense', 'to hold a grudge', 'to catch one’s breath', 'to run out of breath'),
  V(5, 'un revirement', 'a sudden reversal', 'a revival', 'a rehearsal', 'a refund'),
  V(5, 'se raviser', 'to change one’s mind', 'to look again', 'to take revenge', 'to give advice'),
  V(5, 'un écueil', 'a pitfall', 'a school pupil', 'a squirrel', 'a lamp'),
  V(5, 'pallier', 'to make up for, to alleviate', 'to turn pale', 'to climb', 'to postpone'),
  V(5, 'fastidieux', 'tedious', 'fast', 'festive', 'generous'),
  G(5, 'Il aurait fallu qu’on y ___ plus tôt.', 'ait pensé', 'a pensé', 'avait pensé', 'aura pensé'),
  G(5, 'Quelle que ___ la raison, elle a refusé.', 'soit', 'est', 'sera', 'serait'),
  G(5, 'Je doute qu’il ___ la vérité.', 'dise', 'dit', 'dira', 'disait'),
  G(5, 'Elle s’est fait ___ par un inconnu.', 'aborder', 'abordé', 'abordée', 'abordant'),
  G(5, 'Les résultats ___ elle s’est félicitée sont discutables.', 'dont', 'que', 'auxquels', 'lesquels'),
  G(5, 'Il ne se passe pas un jour sans qu’elle ___.', 'l’appelle', 'l’appellera', 'l’a appelé', 'ne l’appelle'),
  R(5, 'L’économiste nuance : si la croissance repart, elle demeure fragile, tributaire d’une demande extérieure que rien ne garantit.', 'Que dit l’économiste ?', 'La reprise est réelle mais fragile', 'La croissance est solide', 'L’économie s’effondre', 'La demande est garantie'),
  R(5, 'Loin d’être un simple divertissement, le roman dénonce, sous couvert d’humour, les dérives d’une administration kafkaïenne.', 'Que fait ce roman ?', 'Il critique l’administration à travers l’humour', 'Il se contente de divertir', 'Il fait l’éloge de l’administration', 'Il raconte un voyage'),
  R(5, 'Ce n’est qu’à la faveur d’un concours de circonstances que l’équipe a pu éviter la faillite.', 'Comment l’équipe a-t-elle évité la faillite ?', 'Grâce à un heureux hasard', 'Par une décision stratégique', 'Grâce à un prêt de l’État', 'Elle ne l’a pas évitée'),
  R(5, 'Certains y voient une victoire de la diplomatie ; d’autres, un simple report d’échéance dont les vrais enjeux demeurent intacts.', 'Que pensent les seconds ?', 'L’accord ne règle rien sur le fond', 'C’est une victoire', 'Ils ne sont pas concernés', 'L’échéance est supprimée'),
];

// Stable ids: level, skill and position among that level+skill, e.g. "3.grammar.2".
const seen = {};
export const ITEMS = RAW.map((it) => {
  const k = `${it.level}.${it.skill}`;
  seen[k] = (seen[k] || 0) + 1;
  return { ...it, id: `${k}.${seen[k]}` };
});
