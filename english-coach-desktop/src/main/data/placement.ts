/**
 * Placement test bank.
 * tier: 0 = foundation (letters/sounds/very basic words), 1 = A1, 2 = A2, 3 = B1
 * type: 'choice' (read & choose) | 'listen' (audio via speech synthesis, then choose)
 * `answer` is the index of the correct option and is NEVER sent to the client.
 */
export type Bi = { ar: string; en: string };
export type SectionId = 'letters' | 'words' | 'sentences' | 'listening' | 'level';
export interface PlacementQuestion {
  id: string; section: SectionId; tier: number; type: 'choice' | 'listen';
  prompt: Bi; text?: string; audio?: string; options: string[]; answer: number;
}
export type PublicQuestion = Omit<PlacementQuestion, 'answer'>;
export type Score = { correct: number; total: number };

export const SECTIONS: { id: SectionId; title: Bi }[] = [
  { id: 'letters', title: { ar: 'الحروف والأصوات', en: 'Letters & Sounds' } },
  { id: 'words', title: { ar: 'الكلمات الأساسية', en: 'Basic Words' } },
  { id: 'sentences', title: { ar: 'فهم الجمل البسيطة', en: 'Simple Sentences' } },
  { id: 'listening', title: { ar: 'الاستماع', en: 'Listening' } },
  { id: 'level', title: { ar: 'أسئلة تحديد المستوى', en: 'Level Check' } },
];

