/**
 * Learning roadmap from absolute beginner to fluent, confident speaking.
 * Each stage has a word bank used by the daily lesson (5 new words per lesson).
 */
const w = (en, ar) => ({ en, ar });

export const STAGES = [
  {
    id: 'foundations', cefr: 'Pre-A1', lessons: 20,
    title: { ar: 'الأساسيات: الحروف والأصوات', en: 'Foundations: Letters & Sounds' },
    description: {
      ar: 'تتعلم الحروف الإنجليزية وأصواتها، وأول ١٠٠ كلمة، وتحيات بسيطة.',
      en: 'Learn the English alphabet and its sounds, your first 100 words and simple greetings.',
    },
    skills: { ar: ['الأبجدية', 'النطق', 'التحيات', 'الأرقام ١–٢٠'], en: ['Alphabet', 'Pronunciation', 'Greetings', 'Numbers 1–20'] },
    words: [
      w('hello', 'مرحباً'), w('yes', 'نعم'), w('no', 'لا'), w('please', 'من فضلك'), w('thank you', 'شكراً'),
      w('sorry', 'آسف'), w('name', 'اسم'), w('I', 'أنا'), w('you', 'أنت'), w('good', 'جيد'),
      w('man', 'رجل'), w('woman', 'امرأة'), w('boy', 'ولد'), w('girl', 'بنت'), w('friend', 'صديق'),
      w('mother', 'أم'), w('father', 'أب'), w('water', 'ماء'), w('food', 'طعام'), w('house', 'بيت'),
      w('car', 'سيارة'), w('phone', 'هاتف'), w('one', 'واحد'), w('two', 'اثنان'), w('three', 'ثلاثة'),
      w('day', 'يوم'), w('night', 'ليل'), w('morning', 'صباح'), w('book', 'كتاب'), w('door', 'باب'),
    ],
  },
  {
    id: 'survival', cefr: 'A1', lessons: 30,
    title: { ar: 'إنجليزي النجاة اليومي', en: 'Survival English' },
    description: {
      ar: 'تعرّف بنفسك، وتسأل أسئلة بسيطة، وتتحدث عن العائلة والطعام والألوان.',
      en: 'Introduce yourself, ask simple questions and talk about family, food and colours.',
    },
    skills: { ar: ['التعريف بالنفس', 'فعل to be', 'الألوان', 'العائلة'], en: ['Introducing yourself', 'Verb “to be”', 'Colours', 'Family'] },
    words: [
      w('red', 'أحمر'), w('blue', 'أزرق'), w('green', 'أخضر'), w('black', 'أسود'), w('white', 'أبيض'),
      w('brother', 'أخ'), w('sister', 'أخت'), w('son', 'ابن'), w('daughter', 'ابنة'), w('family', 'عائلة'),
      w('bread', 'خبز'), w('rice', 'أرز'), w('chicken', 'دجاج'), w('tea', 'شاي'), w('coffee', 'قهوة'),
      w('big', 'كبير'), w('small', 'صغير'), w('hot', 'حار'), w('cold', 'بارد'), w('happy', 'سعيد'),
      w('where', 'أين'), w('what', 'ماذا'), w('who', 'مَن'), w('how', 'كيف'), w('when', 'متى'),
    ],
  },
  {
    id: 'everyday', cefr: 'A1+', lessons: 30,
    title: { ar: 'الحياة اليومية', en: 'Everyday Life' },
    description: {
      ar: 'تصف يومك وروتينك باستخدام المضارع البسيط، وتتكلم عن الوقت والأماكن.',
      en: 'Describe your day and routine with the present simple; talk about time and places.',
    },
    skills: { ar: ['المضارع البسيط', 'الروتين اليومي', 'الوقت', 'الأماكن'], en: ['Present simple', 'Daily routine', 'Telling time', 'Places'] },
    words: [
      w('wake up', 'يستيقظ'), w('eat', 'يأكل'), w('drink', 'يشرب'), w('work', 'يعمل'), w('study', 'يذاكر'),
      w('sleep', 'ينام'), w('go', 'يذهب'), w('come', 'يأتي'), w('read', 'يقرأ'), w('write', 'يكتب'),
      w('school', 'مدرسة'), w('office', 'مكتب'), w('market', 'سوق'), w('street', 'شارع'), w('hospital', 'مستشفى'),
      w('today', 'اليوم'), w('tomorrow', 'غداً'), w('always', 'دائماً'), w('never', 'أبداً'), w('often', 'غالباً'),
    ],
  },
  {
    id: 'conversations', cefr: 'A2', lessons: 40,
    title: { ar: 'محادثات حقيقية', en: 'Real Conversations' },
    description: {
      ar: 'تتحدث عن الماضي والمستقبل، وتتسوق، وتسافر، وتسأل عن الاتجاهات.',
      en: 'Talk about the past and future, go shopping, travel and ask for directions.',
    },
    skills: { ar: ['الماضي البسيط', 'المستقبل', 'التسوق', 'السفر'], en: ['Past simple', 'Future', 'Shopping', 'Travel'] },
    words: [
      w('yesterday', 'أمس'), w('last week', 'الأسبوع الماضي'), w('next year', 'العام القادم'), w('price', 'سعر'), w('cheap', 'رخيص'),
      w('expensive', 'غالي'), w('ticket', 'تذكرة'), w('airport', 'مطار'), w('turn left', 'انعطف يساراً'), w('turn right', 'انعطف يميناً'),
      w('straight', 'مستقيم'), w('visit', 'يزور'), w('buy', 'يشتري'), w('pay', 'يدفع'), w('travel', 'يسافر'),
    ],
  },
  {
    id: 'confident', cefr: 'B1', lessons: 40,
    title: { ar: 'التحدث بثقة', en: 'Confident Speaking' },
    description: {
      ar: 'تعبّر عن رأيك ومشاعرك، وتحكي قصصاً، وتتعامل مع مواقف العمل.',
      en: 'Express opinions and feelings, tell stories and handle work situations.',
    },
    skills: { ar: ['إبداء الرأي', 'سرد القصص', 'المشاعر', 'العمل'], en: ['Opinions', 'Storytelling', 'Feelings', 'Work'] },
    words: [
      w('I think', 'أعتقد'), w('in my opinion', 'في رأيي'), w('agree', 'يوافق'), w('disagree', 'يعارض'), w('because', 'لأن'),
      w('however', 'ومع ذلك'), w('nervous', 'متوتر'), w('excited', 'متحمس'), w('meeting', 'اجتماع'), w('deadline', 'موعد نهائي'),
      w('experience', 'خبرة'), w('improve', 'يحسّن'), w('decide', 'يقرر'), w('reliable', 'يُعتمد عليه'), w('suddenly', 'فجأة'),
    ],
  },
  {
    id: 'fluency', cefr: 'B2', lessons: 40,
    title: { ar: 'الطلاقة', en: 'Fluency' },
    description: {
      ar: 'تناقش موضوعات متنوعة بطلاقة، وتستخدم التعبيرات الشائعة، وتتحدث في مجالك المهني.',
      en: 'Discuss varied topics fluently, use common expressions and speak about your professional field.',
    },
    skills: { ar: ['النقاش', 'التعبيرات الاصطلاحية', 'العروض', 'المجال المهني'], en: ['Discussion', 'Idioms', 'Presentations', 'Your field'] },
    words: [
      w('on the other hand', 'من ناحية أخرى'), w('as far as I know', 'على حد علمي'), w('break the ice', 'يكسر الجليد'), w('get the hang of', 'يتقن الشيء'), w('point of view', 'وجهة نظر'),
      w('consequently', 'نتيجةً لذلك'), w('significant', 'مهم/ملحوظ'), w('negotiate', 'يتفاوض'), w('persuade', 'يقنع'), w('challenge', 'تحدٍّ'),
    ],
  },
];

