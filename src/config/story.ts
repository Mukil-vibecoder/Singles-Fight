export interface DialogueLine {
  speaker: string;
  text: string;
}

export interface StoryChapter {
  chapter: number;
  title: string;
  stageName: string;
  /** Subtle ambient/sun tint tweak so each chapter feels distinct inside the arena. */
  stageMood: 'afternoon' | 'golden' | 'dusk' | 'cloudy' | 'finale';
  opponentId: string;
  /** If true, applies a fresh contrast-safe random outfit tint on top of the opponent. */
  useRandomLook: boolean;
  preFightDialogue: DialogueLine[];
  postFightDialogue: DialogueLine[];
  chillarReward: number;
  unlockCharacterId?: string;
}

/**
 * Editable data-driven Story Mode chapters (5 placeholder chapters).
 * Edit dialogue, opponents, rewards, or character unlocks directly here.
 */
export const STORY_CHAPTERS: ReadonlyArray<StoryChapter> = [
  {
    chapter: 1,
    title: 'After the Bell',
    stageName: 'Block B · Washroom',
    stageMood: 'afternoon',
    opponentId: 'mukil',
    useRandomLook: true,
    preFightDialogue: [
      { speaker: 'Mukil', text: 'Everyone left for the bus. You sure you want singles right here?' },
      { speaker: 'You', text: 'You talked big in 4th period. Hands up.' },
    ],
    postFightDialogue: [
      { speaker: 'Mukil', text: 'Alright, alright... fair win. Wait till Prathik hears about this.' },
      { speaker: 'You', text: 'Tell him I am right by the sinks.' },
    ],
    chillarReward: 90,
  },
  {
    chapter: 2,
    title: 'Stall Door Thunder',
    stageName: 'Block B · Rear Stalls',
    stageMood: 'cloudy',
    opponentId: 'prathik',
    useRandomLook: false,
    preFightDialogue: [
      { speaker: 'Prathik', text: 'Heard you embarrassed Mukil during interval. My turn.' },
      { speaker: 'You', text: 'No shoving into the stalls. Clean round, best of three.' },
    ],
    postFightDialogue: [
      { speaker: 'Prathik', text: 'Respect. Your guard held up better than I expected.' },
      { speaker: 'System', text: 'Prathik joined your roster!' },
    ],
    chillarReward: 130,
    unlockCharacterId: 'prathik',
  },
  {
    chapter: 3,
    title: 'Mirror Check',
    stageName: 'Block B · Washbasin Lane',
    stageMood: 'golden',
    opponentId: 'sarvesh',
    useRandomLook: true,
    preFightDialogue: [
      { speaker: 'Sarvesh', text: 'Nobody gets past my block without eating a counter.' },
      { speaker: 'You', text: 'Then let us test it before the peon locks the gate.' },
    ],
    postFightDialogue: [
      { speaker: 'Sarvesh', text: 'Fast hands. Watch out for Siddhesh — he hits twice as hard.' },
    ],
    chillarReward: 160,
  },
  {
    chapter: 4,
    title: 'Last Period Showdown',
    stageName: 'Block B · Late Afternoon',
    stageMood: 'dusk',
    opponentId: 'siddhesh',
    useRandomLook: false,
    preFightDialogue: [
      { speaker: 'Siddhesh', text: 'Three fights in a row and still standing? Let me fix that.' },
      { speaker: 'You', text: 'Bring everything you have.' },
    ],
    postFightDialogue: [
      { speaker: 'Siddhesh', text: 'Okay... you earned the shot at Vishva Dev.' },
      { speaker: 'System', text: 'Siddhesh joined your roster!' },
    ],
    chillarReward: 200,
    unlockCharacterId: 'siddhesh',
  },
  {
    chapter: 5,
    title: 'King of Block B',
    stageName: 'Block B · Sunset Finale',
    stageMood: 'finale',
    opponentId: 'vishvadev',
    useRandomLook: false,
    preFightDialogue: [
      { speaker: 'Vishva Dev', text: 'Two years undefeated on these tiles. You think you are the one?' },
      { speaker: 'You', text: 'Only one way to find out. Singles.' },
    ],
    postFightDialogue: [
      { speaker: 'Vishva Dev', text: 'Floor is yours now, champ. Good fight.' },
      { speaker: 'System', text: 'Vishva Dev joined your roster!' },
    ],
    chillarReward: 320,
    unlockCharacterId: 'vishvadev',
  },
];

export function getStoryChapter(chapterNum: number): StoryChapter | undefined {
  return STORY_CHAPTERS.find((c) => c.chapter === chapterNum);
}