export const QUESTIONS: PlacementQuestion[] = [
  // ---------- Letters & sounds ----------
  { id: 'l1', section: 'letters', tier: 0, type: 'choice',
    prompt: { ar: 'ما الحرف الكبير (Capital) للحرف الصغير التالي؟', en: 'Which capital letter matches this small letter?' },
    text: 'g', options: ['Q', 'G', 'J', 'C'], answer: 1 },
  { id: 'l2', section: 'letters', tier: 0, type: 'choice',
    prompt: { ar: 'ما الحرف الذي يأتي بعد الحرف D في الأبجدية؟', en: 'Which letter comes after D in the alphabet?' },
    text: 'A B C D _', options: ['F', 'C', 'E', 'G'], answer: 2 },
  { id: 'l3', section: 'letters', tier: 0, type: 'listen',
    prompt: { ar: 'استمع: ما الحرف الذي سمعته؟', en: 'Listen: which letter did you hear?' },
    audio: 'M', options: ['N', 'M', 'W', 'H'], answer: 1 },
  { id: 'l4', section: 'letters', tier: 0, type: 'choice',
    prompt: { ar: 'أي كلمة تبدأ بصوت /b/ (مثل حرف الباء)؟', en: 'Which word starts with the /b/ sound?' },
    options: ['cat', 'dog', 'ball', 'fish'], answer: 2 },
  { id: 'l5', section: 'letters', tier: 0, type: 'choice',
    prompt: { ar: 'أي حرف من هذه الحروف هو حرف متحرك (Vowel)؟', en: 'Which of these letters is a vowel?' },
    options: ['T', 'O', 'K', 'S'], answer: 1 },
  { id: 'l6', section: 'letters', tier: 1, type: 'listen',
    prompt: { ar: 'استمع: كيف تُكتب الكلمة التي سمعتها؟', en: 'Listen: how is the word you heard spelled?' },
    audio: 'ship', options: ['sheep', 'ship', 'chip', 'shop'], answer: 1 },

  // ---------- Basic words ----------
  { id: 'w1', section: 'words', tier: 0, type: 'choice',
    prompt: { ar: 'ما اسم هذه الصورة بالإنجليزية؟', en: 'What is this in English?' },
    text: '🍎', options: ['banana', 'apple', 'orange', 'grape'], answer: 1 },
  { id: 'w2', section: 'words', tier: 0, type: 'choice',
    prompt: { ar: 'ما معنى كلمة «كتاب» بالإنجليزية؟', en: 'What is the English word for «كتاب»?' },
    options: ['pen', 'door', 'book', 'bag'], answer: 2 },
  { id: 'w3', section: 'words', tier: 0, type: 'choice',
    prompt: { ar: 'ما الرقم الذي يعنيه هذا؟', en: 'Which number is this?' },
    text: 'seven', options: ['5', '7', '9', '11'], answer: 1 },
  { id: 'w4', section: 'words', tier: 1, type: 'choice',
    prompt: { ar: 'ما معنى كلمة red؟', en: 'What does “red” mean?' },
    text: 'red', options: ['أزرق', 'أخضر', 'أحمر', 'أصفر'], answer: 2 },
  { id: 'w5', section: 'words', tier: 1, type: 'choice',
    prompt: { ar: 'ماذا تقول عندما تقابل شخصاً في الصباح؟', en: 'What do you say when you meet someone in the morning?' },
    options: ['Good night', 'Good morning', 'Goodbye', 'Thank you'], answer: 1 },
  { id: 'w6', section: 'words', tier: 1, type: 'choice',
    prompt: { ar: 'أي كلمة عكس كلمة big؟', en: 'Which word is the opposite of “big”?' },
    options: ['tall', 'small', 'long', 'fast'], answer: 1 },

  // ---------- Simple sentences ----------
  { id: 's1', section: 'sentences', tier: 1, type: 'choice',
    prompt: { ar: 'اختر الكلمة الصحيحة لإكمال الجملة:', en: 'Choose the correct word:' },
    text: 'I ___ a student.', options: ['is', 'am', 'are', 'be'], answer: 1 },
  { id: 's2', section: 'sentences', tier: 1, type: 'choice',
    prompt: { ar: 'ما معنى هذه الجملة؟', en: 'What does this sentence mean?' },
    text: 'Where do you live?', options: ['ما اسمك؟', 'كم عمرك؟', 'أين تسكن؟', 'ماذا تعمل؟'], answer: 2 },
  { id: 's3', section: 'sentences', tier: 1, type: 'choice',
    prompt: { ar: 'اقرأ ثم أجب: كم قطة عندها؟', en: 'Read and answer: how many cats does she have?' },
    text: 'She has two cats and one dog.', options: ['1', '2', '3', '4'], answer: 1 },
  { id: 's4', section: 'sentences', tier: 2, type: 'choice',
    prompt: { ar: 'أي جملة مرتبة بشكل صحيح؟', en: 'Which sentence is in the correct order?' },
    options: ['Coffee I every drink morning.', 'I drink coffee every morning.', 'Every I morning drink coffee.', 'Drink I coffee morning every.'], answer: 1 },
  { id: 's5', section: 'sentences', tier: 2, type: 'choice',
    prompt: { ar: 'اختر الكلمة الصحيحة:', en: 'Choose the correct word:' },
    text: 'He ___ to work by bus every day.', options: ['go', 'goes', 'going', 'gone'], answer: 1 },

  // ---------- Listening ----------
  { id: 'h1', section: 'listening', tier: 0, type: 'listen',
    prompt: { ar: 'استمع: ما الكلمة التي سمعتها؟', en: 'Listen: which word did you hear?' },
    audio: 'water', options: ['winter', 'water', 'waiter', 'wall'], answer: 1 },
  { id: 'h2', section: 'listening', tier: 1, type: 'listen',
    prompt: { ar: 'استمع: ما اسمها؟', en: 'Listen: what is her name?' },
    audio: 'Hello, my name is Sara.', options: ['Sally', 'Sara', 'Sandra', 'Salma'], answer: 1 },
  { id: 'h3', section: 'listening', tier: 1, type: 'listen',
    prompt: { ar: 'استمع: كم عمره؟', en: 'Listen: how old is he?' },
    audio: 'I am twenty years old.', options: ['12', '20', '22', '30'], answer: 1 },
  { id: 'h4', section: 'listening', tier: 2, type: 'listen',
    prompt: { ar: 'استمع: أين الكتاب؟', en: 'Listen: where is the book?' },
    audio: 'The book is under the table, next to the chair.', options: ['على الطاولة', 'تحت الطاولة', 'على الكرسي', 'في الحقيبة'], answer: 1 },
  { id: 'h5', section: 'listening', tier: 3, type: 'listen',
    prompt: { ar: 'استمع: لماذا تأخر؟', en: 'Listen: why was he late?' },
    audio: 'Sorry I am late. I missed the bus, so I had to walk all the way here.', options: ['استيقظ متأخراً', 'فاتته الحافلة', 'كان مريضاً', 'نسي الموعد'], answer: 1 },

  // ---------- Level check ----------
  { id: 'v1', section: 'level', tier: 2, type: 'choice',
    prompt: { ar: 'اختر الإجابة الصحيحة:', en: 'Choose the correct answer:' },
    text: 'Yesterday I ___ to the market.', options: ['go', 'goes', 'went', 'going'], answer: 2 },
  { id: 'v2', section: 'level', tier: 2, type: 'choice',
    prompt: { ar: 'اختر الإجابة الصحيحة:', en: 'Choose the correct answer:' },
    text: '— ___ you like tea?  — Yes, I do.', options: ['Are', 'Do', 'Is', 'Does'], answer: 1 },
  { id: 'v3', section: 'level', tier: 3, type: 'choice',
    prompt: { ar: 'اختر الإجابة الصحيحة:', en: 'Choose the correct answer:' },
    text: 'I have lived in Cairo ___ 2015.', options: ['for', 'since', 'from', 'at'], answer: 1 },
  { id: 'v4', section: 'level', tier: 3, type: 'choice',
    prompt: { ar: 'اختر الإجابة الصحيحة:', en: 'Choose the correct answer:' },
    text: 'If it rains tomorrow, we ___ at home.', options: ['stay', 'stayed', 'will stay', 'would stayed'], answer: 2 },
  { id: 'v5', section: 'level', tier: 3, type: 'choice',
    prompt: { ar: 'ما أقرب معنى لكلمة reliable؟', en: 'What is the closest meaning of “reliable”?' },
    text: 'She is a very reliable person.', options: ['يمكن الاعتماد عليه', 'خجول', 'سريع الغضب', 'مشهور'], answer: 0 },
];

