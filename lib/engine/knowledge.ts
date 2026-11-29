// Offline lesson bank: Class 6-8 maths and science (NCERT topics), written in the
// Hinglish a patient older sibling would use. Every explanation is at most three
// short sentences with one everyday example. Questions go from easy to harder.
//
// Answer kinds:
//   number   { value, pick: 'last'|'first' }  the spoken number to compare
//   fraction { n, d, pick }                   equal fractions also count (2/4 == 1/2)
//   yesno    { value: true|false }
//   words    { accept: [...], reject: [...] } any accepted word, unless only rejected words appear

import type { Lesson } from './types';

export const TOPICS: Lesson[] = [
  {
    id: 'fractions',
    title: 'Fraction',
    titleHi: 'भिन्न',
    subject: 'Maths',
    emoji: '🫓',
    keywords: ['fraction', 'fractions', 'फ्रैक्शन', 'फ्रेक्शन', 'फ्रैक्शंस', 'भिन्न', 'bhinn', 'bhinna', 'numerator', 'denominator', 'अंश', 'हर'],
    explain: 'Fraction matlab kisi poori cheez ka ek hissa. Socho ek roti ke 4 barabar tukde. Ek tukda hai 1 by 4, yaani ek-chauthai.',
    explainAlt: 'Cricket ka ek over 6 balls ka hota hai. 3 balls ho gayi, toh aadha over hua, yaani 3 by 6, jo 1 by 2 ke barabar hai.',
    questions: [
      { q: 'Roti ke 4 tukdon mein se 2 tukde liye, toh kitna fraction hua?', answer: { kind: 'fraction', n: 2, d: 4 }, say: '2 by 4, yaani aadhi roti', hint: 'Neeche wala number 4 hai, kyunki kul 4 tukde hain. Upar kitne tukde liye?', visual: { kind: 'fraction', parts: 4, shaded: 2, shape: 'roti' } },
      { q: 'Ek pizza ke 8 slice hain. Tumne 3 kha liye. Kitna fraction khaya?', answer: { kind: 'fraction', n: 3, d: 8 }, say: '3 by 8', hint: 'Kul slice neeche likho, khaaye hue slice upar.', visual: { kind: 'fraction', parts: 8, shaded: 3, shape: 'pizza' } },
      { q: 'Batao, 1 by 2 bada hai ya 1 by 4?', answer: { kind: 'fraction', n: 1, d: 2, pick: 'first' }, say: '1 by 2 bada hai', hint: 'Roti ke 2 tukde karo ya 4, kis mein ek tukda bada hoga?', visual: { kind: 'number-line', min: 0, max: 1, marks: [{ value: 0.25, label: '1/4' }, { value: 0.5, label: '1/2' }] } },
    ],
    next: 'fractions ka addition',
    visual: { kind: 'fraction', parts: 4, shaded: 1, shape: 'roti' },
  },
  {
    id: 'friction',
    title: 'Friction',
    titleHi: 'घर्षण',
    subject: 'Science',
    emoji: '👟',
    keywords: ['friction', 'फ्रिक्शन', 'घर्षण', 'gharshan', 'gharshan bal', 'घर्षण बल'],
    explain: 'Friction ek rokne wali force hai, jo do cheezon ke ragadne par lagti hai. Isi ki wajah se chappal zameen par nahi fisalti. Chikni zameen par friction kam hota hai, isliye hum fisal jaate hain.',
    explainAlt: 'Apni dono hatheliyan zor se ragdo. Garam ho gayi na? Wahi friction hai, jo ragadne se paida hota hai.',
    questions: [
      { q: 'Geeli, chikni zameen par friction zyada hota hai ya kam?', answer: { kind: 'words', accept: ['kam', 'कम', 'less', 'low', 'kum', 'kamm'], reject: ['zyada', 'jyada', 'ज्यादा', 'ज़्यादा', 'more', 'high', 'adhik', 'अधिक'] }, say: 'kam', hint: 'Socho, geeli zameen par log fisalte kyun hain?' },
      { q: 'Haath ragadne se haath garam hote hain ya thande?', answer: { kind: 'words', accept: ['garam', 'garm', 'गरम', 'गर्म', 'hot', 'warm'], reject: ['thande', 'thanda', 'ठंडे', 'ठंडा', 'cold'] }, say: 'garam', hint: 'Sardi mein log haath kyun ragadte hain?', visual: { kind: 'flow', steps: [{ emoji: '🙌', label: 'haath ragdo' }, { emoji: '🔥', label: 'friction' }, { emoji: '♨️', label: 'garmi' }] } },
      { q: 'Cycle ke brake kis force se cycle rokte hain?', answer: { kind: 'words', accept: ['friction', 'फ्रिक्शन', 'घर्षण', 'gharshan', 'frikshan', 'fricton'], reject: [] }, say: 'friction', hint: 'Wahi force jiske baare mein abhi seekha. F se shuru hoti hai.', visual: { kind: 'flow', steps: [{ emoji: '🚲', label: 'brake dabao' }, { emoji: '🛞', label: 'pahiya ragde' }, { emoji: '🛑', label: 'cycle ruke' }] } },
    ],
    next: 'friction badhane aur ghatane ke tareeke',
    visual: { kind: 'slide', surfaces: [{ label: 'barf', emoji: '🧊', friction: 0.08 }, { label: 'farsh', emoji: '🟫', friction: 0.35 }, { label: 'dari', emoji: '🧶', friction: 0.8 }] },
  },
  {
    id: 'photosynthesis',
    title: 'Photosynthesis',
    titleHi: 'प्रकाश संश्लेषण',
    subject: 'Science',
    emoji: '🌱',
    keywords: ['photosynthesis', 'फोटोसिंथेसिस', 'फोटोसिंथेसिस', 'photo synthesis', 'फोटो सिंथेसिस', 'प्रकाश संश्लेषण', 'prakash sanshleshan', 'paudhe khana', 'पौधे खाना', 'plants food', 'chlorophyll', 'क्लोरोफिल'],
    explain: 'Photosynthesis mein paudhe apna khana khud banate hain. Iske liye unhe dhoop, paani aur hawa ki carbon dioxide chahiye. Patte ka hara rang, chlorophyll, dhoop ko pakadta hai.',
    explainAlt: 'Socho patta ek chhoti si rasoi hai. Dhoop chulha hai, paani aur hawa saamaan hain, aur jo khana banta hai use glucose kehte hain.',
    questions: [
      { q: 'Paudhe khana banane ke liye dhoop lete hain ya chandni?', answer: { kind: 'words', accept: ['dhoop', 'dhup', 'धूप', 'sunlight', 'sun', 'सूरज', 'suraj', 'सनलाइट', 'light', 'roshni', 'रोशनी', 'sunshine'], reject: ['chandni', 'चांदनी', 'चाँदनी', 'moon', 'moonlight', 'chand', 'चांद'] }, say: 'dhoop', hint: 'Din mein kya chamakta hai, suraj ya chaand?' },
      { q: 'Patte ka hara rang kya kehlata hai?', answer: { kind: 'words', accept: ['chlorophyll', 'क्लोरोफिल', 'क्लोरोफ़िल', 'klorofil', 'chlorofil', 'chlorophil', 'क्लोरोफिल्ल'], reject: [] }, say: 'chlorophyll', hint: 'Iska naam chloro se shuru hota hai. Chloro... phyll.' },
      { q: 'Photosynthesis mein paudhe hawa se kaunsi gas lete hain?', answer: { kind: 'words', accept: ['carbon dioxide', 'co2', 'co 2', 'कार्बन डाइऑक्साइड', 'कार्बन डाइऑक्साइड', 'carbon', 'कार्बन', 'karban'], reject: ['oxygen', 'ऑक्सीजन', 'आक्सीजन', 'nitrogen'] }, say: 'carbon dioxide', hint: 'Hum saans chhodte waqt jo gas bahar nikaalte hain, wahi.' },
    ],
    next: 'paudhon mein saans lena (respiration)',
    visual: { kind: 'flow', steps: [{ emoji: '☀️', label: 'dhoop' }, { emoji: '💧', label: 'paani' }, { emoji: '💨', label: 'carbon dioxide' }, { emoji: '🍃', label: 'patta (chlorophyll)' }, { emoji: '🍬', label: 'glucose + oxygen' }] },
  },
  {
    id: 'percentage',
    title: 'Percentage',
    titleHi: 'प्रतिशत',
    subject: 'Maths',
    emoji: '💯',
    keywords: ['percentage', 'percent', 'percentages', 'परसेंटेज', 'परसेंट', 'प्रतिशत', 'pratishat', 'pratishat', '%'],
    explain: 'Percent matlab har sau mein se kitna. Agar 100 mein se 50 aaye, toh 50 percent, yaani aadha.',
    explainAlt: 'Socho 100 toffee ka dabba hai. Usme se 25 toffee khatti hain. Toh 25 percent toffee khatti hain. Sau mein se jitne, utne percent.',
    questions: [
      { q: '100 mein se 30 kitne percent hue?', answer: { kind: 'number', value: 30 }, say: '30 percent', hint: 'Sau mein se jitne, utne hi percent.', visual: { kind: 'percent', shaded: 30 } },
      { q: '100 rupaye ka 10 percent kitna hoga?', answer: { kind: 'number', value: 10 }, say: '10 rupaye', hint: '100 mein se 10 percent matlab 100 mein se 10 hi.', visual: { kind: 'percent', shaded: 10 } },
      { q: '200 rupaye ka 50 percent kitna hoga?', answer: { kind: 'number', value: 100 }, say: '100 rupaye', hint: '50 percent matlab aadha. 200 ka aadha kitna?' },
    ],
    next: 'discount aur percent wale sawal',
    visual: { kind: 'percent', shaded: 50 },
  },
  {
    id: 'area',
    title: 'Area of a rectangle',
    titleHi: 'आयत का क्षेत्रफल',
    subject: 'Maths',
    emoji: '🍫',
    keywords: ['area', 'एरिया', 'क्षेत्रफल', 'kshetrafal', 'chhetrafal', 'rectangle', 'रेक्टेंगल', 'आयत', 'aayat', 'ayat'],
    explain: 'Area matlab kisi jagah ko dhakne mein kitni jagah lagti hai. Rectangle ka area hota hai lambai guna chaudai. Jaise 4 meter lamba aur 3 meter chauda kamra, toh area 12 square meter.',
    explainAlt: 'Ek chocolate bar socho jisme 4 line hain, aur har line mein 3 tukde. Kul tukde 4 guna 3, yaani 12. Yahi area hai.',
    questions: [
      { q: 'Ek rectangle 5 meter lamba aur 2 meter chauda hai. Area kitna?', answer: { kind: 'number', value: 10 }, say: '10 square meter', hint: 'Lambai guna chaudai. 5 guna 2 kitna?', visual: { kind: 'area', w: 5, h: 2, unit: 'm' } },
      { q: 'Lambai 6 aur chaudai 4 ho, toh area kitna?', answer: { kind: 'number', value: 24 }, say: '24', hint: '6 guna 4. 6 ko 4 baar jodo.', visual: { kind: 'area', w: 6, h: 4, unit: 'm' } },
      { q: 'Ek square ki har side 7 centimeter hai. Area kitna?', answer: { kind: 'number', value: 49 }, say: '49 square centimeter', hint: 'Square mein lambai aur chaudai barabar hoti hai. 7 guna 7?', visual: { kind: 'area', w: 7, h: 7, unit: 'cm' } },
    ],
    next: 'perimeter, yaani ghera',
    visual: { kind: 'area', w: 4, h: 3, unit: 'm' },
  },
  {
    id: 'prime',
    title: 'Prime numbers',
    titleHi: 'अभाज्य संख्या',
    subject: 'Maths',
    emoji: '🍬',
    keywords: ['prime', 'prime number', 'prime numbers', 'प्राइम', 'प्राइम नंबर', 'अभाज्य', 'abhajya', 'abhajy'],
    explain: 'Prime number sirf do numbers se poora katta hai: 1 se aur khud se. Jaise 7, jise sirf 1 aur 7 hi poora baant sakte hain.',
    explainAlt: 'Socho 6 laddoo hain. Unhe 2 ya 3 bachchon mein barabar baant sakte ho, toh 6 prime nahi. Par 5 laddoo sirf 1 ya 5 bachchon mein barabar bantte hain, toh 5 prime hai.',
    questions: [
      { q: 'Kya 5 prime number hai? Haan ya nahi?', answer: { kind: 'yesno', value: true }, say: 'haan, 5 prime hai', hint: '5 laddoo ko 2 bachchon mein barabar baant sakte ho kya?', visual: { kind: 'share', total: 5, groups: 2, emoji: '🟠' } },
      { q: 'Kya 9 prime number hai?', answer: { kind: 'yesno', value: false }, say: 'nahi, kyunki 9 ko 3 se bhi baant sakte hain', hint: '9 laddoo 3 bachchon mein baanto. Barabar bante?', visual: { kind: 'share', total: 9, groups: 3, emoji: '🟠' } },
      { q: '2, 4 aur 6 mein se prime number kaunsa hai?', answer: { kind: 'number', value: 2, pick: 'first' }, say: '2', hint: '4 aur 6 dono ko 2 se baant sakte hain. Toh bacha kaun?' },
    ],
    next: 'factors nikalna',
    visual: { kind: 'share', total: 6, groups: 2, emoji: '🟠' },
  },
];

// Pairs of words children (and speech recognisers) confuse. A fuzzy hit on these
// asks the child to choose instead of guessing.
export const CONFUSABLE: string[][] = [['fractions', 'friction']];

export const byId: Record<string, Lesson> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

