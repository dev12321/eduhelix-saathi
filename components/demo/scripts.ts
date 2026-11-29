// Scripted demo conversations. They run through the real engine: each child line
// is injected as if the recogniser heard it, with the given confidence.
import type { TurnInput } from '@/lib/engine/types';

export type DemoStep = TurnInput & { label?: string; noise?: boolean };
export interface Demo { id: 'clean' | 'noisy' | 'recover'; title: string; blurb: string; steps: DemoStep[] }

export const DEMOS: Demo[] = [
  {
    id: 'clean',
    title: 'Saaf Hindi sawal',
    blurb: 'Riya fraction poochti hai, Saathi seedha samjhata hai, teeno jawab sahi',
    steps: [
      { action: 'start' },
      { text: 'मेरा नाम रिया है' },
      { text: 'फ्रैक्शन क्या होता है?' }, // clear: Saathi starts the lesson straight away
      { text: '2 बटा 4' },
      { text: '3 बटा 8' },
      { text: '1 बटा 2 बड़ा है' },
    ],
  },
  {
    id: 'noisy',
    title: 'Hinglish, shor aur galat suna',
    blurb: 'Aman ki awaaz shor mein dab jaati hai, phir “Fraction ya friction?”',
    steps: [
      { action: 'start' },
      { text: 'Aman' },
      { text: '…tion kya…', confidence: 0.3, noise: true },
      { text: 'sir ye frection wala concept samjhao na', confidence: 0.62 },
      { card: 'topic:friction', label: 'Friction' },
      { text: 'kam hota hai' },
      { text: 'garam ho jaate hain' },
      { text: 'friction se' },
    ],
  },
  {
    id: 'recover',
    title: 'Galat jawab se seekhna',
    blurb: 'Priya percentage mein atakti hai, Saathi dusre tareeke se samjhata hai',
    steps: [
      { action: 'start' },
      { text: 'Priya' },
      { text: 'percentage kaise nikalte hain', confidence: 0.7 }, // not sure: Saathi checks first
      { text: 'haan' },
      { text: '30 percent' },
      { text: '100' },
      { text: '50' },
      { text: '10 rupaye' },
      { text: 'pata nahi' },
      { text: '100 rupaye' },
    ],
  },
];