export const TIER_COUNT = 4;
export const PASS_RATIO = 0.6;

/** Levels in order. A user who passes tiers 0..k-1 but not k gets LEVELS[k]. */
export const LEVELS = ['pre_a1', 'a1', 'a2', 'b1', 'b2'] as const;
export type Level = (typeof LEVELS)[number];

export function publicQuestions(): PublicQuestion[] {
  return QUESTIONS.map(({ answer: _answer, ...q }) => q);
}

/**
 * Grade answers. `answers` maps questionId -> option index (or null for "I don't know").
 * Returns level, score, and per-section / per-tier breakdowns.
 */
export function grade(answers: Record<string, number | null> = {}) {
  const sections = Object.fromEntries(SECTIONS.map((s) => [s.id, { correct: 0, total: 0 }])) as Record<SectionId, Score>;
  const tiers = Array.from({ length: TIER_COUNT }, () => ({ correct: 0, total: 0 }));
  let score = 0;
  for (const q of QUESTIONS) {
    const given = answers[q.id];
    const ok = typeof given === 'number' && Number.isInteger(given) && given === q.answer;
    sections[q.section].total++;
    tiers[q.tier].total++;
    if (ok) {
      score++;
      sections[q.section].correct++;
      tiers[q.tier].correct++;
    }
  }
  // Cumulative: a tier only counts as passed if all easier tiers are passed too.
  let passed = 0;
  for (const t of tiers) {
    if (t.total && t.correct / t.total >= PASS_RATIO) passed++;
    else break;
  }
  return { level: LEVELS[passed] as Level, score, maxScore: QUESTIONS.length, sections, tiers };
}
