// Curated outside resources for conversation, each with how to use it for
// pattern-spotting rather than passive listening.

export const RESOURCE_GROUPS = [
  {
    id: 'podcasts',
    name: 'Podcasts: real conversation in your ears',
    items: [
      { name: 'InnerFrench', level: 'B1–B2', what: 'Natural, unscripted French at a slightly slower pace, about culture and ideas.', how: 'Pick an episode with a transcript. Listen once, then paste a section into the Pattern spotter.', search: 'InnerFrench podcast' },
      { name: 'Easy French Podcast', level: 'B1–B2', what: 'Casual chats about everyday life in France. Great for fillers and reactions.', how: 'Listen for "du coup", "en fait", "genre". Count them in one episode: you\'ll be amazed.', search: 'Easy French podcast' },
      { name: 'Français Authentique', level: 'B1', what: 'Clear explanations of idioms and everyday expressions.', how: 'Add each expression to your Notebook with your own example.', search: 'Français Authentique podcast' },
      { name: 'Coffee Break French', level: 'A2–B2', what: 'Structured lessons with a teacher and a learner. Its later seasons use more natural French.', how: 'Good when you want explanation alongside the French.', search: 'Coffee Break French' },
      { name: 'Journal en français facile (RFI)', level: 'B1', what: 'A daily 10-minute news bulletin with transcripts.', how: 'Shadow 2 minutes a day: listen, pause, repeat at the same speed.', search: 'RFI Journal en français facile' },
      { name: 'Transfert (Slate.fr)', level: 'B2–C1', what: 'People tell true stories from their lives, in their own words.', how: 'Perfect for the "Tell a story" moves: note how each story opens, builds and wraps up.', search: 'Transfert podcast Slate' },
      { name: 'Les Pieds sur terre (France Culture)', level: 'C1', what: 'Raw, real testimonies: no presenter, no script. Very authentic, very fast.', how: 'A stretch goal. Listen to 5 minutes and note one phrase you\'d never have learned in class.', search: 'Les Pieds sur terre France Culture' },
      { name: 'Change ma vie', level: 'B2', what: 'Personal-development episodes in clear, warm spoken French.', how: 'Great for feelings and opinions vocabulary.', search: 'Change ma vie podcast Clotilde Dusoulier' },
    ],
  },
  {
    id: 'video',
    name: 'YouTube: see conversation happen',
    items: [
      { name: 'Easy French', level: 'B1–C1', what: 'Street interviews with French and English subtitles. Real people, real speed.', how: 'Pause after each answer and say it back. Notice how people buy time before answering.', search: 'Easy French YouTube' },
      { name: 'InnerFrench (YouTube)', level: 'B1–B2', what: 'Videos on culture and language, with French subtitles.', how: 'Turn on French subtitles only.', search: 'InnerFrench YouTube' },
      { name: 'Français avec Pierre', level: 'A2–B2', what: 'Lessons on grammar points that come up in conversation.', how: 'Use when a pattern (subjunctive after "je doute que", etc.) keeps tripping you up.', search: 'Français avec Pierre' },
      { name: 'Comme une Française', level: 'B1–B2', what: 'Everyday spoken French and cultural codes, explained clearly.', how: 'Great for the "how French is really spoken" rules.', search: 'Comme une Française YouTube' },
      { name: 'HugoDécrypte', level: 'C1', what: 'Fast-paced news explainers aimed at young French people.', how: 'Advanced: listen for connectors (en revanche, or, d\'ailleurs) that structure an explanation.', search: 'HugoDécrypte' },
    ],
  },
  {
    id: 'tv',
    name: 'TV & film: steal phrases from characters',
    items: [
      { name: 'Dix pour cent (Call My Agent!)', level: 'B2–C1', what: 'Fast, funny office banter at a Paris talent agency.', how: 'Watch with French subtitles; pause and repeat lines with the same emotion.', search: 'Dix pour cent série' },
      { name: 'En thérapie (In Therapy)', level: 'B2–C1', what: 'Almost entirely two people talking in a room. Ideal for conversation patterns.', how: 'Each episode is a masterclass in hedging, clarifying and conceding.', search: 'En thérapie Arte' },
      { name: 'Plan Cœur (The Hook Up Plan)', level: 'B2', what: 'A romantic comedy full of young, casual Parisian French.', how: 'Note the casual words and reactions; check them in the Casual French set.', search: 'Plan Cœur série' },
      { name: 'Fais pas ci, fais pas ça', level: 'B1–B2', what: 'A family sitcom: everyday arguments, plans, complaints.', how: 'Great for family vocabulary and how people argue politely (or not).', search: 'Fais pas ci fais pas ça' },
      { name: 'Lupin', level: 'B2', what: 'A gentleman-thief thriller with a mix of registers.', how: 'Compare how characters talk to the police (vous) and to friends (tu).', search: 'Lupin série' },
      { name: 'Le Bureau des Légendes (The Bureau)', level: 'C1', what: 'A spy drama in formal, professional French.', how: 'For the formal register: meetings, negotiation, careful hedging.', search: 'Le Bureau des Légendes' },
    ],
  },
  {
    id: 'people',
    name: 'Speaking partners: use it for real',
    items: [
      { name: 'italki / Preply', level: 'All', what: 'Paid tutors and "community tutors" for conversation practice.', how: 'Send your tutor 5 phrases from your Notebook and ask them to steer the conversation so you have to use them.', search: 'italki French community tutor' },
      { name: 'Tandem / HelloTalk', level: 'All', what: 'Free language exchange apps: you help with English, they help with French.', how: 'Voice messages beat text: record a 1-minute story using the story skeleton.', search: 'Tandem language exchange app' },
      { name: 'Language-exchange meetups', level: 'All', what: 'In-person exchange evenings in many cities (Meetup, Alliance Française, local cafés).', how: 'Prepare three "go-to" stories in advance using the story moves.', search: 'French conversation meetup near me' },
    ],
  },
  {
    id: 'tools',
    name: 'Tools: check, hear and look things up',
    items: [
      { name: 'Reverso Context', level: 'All', what: 'Shows a word or phrase in hundreds of real sentences.', how: 'Before using a phrase, check it here to see which words it usually goes with.', search: 'Reverso Context' },
      { name: 'WordReference', level: 'All', what: 'Dictionary plus forums where natives discuss nuance.', how: 'The forum threads answer "what\'s the difference between X and Y?"', search: 'WordReference French' },
      { name: 'YouGlish', level: 'All', what: 'Hear any word or phrase said by real people in YouTube clips.', how: 'Search a phrase from this app to hear how natives pronounce it in context.', search: 'YouGlish French' },
      { name: 'Forvo', level: 'All', what: 'Pronunciations recorded by native speakers.', how: 'For single words you can\'t pronounce.', search: 'Forvo French' },
      { name: 'Language Reactor', level: 'All', what: 'Browser extension: dual subtitles on Netflix and YouTube, with click-to-save.', how: 'Pause on every line that contains a conversation move and save it.', search: 'Language Reactor extension' },
      { name: 'Le Robert / CNRTL', level: 'B2+', what: 'French–French dictionaries with synonyms and register labels.', how: 'Look up synonyms to upgrade a word (the CNRTL "synonymie" tab is excellent).', search: 'CNRTL synonymie' },
      { name: 'TV5Monde Apprendre', level: 'A1–C1', what: 'Free video exercises sorted by level.', how: 'Good for structured listening practice between conversations.', search: 'TV5Monde apprendre le français' },
    ],
  },
  {
    id: 'books',
    name: 'Reading that sounds like speech',
    items: [
      { name: 'Les Cahiers d\'Esther (Riad Sattouf)', level: 'B1–B2', what: 'Comics based on a real Parisian girl\'s stories. Very current spoken French.', how: 'Comics are almost all dialogue: read the speech bubbles out loud.', search: "Les Cahiers d'Esther" },
      { name: 'Le Petit Nicolas (Goscinny & Sempé)', level: 'B1', what: 'Classic stories told by a child, in a chatty spoken style.', how: 'Notice the dislocations: "Papa, il…", "Moi, je…".', search: 'Le Petit Nicolas' },
      { name: 'L\'Arabe du futur (Riad Sattouf)', level: 'B2', what: 'A graphic memoir with lots of natural dialogue.', how: 'A step up in vocabulary, still dialogue-driven.', search: "L'Arabe du futur" },
      { name: 'Astérix', level: 'B2–C1', what: 'Puns, idioms and wordplay on every page.', how: 'Hard but fun: each idiom you decode is one you\'ll remember.', search: 'Astérix bande dessinée' },
    ],
  },
];

export const METHOD = [
  { step: 'Listen', text: 'Pick 5–10 minutes of real conversation (a podcast, an interview, a scene). Listen once for the gist.' },
  { step: 'Spot', text: 'Listen again with a transcript. Mark every conversation move: reactions, fillers, hedges, connectors. Paste it into the Pattern spotter if you like.' },
  { step: 'Steal', text: 'Save 3 phrases you want to own to your Notebook, with the sentence you heard them in.' },
  { step: 'Use', text: 'Use all 3 within 24 hours: in a chat with the coach, a speaking prompt, or a real conversation.' },
];

export const WEEK = [
  { day: 'Mon', task: 'Learn 5 new moves · review' },
  { day: 'Tue', task: 'One dialogue: spot every move, then shadow it' },
  { day: 'Wed', task: 'Mine a podcast with Listen → Spot → Steal → Use' },
  { day: 'Thu', task: 'Coach chat with a mission · review' },
  { day: 'Fri', task: 'Speaking prompt: 2 minutes out loud, get feedback' },
  { day: 'Sat', task: 'One episode of a series with French subtitles' },
  { day: 'Sun', task: 'Real conversation: tutor, exchange or friend' },
];