export const LEVEL_TO_STAGE = { pre_a1: 0, a1: 1, a2: 3, b1: 4, b2: 5 };

export const LEVEL_INFO = {
  pre_a1: { cefr: 'Pre-A1', ar: 'مبتدئ تماماً', en: 'Absolute Beginner' },
  a1: { cefr: 'A1', ar: 'مبتدئ', en: 'Beginner' },
  a2: { cefr: 'A2', ar: 'ما قبل المتوسط', en: 'Elementary' },
  b1: { cefr: 'B1', ar: 'متوسط', en: 'Intermediate' },
  b2: { cefr: 'B2', ar: 'فوق المتوسط', en: 'Upper-Intermediate' },
};

export const WORDS_PER_LESSON = 5;

/** Daily plan split for the chosen study time (default 60 min). */
export function dailyPlan(minutes = 60) {
  const parts = [
    { key: 'review', ratio: 10 / 60, title: { ar: 'مراجعة كلمات الأمس', en: 'Review yesterday’s words' } },
    { key: 'vocab', ratio: 15 / 60, title: { ar: 'كلمات جديدة', en: 'New words' } },
    { key: 'listening', ratio: 15 / 60, title: { ar: 'استماع ونطق', en: 'Listening & pronunciation' } },
    { key: 'grammar', ratio: 10 / 60, title: { ar: 'قاعدة اليوم', en: 'Today’s grammar' } },
    { key: 'speaking', ratio: 10 / 60, title: { ar: 'تحدّث بصوت عالٍ', en: 'Speak out loud' } },
  ];
  return parts.map((p) => ({ key: p.key, title: p.title, minutes: Math.max(1, Math.round(p.ratio * minutes)) }));
}

export function totalLessons() {
  return STAGES.reduce((n, s) => n + s.lessons, 0);
}
