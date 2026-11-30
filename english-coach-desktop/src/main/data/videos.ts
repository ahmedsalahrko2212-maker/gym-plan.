/**
 * Video library (phase 4).
 *
 * Every clip is a real, freely licensed file on Wikimedia Commons (public domain US-government works, or CC BY-SA).
 * Playback URLs, posters, licences and authors live in videoSources.json — generated from the Commons API, not typed by hand.
 * English lines and timings come from each file's own subtitle track on Commons (TimedText), joined into whole
 * sentences for learning; Arabic translations, key words and questions were written for this app.
 *
 * Question convention: the FIRST option is the correct one; options are shuffled deterministically on load.
 */
import SOURCES_JSON from './videoSources.json';
import { seededShuffle } from './course';
import type { Bi, Cue, Keyword, VideoLevel } from '../../shared/videos';

interface Source { file: string; pageUrl: string; webm: string; mp4: string; poster: string; duration: number; width: number; height: number; license: string; licenseUrl: string; author: string }
const SOURCES = SOURCES_JSON as Record<string, Source>;
export interface VideoQuestion { prompt: Bi; options: string[]; answer: number; cue: number }
interface RawVideo { id: string; level: VideoLevel; topic: Bi; title: Bi; summary: Bi; cues: Cue[]; keywords: Keyword[]; questions: VideoQuestion[] }

export const LEVELS: { id: VideoLevel; cefr: string; title: Bi; description: Bi }[] = [
  { id: 'beginner', cefr: 'A1', title: { ar: 'مبتدئ', en: 'Beginner' },
    description: { ar: 'مقاطع قصيرة جداً بجمل بسيطة: «اسمي… هذا مكتبي… أحب…».', en: 'Very short clips with simple sentences: “My name is… This is my office… I like…”.' } },
  { id: 'elementary', cefr: 'A2', title: { ar: 'مبتدئ متقدم', en: 'Elementary' },
    description: { ar: 'تعريف بالنفس بجمل أطول، مع الماضي والهوايات والأسباب.', en: 'Longer introductions with the past, hobbies and reasons.' } },
  { id: 'intermediate', cefr: 'B1', title: { ar: 'متوسط', en: 'Intermediate' },
    description: { ar: 'محادثات حقيقية ووصف أماكن وأعمال بسرعة كلام طبيعية.', en: 'Real conversations and descriptions of places and jobs at natural speed.' } },
  { id: 'advanced', cefr: 'B2', title: { ar: 'متقدم', en: 'Advanced' },
    description: { ar: 'كلام سريع وعفوي، تعبيرات اصطلاحية ونكات ومراجع ثقافية.', en: 'Fast, spontaneous speech with idioms, jokes and cultural references.' } },
];

// ---------- helpers ----------
const p = (ar: string, en: string): Bi => ({ ar, en });
const c = (start: number, end: number, en: string, ar: string, who?: string): Cue => ({ start, end, en, ar, ...(who ? { who } : {}) });
const k = (en: string, ar: string, ipa?: string): Keyword => ({ en, ar, ...(ipa ? { ipa } : {}) });
function hash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** Question: first option is correct; `cue` = sentence index to replay. */
const q = (prompt: Bi, options: string[], cue: number): VideoQuestion => {
  const shuffled = seededShuffle(options, hash(options.join('|')));
  return { prompt, options: shuffled, answer: shuffled.indexOf(options[0]), cue };
};
const FOD_TOPIC = p('التعارف والعمل والهوايات', 'Introductions, work & hobbies');

const RAW: RawVideo[] = [
  // =========================== BEGINNER ===========================
  {
    id: 'sarah', level: 'beginner', topic: FOD_TOPIC,
    title: p('سارة: مدرّبة رواد الفضاء', 'Sarah: astronaut instructor'),
    summary: p('سارة تعرّف بنفسها وبعملها في ناسا وهوايتها المفضلة.', 'Sarah introduces herself, her job at NASA and her favourite hobby.'),
    cues: [
      c(1.0, 2.4, 'My name is Sarah.', 'اسمي سارة.'),
      c(2.4, 8.11, "I'm an astronaut instructor, and I teach crewmembers how to live and work onboard the International Space Station.", 'أنا مدرّبة رواد فضاء، وأعلّم أفراد الطاقم كيف يعيشون ويعملون على متن محطة الفضاء الدولية.'),
      c(8.61, 10.68, 'And this is my office.', 'وهذا مكتبي.'),
      c(11.81, 16.12, 'My favorite part of my job is helping people reach their goals.', 'أكثر ما أحبه في عملي هو مساعدة الناس على تحقيق أهدافهم.'),
      c(17.02, 19.85, "When I'm not at work, I like to sew.", 'عندما لا أكون في العمل، أحب الخياطة.'),
      c(20.15, 26.16, 'I like sewing because I can use my creativity to design something both beautiful and functional.', 'أحب الخياطة لأنني أستطيع استخدام إبداعي لتصميم شيء جميل ومفيد في الوقت نفسه.'),
      c(26.66, 28.46, "I'm an astronaut instructor.", 'أنا مدرّبة رواد فضاء.'),
      c(28.46, 34.33, "I'm a crafter, and I am NASA Flight Operations.", 'أحب الأشغال اليدوية، وأنا من فريق عمليات الطيران في ناسا.'),
    ],
    keywords: [k('name', 'اسم', '/neɪm/'), k('teach', 'يعلّم', '/tiːtʃ/'), k('work', 'يعمل / عمل', '/wɜːrk/'), k('office', 'مكتب', '/ˈɔːfɪs/'),
      k('favorite', 'المفضل', '/ˈfeɪvərɪt/'), k('job', 'وظيفة', '/dʒɑːb/'), k('like', 'يحب', '/laɪk/'), k('beautiful', 'جميل', '/ˈbjuːtɪfəl/')],
    questions: [
      q(p('ما اسمها؟', 'What is her name?'), ['Sarah', 'Emma', 'Jessi'], 0),
      q(p('ما عملها؟', 'What is her job?'), ['مدرّبة رواد فضاء', 'طبيبة', 'معلمة في مدرسة'], 1),
      q(p('ماذا تحب أن تفعل عندما لا تكون في العمل؟', 'What does she like to do when she is not at work?'), ['الخياطة', 'الرقص', 'السفر'], 4),
      q(p('أكمل: «And this is my ___.»', 'Complete: “And this is my ___.”'), ['office', 'house', 'car'], 2),
    ],
  },
  {
    id: 'pedro', level: 'beginner', topic: FOD_TOPIC,
    title: p('بيدرو: كل يوم مختلف', 'Pedro: every day is different'),
    summary: p('بيدرو مهندس حاسوب يتحدث عن يومه في العمل وعن هواية الغوص.', 'Pedro, a computer engineer, talks about his work days and scuba diving.'),
    cues: [
      c(0.63, 2.74, "My name is Pedro. I'm a computer engineer.", 'اسمي بيدرو. أنا مهندس حاسوب.'),
      c(3.0, 4.17, "I'm a flight controller.", 'أنا مراقب طيران (أتابع المهمات الفضائية من غرفة التحكم).'),
      c(4.17, 6.27, 'And this is my office.', 'وهذا مكتبي.'),
      c(6.27, 7.64, 'Every day is different.', 'كل يوم مختلف.'),
      c(7.64, 9.74, "I'm not constantly sitting down at my desk.", 'لا أجلس على مكتبي طوال الوقت.'),
      c(9.74, 11.64, "Some days I'm planning a mission.", 'في بعض الأيام أخطط لمهمة.'),
      c(11.64, 14.25, "Other days I'm working in the simulator.", 'وفي أيام أخرى أعمل في جهاز المحاكاة.'),
      c(14.28, 17.35, "Other days, I'm sitting console supporting real time.", 'وفي أيام أخرى أجلس أمام لوحة التحكم لأدعم المهمة لحظة بلحظة.'),
      c(17.38, 19.89, 'So every day is different and I love it.', 'إذن كل يوم مختلف، وأنا أحب ذلك.'),
      c(20.29, 25.82, 'The coolest thing about being a CRONUS flight controller is being able to control all the cameras on board the ISS (International Space Station).', 'أروع شيء في عملي كمراقب طيران في فريق CRONUS هو أنني أستطيع التحكم في كل الكاميرات على متن محطة الفضاء الدولية.'),
      c(26.73, 28.86, "When I'm not at work, I'm a scuba diver.", 'عندما لا أكون في العمل، أمارس الغوص.'),
      c(29.53, 35.8, 'My favorite part of scuba diving is being able to breathe underwater and interacting with all the animals that live down there.', 'أكثر ما أحبه في الغوص هو أنني أستطيع التنفس تحت الماء والتفاعل مع كل الحيوانات التي تعيش هناك.'),
      c(36.6, 37.84, "I'm a flight controller.", 'أنا مراقب طيران.'),
      c(38.07, 39.17, "I'm a scuba diver.", 'أنا غوّاص.'),
      c(39.17, 41.81, 'And I am NASA Flight Operations.', 'وأنا من فريق عمليات الطيران في ناسا.'),
    ],
    keywords: [k('engineer', 'مهندس', '/ˌendʒɪˈnɪr/'), k('office', 'مكتب', '/ˈɔːfɪs/'), k('every day', 'كل يوم', '/ˈevri deɪ/'), k('different', 'مختلف', '/ˈdɪfrənt/'),
      k('love', 'يحب جداً', '/lʌv/'), k('cameras', 'كاميرات', '/ˈkæmərəz/'), k('underwater', 'تحت الماء', '/ˌʌndərˈwɔːtər/'), k('animals', 'حيوانات', '/ˈænɪməlz/')],
    questions: [
      q(p('ما عمل بيدرو؟', "What is Pedro's job?"), ['مهندس حاسوب', 'طبيب', 'معلم'], 0),
      q(p('أكمل: «Every day is ___.»', 'Complete: “Every day is ___.”'), ['different', 'the same', 'boring'], 3),
      q(p('ما هوايته؟', 'What is his hobby?'), ['الغوص', 'ركوب الدراجات', 'الرقص'], 10),
      q(p('ماذا يستطيع أن يتحكم فيه في عمله؟', 'What can he control at work?'), ['كل الكاميرات على المحطة', 'الطائرات في المطار', 'السيارات في الشارع'], 9),
    ],
  },
  {
    id: 'abdul', level: 'beginner', topic: FOD_TOPIC,
    title: p('عبدُل: مهندس الروبوتات', 'Abdul: robotics flight controller'),
    summary: p('عبدُل مهندس طيران وفضاء، يحكي عن أيام عمله المختلفة وحبه لركوب الدراجات.', 'Abdul, an aerospace engineer, describes his varied work days and his love of cycling.'),
    cues: [
      c(0.67, 2.1, 'My name is Abdul.', 'اسمي عبدُل.'),
      c(2.1, 3.6, "I'm an aerospace engineer.", 'أنا مهندس طيران وفضاء.'),
      c(3.6, 6.11, "I'm a flight controller for the ROBO team for ISS (International Space Station).", 'أنا مراقب طيران في فريق الروبوتات (ROBO) لمحطة الفضاء الدولية.'),
      c(6.41, 8.88, 'And this is my office.', 'وهذا مكتبي.'),
      c(8.88, 10.54, 'Every day is different.', 'كل يوم مختلف.'),
      c(10.54, 14.11, 'We have days where I support real time robotics activities on the ISS.', 'هناك أيام أدعم فيها أنشطة الروبوتات على المحطة لحظة بلحظة.'),
      c(14.65, 16.78, "We have days where I'm in a SIM (Simulation).", 'وهناك أيام أكون فيها في المحاكاة.'),
      c(16.78, 19.92, 'We have days where I plan for missions by designing the procedures.', 'وهناك أيام أخطط فيها للمهمات بتصميم خطوات العمل.'),
      c(20.69, 29.9, 'My favorite thing about being a ROBO flight controller is being able to help with various ISS missions, from ranging from EVAs all the way to payload support.', 'أكثر ما أحبه في عملي هو أنني أستطيع المساعدة في مهمات كثيرة على المحطة، من السير في الفضاء إلى دعم الحمولات العلمية.'),
      c(31.13, 33.9, "When I'm not at work, I'm a cyclist.", 'عندما لا أكون في العمل، أركب الدراجة.'),
      c(33.9, 38.7, 'I like cycling because it helps in overall health, strength, and it keeps me in shape.', 'أحب ركوب الدراجات لأنه يساعد على الصحة العامة والقوة، ويحافظ على لياقتي.'),
      c(38.7, 40.47, "I'm a flight controller.", 'أنا مراقب طيران.'),
      c(40.47, 46.05, "I'm a cyclist, and I am NASA Flight Operations.", 'أنا راكب دراجات، وأنا من فريق عمليات الطيران في ناسا.'),
    ],
    keywords: [k('engineer', 'مهندس', '/ˌendʒɪˈnɪr/'), k('every day', 'كل يوم', '/ˈevri deɪ/'), k('different', 'مختلف', '/ˈdɪfrənt/'), k('plan', 'يخطط', '/plæn/'),
      k('help', 'يساعد', '/help/'), k('health', 'صحة', '/helθ/'), k('strength', 'قوة', '/streŋθ/'), k('in shape', 'لائق بدنياً', '/ɪn ʃeɪp/')],
    questions: [
      q(p('ما عمل عبدُل؟', "What is Abdul's job?"), ['مهندس طيران وفضاء', 'مهندس حاسوب', 'طبيب أسنان'], 1),
      q(p('ما هوايته؟', 'What is his hobby?'), ['ركوب الدراجات', 'الغوص', 'الملاكمة'], 9),
      q(p('لماذا يحب ركوب الدراجات؟', 'Why does he like cycling?'), ['لأنه مفيد للصحة واللياقة', 'لأنه سريع', 'لأن أصدقاءه يحبونه'], 10),
      q(p('أكمل: «Every day is ___.»', 'Complete: “Every day is ___.”'), ['different', 'easy', 'long'], 4),
    ],
  },

  // =========================== ELEMENTARY ===========================
  {
    id: 'emma', level: 'elementary', topic: FOD_TOPIC,
    title: p('إيما: الرقص والفضاء', 'Emma: dancing and space'),
    summary: p('إيما تدير عمليات السير في الفضاء، وفي وقت فراغها ترقص الرقص الأيرلندي.', 'Emma runs spacewalks — and in her free time she is an Irish dancer.'),
    cues: [
      c(0.43, 5.97, "My name is Emma, and I'm a flight controller and astronaut instructor conducting spacewalks on the International Space Station.", 'اسمي إيما، وأنا مراقبة طيران ومدرّبة رواد فضاء، أدير عمليات السير في الفضاء على محطة الفضاء الدولية.'),
      c(6.21, 8.78, 'And this is my office.', 'وهذا مكتبي.'),
      c(8.78, 14.48, "My favorite thing about my job is working with our international teams to upgrade and repair humanity's orbiting laboratory.", 'أكثر ما أحبه في عملي هو العمل مع فرقنا الدولية لتطوير وإصلاح المختبر الذي يدور حول الأرض لكل البشرية.'),
      c(15.31, 18.25, "When I'm not at work, I'm an Irish dancer and a mom of two.", 'عندما لا أكون في العمل، أرقص الرقص الأيرلندي، وأنا أمّ لطفلين.'),
      c(18.25, 20.89, "I like Irish dancing because it's a connection to the past.", 'أحب الرقص الأيرلندي لأنه صلة بالماضي.'),
      c(21.25, 25.43, 'We spend so much time at work thinking about the future, and dance is a great way to stay grounded.', 'نقضي وقتاً طويلاً في العمل نفكر في المستقبل، والرقص طريقة رائعة لأبقى متوازنة وقريبة من الواقع.'),
      c(26.29, 27.93, "I'm a flight controller.", 'أنا مراقبة طيران.'),
      c(27.93, 33.43, "I'm a dancer, and I am NASA Flight Operations.", 'أنا راقصة، وأنا من فريق عمليات الطيران في ناسا.'),
    ],
    keywords: [k('international', 'دولي', '/ˌɪntərˈnæʃənl/'), k('repair', 'يصلح', '/rɪˈper/'), k('mom', 'أم', '/mɑːm/'), k('past', 'الماضي', '/pæst/'),
      k('spend', 'يقضي (وقتاً)', '/spend/'), k('future', 'المستقبل', '/ˈfjuːtʃər/'), k('great', 'رائع', '/ɡreɪt/')],
    questions: [
      q(p('كم طفلاً لدى إيما؟', 'How many children does Emma have?'), ['2', '1', '3'], 3),
      q(p('لماذا تحب الرقص الأيرلندي؟', 'Why does she like Irish dancing?'), ['لأنه صلة بالماضي', 'لأنه سهل', 'لأن أطفالها يرقصون'], 4),
      q(p('ماذا يفعل فريقها مع المحطة؟', 'What does her team do with the station?'), ['يطوّرها ويصلحها', 'يبنيها من جديد', 'ينظفها فقط'], 2),
      q(p('أيّ واحدة من هذه ليست من أعمال إيما؟', 'Which of these is NOT one of Emma’s jobs?'), ['طبيبة', 'مراقبة طيران', 'مدرّبة رواد فضاء'], 0),
    ],
  },
  {
    id: 'jessi', level: 'elementary', topic: FOD_TOPIC,
    title: p('جيسي: حلم الطفولة', 'Jessi: a childhood dream'),
    summary: p('جيسي عرفت منذ عمر سبع سنوات أنها تريد أن تصبح مراقبة طيران.', 'Jessi knew at age seven that she wanted to be a flight controller.'),
    cues: [
      c(0.3, 3.0, "My name is Jessi. I'm an aerospace engineer.", 'اسمي جيسي. أنا مهندسة طيران وفضاء.'),
      c(3.3, 4.47, "I'm a flight controller.", 'أنا مراقبة طيران.'),
      c(4.47, 7.34, 'And we pilot the ISS (International Space Station) and Orion from MCC.', 'ونحن نقود محطة الفضاء الدولية ومركبة أوريون من مركز التحكم في المهمات.'),
      c(7.87, 10.91, 'And this is my office.', 'وهذا مكتبي.'),
      c(10.91, 15.78, 'When I was seven years old, I took a tour of Space Center Houston and knew I wanted to be a flight controller.', 'عندما كان عمري سبع سنوات، قمت بجولة في مركز هيوستن الفضائي، وعرفت أنني أريد أن أصبح مراقبة طيران.'),
      c(16.42, 20.79, 'A typical day at the office might include maneuvering the International Space Station.', 'اليوم العادي في المكتب قد يشمل توجيه محطة الفضاء الدولية وتحريكها.'),
      c(21.35, 28.33, "It's exciting to pilot Orion, since Orion is going to deliver the first person of color and the first woman to the surface of the moon.", 'من المثير قيادة أوريون، لأنها ستوصل أول شخص من ذوي البشرة الملونة وأول امرأة إلى سطح القمر.'),
      c(29.46, 31.6, "When I'm not at work, I'm a kickboxer.", 'عندما لا أكون في العمل، أمارس الكيك بوكسينغ.'),
      c(32.53, 36.47, "I love kickboxing because it's a great way to relieve stress and get fit.", 'أحب الكيك بوكسينغ لأنه طريقة رائعة للتخلص من التوتر واكتساب اللياقة.'),
      c(37.14, 38.6, "I'm a flight controller.", 'أنا مراقبة طيران.'),
      c(38.6, 39.97, "I'm a kickboxer.", 'أنا ملاكمة (كيك بوكسينغ).'),
      c(39.97, 42.58, 'And I am NASA Flight Operations.', 'وأنا من فريق عمليات الطيران في ناسا.'),
    ],
    keywords: [k('years old', 'عمره ... سنة', '/jɪrz oʊld/'), k('wanted', 'أراد', '/ˈwɑːntɪd/'), k('typical', 'عادي / نموذجي', '/ˈtɪpɪkl/'),
      k('exciting', 'مثير', '/ɪkˈsaɪtɪŋ/'), k('moon', 'القمر', '/muːn/'), k('stress', 'توتر', '/stres/'), k('get fit', 'يكتسب اللياقة', '/ɡet fɪt/')],
    questions: [
      q(p('كم كان عمر جيسي عندما زارت مركز هيوستن الفضائي؟', 'How old was Jessi when she visited Space Center Houston?'), ['7', '17', '10'], 4),
      q(p('ما هوايتها؟', 'What is her hobby?'), ['الكيك بوكسينغ', 'الرقص', 'الغوص'], 7),
      q(p('لماذا تحب هذه الرياضة؟', 'Why does she love this sport?'), ['تخفف التوتر وتحسن اللياقة', 'لأنها سهلة', 'لأنها تمارسها مع عائلتها'], 8),
      q(p('إلى أين ستوصل أوريون أول امرأة؟', 'Where will Orion take the first woman?'), ['سطح القمر', 'المريخ', 'محطة الفضاء'], 6),
    ],
  },
  {
    id: 'tu', level: 'elementary', topic: p('التعارف والسفر', 'Introductions & travel'),
    title: p('Tu: مسافر حول العالم', 'Tu: world traveler'),
    summary: p('Tu يعمل على برمجيات الطيران، ويحب السفر وتجربة ثقافات وأطعمة جديدة.', 'Tu works on flight software and loves travelling to try new cultures and food.'),
    cues: [
      c(0.13, 1.2, 'My name is Tu.', 'اسمي Tu.'),
      c(1.2, 6.97, "I'm a flight software integration engineer for the ISS and future Artemis campaigns.", 'عملي هو هندسة دمج برمجيات الطيران لمحطة الفضاء الدولية ولمهمات أرتميس المستقبلية.'),
      c(6.97, 9.44, 'And this is my office.', 'وهذا مكتبي.'),
      c(9.51, 16.68, 'My favorite part about my job is getting to work with leading edge tech demos that are being flown to and tested on the ISS', 'أكثر ما أحبه في عملي هو العمل على تجارب لأحدث التقنيات تُرسَل إلى المحطة وتُختبر هناك'),
      c(17.12, 20.39, 'with the purpose of future use in exploration missions.', 'بهدف استخدامها مستقبلاً في مهمات الاستكشاف.'),
      c(21.15, 24.59, "When I'm not at work, I love traveling with family and friends.", 'عندما لا أكون في العمل، أحب السفر مع العائلة والأصدقاء.'),
      c(25.02, 32.16, "I've been to 16 states and five countries, and I'm hoping to add one more to that list by traveling to Colombia this summer.", 'زرت 16 ولاية وخمس دول، وأتمنى أن أضيف دولة أخرى للقائمة بالسفر إلى كولومبيا هذا الصيف.'),
      c(32.93, 41.11, 'I like traveling because it allows me to experience different cultures, traditions and try amazing food, especially with my loved ones.', 'أحب السفر لأنه يتيح لي تجربة ثقافات وتقاليد مختلفة وتذوق طعام رائع، خاصة مع أحبائي.'),
      c(42.21, 44.18, 'I am a software integration engineer.', 'عملي هندسة دمج البرمجيات.'),
      c(44.18, 49.92, "I'm a world traveler, and I am NASA Flight Operations.", 'أنا مسافر حول العالم، وأنا من فريق عمليات الطيران في ناسا.'),
    ],
    keywords: [k('traveling', 'السفر', '/ˈtrævəlɪŋ/'), k('family', 'عائلة', '/ˈfæməli/'), k('friends', 'أصدقاء', '/frendz/'), k('countries', 'دول', '/ˈkʌntriz/'),
      k('summer', 'الصيف', '/ˈsʌmər/'), k('different', 'مختلف', '/ˈdɪfrənt/'), k('cultures', 'ثقافات', '/ˈkʌltʃərz/'), k('food', 'طعام', '/fuːd/')],
    questions: [
      q(p('كم دولة زارها Tu؟', 'How many countries has Tu visited?'), ['5', '16', '6'], 6),
      q(p('إلى أين سيسافر هذا الصيف؟', 'Where is Tu traveling this summer?'), ['كولومبيا', 'كندا', 'اليابان'], 6),
      q(p('مع مَن يحب أن يسافر؟', 'Who does Tu like to travel with?'), ['العائلة والأصدقاء', 'وحده', 'زملاء العمل'], 5),
      q(p('لماذا يحب السفر؟', 'Why does Tu like traveling?'), ['لتجربة ثقافات مختلفة وطعام رائع', 'لأنه رخيص', 'من أجل العمل'], 7),
    ],
  },

  // =========================== INTERMEDIATE ===========================
  {
    id: 'lester', level: 'intermediate', topic: p('محادثة حقيقية', 'Real conversation'),
    title: p('الرئيس يقابل رجلاً عمره 108 سنوات', 'The President meets a 108-year-old man'),
    summary: p('محادثة قصيرة ومرحة بين الرئيس أوباما وليستر تاونسند في البيت الأبيض.', 'A short, funny conversation between President Obama and Lester Townsend at the White House.'),
    cues: [
      c(8.54, 9.51, 'Hi, how are you, sir?', 'أهلاً، كيف حالك يا سيدي؟', 'The President'),
      c(9.51, 12.61, "Mr. President, this is Lester Townsend. He's 108 years old.", 'سيدي الرئيس، هذا ليستر تاونسند. عمره 108 سنوات.', 'Speaker'),
      c(12.61, 14.18, "No he's not! You're lying about your age!", 'لا، غير صحيح! أنت تكذب بشأن عمرك! (يمزح)', 'The President'),
      c(15.78, 20.49, "You're the grandson of a slave, shaking hands with the President of the United States.", 'أنت حفيد عبد، وتصافح رئيس الولايات المتحدة.', 'Lester Townsend'),
      c(20.49, 21.19, "That's something right there.", 'هذا شيء عظيم حقاً.', 'The President'),
      c(21.19, 23.62, "So, how come you look so good? What's your secret?", 'إذن، كيف تبدو بهذه الصحة الجيدة؟ ما سرّك؟', 'The President'),
      c(23.62, 24.49, "I haven't found it.", 'لم أجده بعد.', 'Lester Townsend'),
      c(24.49, 25.16, 'What are you eating?', 'ماذا تأكل؟', 'The President'),
      c(25.16, 26.63, 'Whatever they bring me.', 'أي شيء يحضرونه لي.', 'Lester Townsend'),
      c(28.73, 30.27, "I'd never thought I'd live to see this.", 'لم أتخيل أبداً أنني سأعيش لأرى هذا.', 'Lester Townsend'),
      c(30.26, 32.76, 'What an honor to see you here.', 'يا له من شرف أن أراك هنا.', 'The President'),
      c(32.77, 39.37, "I'm just going to try and make sure I look half as good as you when I'm 100, much less 108.", 'سأحاول فقط أن أبدو بنصف صحتك عندما أصل إلى 100، فما بالك بـ108.', 'The President'),
      c(39.37, 42.04, 'So nice to see you, sir. God bless you.', 'سعدت جداً برؤيتك يا سيدي. بارك الله فيك.', 'The President'),
    ],
    keywords: [k('how are you', 'كيف حالك', '/haʊ ɑːr juː/'), k('years old', 'عمره ... سنة', '/jɪrz oʊld/'), k('lying', 'يكذب', '/ˈlaɪɪŋ/'),
      k('secret', 'سر', '/ˈsiːkrət/'), k('eating', 'يأكل', '/ˈiːtɪŋ/'), k('honor', 'شرف', '/ˈɑːnər/'), k('nice to see you', 'سعيد برؤيتك', '/naɪs tə siː juː/')],
    questions: [
      q(p('كم عمر ليستر؟', 'How old is Lester?'), ['108', '100', '80'], 1),
      q(p('لماذا قال الرئيس: «You’re lying about your age»؟', 'Why does the President say “You’re lying about your age”?'), ['يمزح: ليستر يبدو أصغر من عمره', 'لأنه غاضب', 'لأنه لا يصدق الأوراق'], 2),
      q(p('ماذا يأكل ليستر حسب كلامه؟', 'What does Lester say he eats?'), ['أي شيء يحضرونه له', 'الخضار فقط', 'طعاماً خاصاً'], 8),
      q(p('ماذا يتمنى الرئيس؟', 'What does the President hope?'), ['أن يبدو بنصف صحة ليستر عندما يصل إلى 100', 'أن يعيش 200 سنة', 'أن يعرف سر ليستر اليوم'], 11),
    ],
  },
  {
    id: 'marcus', level: 'intermediate', topic: p('العمل والطائرات', 'Work & aircraft'),
    title: p('ماركوس: الطائرات العلمية', 'Marcus: science aircraft'),
    summary: p('ماركوس مهندس ميكانيكي يشرح طائرات ناسا وكيف يركّب أجهزة العلماء عليها.', 'Marcus, a mechanical engineer, explains NASA’s aircraft and how he puts scientists’ instruments on them.'),
    cues: [
      c(0.63, 2.17, 'My name is Marcus.', 'اسمي ماركوس.'),
      c(2.17, 3.74, "I'm a mechanical engineer.", 'أنا مهندس ميكانيكي.'),
      c(3.74, 5.07, "I'm a payload integrator.", 'أنا مسؤول عن دمج الحمولات (تركيب الأجهزة العلمية على الطائرات).'),
      c(5.07, 7.04, 'And this is my office.', 'وهذا مكتبي.'),
      c(7.04, 14.81, 'Ellington Field is home to JSC AOD (Aircraft Operations Division) aircraft, such as the T-38 trainer jets, which are used for aircraft training.', 'مطار إلينغتون هو مقر طائرات قسم عمليات الطائرات في مركز جونسون للفضاء، مثل طائرات التدريب النفاثة T-38 التي تُستخدم للتدريب على الطيران.'),
      c(14.81, 17.78, 'The Super Guppy that can fly large payloads.', 'وطائرة «سوبر غابي» التي تستطيع حمل حمولات كبيرة.'),
      c(17.88, 24.02, 'The WB-57 that can track capsules coming in, as well as conducting other science operations.', 'وطائرة WB-57 التي تستطيع تتبّع الكبسولات العائدة، إلى جانب عمليات علمية أخرى.'),
      c(24.62, 28.66, 'And the Gulfstreams, which ferry astronauts as well as conducting science.', 'وطائرات «غلف ستريم» التي تنقل رواد الفضاء وتُجري أبحاثاً علمية أيضاً.'),
      c(29.03, 32.9, 'I work with the Gulfstreams, specifically the G3 and the G5.', 'أعمل مع طائرات غلف ستريم، وتحديداً G3 وG5.'),
      c(32.9, 38.37, 'I work with scientists to put their instruments on our planes so we can fly them.', 'أعمل مع العلماء لتركيب أجهزتهم على طائراتنا حتى نطير بها.'),
      c(38.74, 41.27, "When I'm not at work, I'm a rock climber.", 'عندما لا أكون في العمل، أمارس تسلق الصخور.'),
      c(41.27, 45.08, "What I love about rock climbing is it's exercise, but it also makes you think.", 'ما أحبه في تسلق الصخور أنه رياضة، لكنه أيضاً يجعلك تفكر.'),
      c(46.01, 47.48, 'I fell in love with it.', 'لقد وقعت في حبه.'),
      c(47.48, 49.02, "I'm a payload integrator.", 'أنا مسؤول دمج حمولات.'),
      c(49.02, 50.32, "I'm a rock climber.", 'أنا متسلق صخور.'),
      c(50.32, 53.02, 'And I am NASA Flight Operations.', 'وأنا من فريق عمليات الطيران في ناسا.'),
    ],
    keywords: [k('engineer', 'مهندس', '/ˌendʒɪˈnɪr/'), k('training', 'تدريب', '/ˈtreɪnɪŋ/'), k('large', 'كبير', '/lɑːrdʒ/'), k('scientists', 'علماء', '/ˈsaɪəntɪsts/'),
      k('instruments', 'أجهزة / أدوات', '/ˈɪnstrəmənts/'), k('planes', 'طائرات', '/pleɪnz/'), k('exercise', 'تمرين / رياضة', '/ˈeksərsaɪz/'), k('fell in love', 'وقع في الحب', '/fel ɪn lʌv/')],
    questions: [
      q(p('مع مَن يعمل ماركوس لتركيب الأجهزة؟', 'Who does Marcus work with to install instruments?'), ['العلماء', 'الأطباء', 'الطلاب'], 9),
      q(p('مع أي طائرات يعمل؟', 'Which aircraft does he work with?'), ['غلف ستريم G3 وG5', 'T-38', 'سوبر غابي'], 8),
      q(p('فيمَ تُستخدم طائرات T-38؟', 'What are the T-38 jets used for?'), ['التدريب على الطيران', 'نقل الحمولات الكبيرة', 'تتبّع الكبسولات'], 4),
      q(p('لماذا يحب تسلق الصخور؟', 'Why does he love rock climbing?'), ['لأنه رياضة ويجعلك تفكر', 'لأنه سهل', 'لأنه يمارسه مع زملائه'], 11),
    ],
  },
  {
    id: 'fish-market', level: 'intermediate', topic: p('الأماكن والتسوق', 'Places & shopping'),
    title: p('جولة في سوق السمك', 'A tour of a fish market'),
    summary: p('جولة قصيرة في سوق ساسيبو للأسماك في اليابان مع جندي من البحرية الأمريكية.', 'A short tour of the Sasebo fish market in Japan with a U.S. Navy sailor.'),
    cues: [
      c(10.23, 14.45, 'Good morning, everybody. I am Petty Officer Grant Gorzakowski,', 'صباح الخير جميعاً. أنا ضابط الصف غرانت غورزاكوفسكي،'),
      c(14.45, 20.3, 'and today I am here at the Sasebo Fish Market, where they export fish all across Japan, including Osaka and Tokyo.', 'واليوم أنا هنا في سوق ساسيبو للأسماك، حيث يصدّرون الأسماك إلى كل أنحاء اليابان، ومنها أوساكا وطوكيو.'),
      c(19.9, 22.67, "Come along with me and we'll check it out.", 'تعالوا معي لنلقي نظرة.'),
      c(23.04, 31.0, 'Nagasaki Prefecture is the 2nd largest fish catcher in Japan, with over 300 types of fish caught, it is a fish town.', 'محافظة ناغاساكي هي ثاني أكبر منطقة لصيد الأسماك في اليابان، ويُصطاد فيها أكثر من 300 نوع من الأسماك؛ إنها مدينة أسماك.'),
      c(30.5, 36.0, 'Walking around, they have display tanks of multiple fish.', 'أثناء التجول، توجد أحواض عرض لأنواع كثيرة من الأسماك.'),
      c(36.0, 41.9, 'There are multiple fish merchants as well as restaurants that you can check out.', 'وهناك تجار أسماك كثيرون، ومطاعم يمكنك زيارتها.'),
      c(42.73, 45.12, 'Here is one of the local fish merchants.', 'هذا واحد من تجار الأسماك المحليين.'),
      c(46.26, 53.93, 'They also have a museum and a fish auction that normally starts early in the morning.', 'ولديهم أيضاً متحف ومزاد للأسماك يبدأ عادةً في الصباح الباكر.'),
    ],
    keywords: [k('good morning', 'صباح الخير', '/ɡʊd ˈmɔːrnɪŋ/'), k('today', 'اليوم', '/təˈdeɪ/'), k('fish', 'سمك', '/fɪʃ/'), k('market', 'سوق', '/ˈmɑːrkɪt/'),
      k('types', 'أنواع', '/taɪps/'), k('restaurants', 'مطاعم', '/ˈrestərɑːnts/'), k('museum', 'متحف', '/mjuˈziːəm/'), k('early in the morning', 'في الصباح الباكر', '/ˈɜːrli ɪn ðə ˈmɔːrnɪŋ/')],
    questions: [
      q(p('أين يقف المتحدث؟', 'Where is the speaker?'), ['في سوق للأسماك', 'في مطعم', 'في متحف'], 1),
      q(p('كم نوعاً من الأسماك يُصطاد في ناغاساكي؟', 'How many types of fish are caught in Nagasaki?'), ['أكثر من 300', '30', 'أكثر من 3000'], 3),
      q(p('ماذا يوجد أيضاً في السوق؟', 'What else is there at the market?'), ['متحف ومزاد للأسماك', 'حديقة حيوانات', 'شاطئ للسباحة'], 7),
      q(p('متى يبدأ مزاد الأسماك عادةً؟', 'When does the fish auction usually start?'), ['في الصباح الباكر', 'في المساء', 'عند الظهر'], 7),
    ],
  },

  // =========================== ADVANCED ===========================
  {
    id: 'astronauts', level: 'advanced', topic: p('آراء ومشاعر', 'Opinions & feelings'),
    title: p('رواد الفضاء الجدد يتحدثون', 'Meet America’s new astronauts'),
    summary: p('رواد فضاء جدد يجيبون بسرعة وبمرح: ماذا سيأكلون؟ كيف يشعرون؟ ماذا سيأخذون معهم؟', 'New astronauts answer quick, funny questions: what will they eat, how do they feel, what will they take?'),
    cues: [
      c(4.92, 15.02, 'Earth. Earth! Earth. Mars. Earth. Mars... Earth? Mars!', 'الأرض. الأرض! الأرض. المريخ. الأرض. المريخ... الأرض؟ المريخ!'),
      c(17.88, 22.92, "When I was on my submarine, I always missed fruit, so I'm hoping there's freeze-dried tomatoes.", 'عندما كنت في غواصتي، كنت أشتاق دائماً للفاكهة، لذا أتمنى أن تكون هناك طماطم مجففة بالتجميد.'),
      c(23.56, 27.18, "So I'm not familiar with the space menu yet, but I'm going to go with steak.", 'لست أعرف قائمة طعام الفضاء بعد، لكنني سأختار شريحة لحم (ستيك).'),
      c(27.98, 29.72, 'The ISS espresso.', 'الإسبريسو في محطة الفضاء الدولية.'),
      c(30.96, 32.18, "I'm curious if there's pizza.", 'أتساءل إن كانت هناك بيتزا.'),
      c(33.44, 36.32, 'Pierogies. Espresso.', 'البيروغي (فطائر بولندية). إسبريسو.'),
      c(41.98, 43.58, 'I think it will be an absolute blast.', 'أعتقد أنها ستكون تجربة ممتعة للغاية.'),
      c(43.82, 45.9, 'I think, I think I could get used to it.', 'أعتقد... أعتقد أنني قد أعتاد عليها.'),
      c(46.12, 47.94, "I think I'll be sick as a dog.", 'أعتقد أنني سأمرض بشدة.'),
      c(48.6, 50.24, "I think it'll be a lot of fun.", 'أعتقد أنها ستكون ممتعة جداً.'),
      c(50.84, 52.69, "I'll puke, but get used to it.", 'سأتقيأ، لكنني سأعتاد عليها.'),
      c(52.69, 55.84, "I'm not sure, but it looks like a lot of fun, so I can't wait.", 'لست متأكداً، لكنها تبدو ممتعة جداً، لذا لا أطيق الانتظار.'),
      c(60.41, 63.66, "I'll probably be a little nervous, and incredibly excited.", 'غالباً سأكون متوتراً قليلاً، ومتحمساً جداً.'),
      c(63.97, 66.2, 'Excited, and maybe a little bit nervous.', 'متحمس، وربما متوتر قليلاً.'),
      c(66.68, 68.86, 'Pretty excited; need lots of bathroom breaks.', 'متحمس جداً؛ وسأحتاج إلى الذهاب إلى الحمام كثيراً.'),
      c(69.16, 71.22, 'I just have to pack enough stuff to take with me.', 'فقط عليّ أن أحزم أشياء كافية لآخذها معي.'),
      c(71.84, 74.74, "I mean, isn't that why we signed up? I'm stoked about it.", 'أعني، أليس هذا سبب تسجيلنا؟ أنا متحمس جداً لذلك.'),
      c(75.58, 76.64, 'Sign me up.', 'سجّلوني!'),
      c(83.06, 85.76, "I live in Boston, so I'm used to small spaces.", 'أعيش في بوسطن، لذا أنا معتاد على الأماكن الصغيرة.'),
      c(86.44, 87.64, 'Good self-hygiene.', 'نظافة شخصية جيدة.'),
      c(88.16, 92.32, "When I sleep, I cuddle up, so I don't take up that much room.", 'عندما أنام أتكوّر، لذا لا آخذ مساحة كبيرة.'),
      c(92.32, 94.52, "I think is probably... and I'm pretty easy-going.", 'أعتقد أن... وأنا شخص سهل التعامل.'),
      c(95.54, 97.18, 'I am understanding.', 'أنا شخص متفهّم.'),
      c(97.62, 102.02, "I think I'm a lot like a kindergartener; I generally get along well with others.", 'أعتقد أنني أشبه طفلاً في الروضة؛ أتفاهم عادةً بشكل جيد مع الآخرين.'),
      c(102.9, 104.04, 'I pack light.', 'أحمل أمتعة خفيفة.'),
      c(108.98, 111.7, 'Pictures of friends and family. A picture of my family.', 'صور الأصدقاء والعائلة. صورة لعائلتي.'),
      c(112.26, 113.58, 'Ooh, a lot of music.', 'أوه، الكثير من الموسيقى.'),
      c(114.62, 116.92, 'Some plants and a lot of art supplies.', 'بعض النباتات والكثير من أدوات الرسم.'),
      c(117.66, 118.5, 'Skis.', 'زلاجات.'),
      c(119.32, 121.76, 'Matt Damon, and extra ketchup.', 'مات ديمون، وكاتشب إضافي! (مزحة عن فيلم «The Martian»)'),
    ],
    keywords: [k('missed', 'اشتاق إلى', '/mɪst/'), k('curious', 'فضولي / أتساءل', '/ˈkjʊriəs/'), k('absolute blast', 'تجربة ممتعة جداً (عامية)', '/ˈæbsəluːt blæst/'),
      k('get used to', 'يعتاد على', '/ɡet juːst tə/'), k('sick as a dog', 'مريض جداً (تعبير)', '/sɪk æz ə dɔːɡ/'), k('nervous', 'متوتر', '/ˈnɜːrvəs/'),
      k('excited', 'متحمس', '/ɪkˈsaɪtɪd/'), k('stoked', 'متحمس جداً (عامية)', '/stoʊkt/'), k('easy-going', 'سهل التعامل', '/ˌiːzi ˈɡoʊɪŋ/'), k('pack light', 'يحمل أمتعة خفيفة', '/pæk laɪt/')],
    questions: [
      q(p('إلامَ كان يشتاق رائد الفضاء عندما كان في الغواصة؟', 'What did the astronaut miss on the submarine?'), ['الفاكهة', 'القهوة', 'عائلته'], 1),
      q(p('ما معنى «sick as a dog»؟', 'What does “sick as a dog” mean?'), ['مريض جداً', 'يحب الكلاب', 'جائع جداً'], 8),
      q(p('كيف يشعر أغلبهم تجاه الذهاب إلى الفضاء؟', 'How do most of them feel about going to space?'), ['متحمسون ومتوترون قليلاً', 'خائفون ولا يريدون الذهاب', 'غير مهتمين'], 12),
      q(p('لماذا الشخص الذي يعيش في بوسطن معتاد على الأماكن الصغيرة؟', 'Why is the person from Boston used to small spaces?'), ['لأنه يعيش في بوسطن', 'لأنه عمل في غواصة', 'لأنه ينام كثيراً'], 18),
    ],
  },
  {
    id: 'evan-amos', level: 'advanced', topic: p('العمل والتقنية', 'Work & technology'),
    title: p('إيفان آموس و«تأثير ويكيبيديا»', 'Evan Amos and the Wikipedia effect'),
    summary: p('مصوّر يشرح كيف أصبحت صوره لأجهزة الألعاب هي الصور التي يستخدمها العالم كله.', 'A photographer explains how his photos of game consoles became the pictures the whole world uses.'),
    cues: [
      c(7.98, 8.86, "I'm Evan Amos.", 'أنا إيفان آموس.'),
      c(8.86, 10.05, "I'm a photographer.", 'أنا مصوّر.'),
      c(10.05, 11.74, 'I live in Brooklyn.', 'أعيش في بروكلين.'),
      c(11.74, 16.02, 'And I take a whole bunch of pictures of stuff that I put on Wikipedia.', 'وألتقط الكثير من الصور لأشياء أضعها على ويكيبيديا.'),
      c(19.65, 21.64, 'It really all started with video games.', 'كل شيء بدأ فعلاً مع ألعاب الفيديو.'),
      c(24.7, 30.26, 'I was taking photos of video game consoles and putting them on Wikipedia.', 'كنت ألتقط صوراً لأجهزة ألعاب الفيديو وأضعها على ويكيبيديا.'),
      c(30.26, 36.2, "And I had reached a wall at some point, where I couldn't get any more consoles,", 'وفي مرحلة ما وصلت إلى طريق مسدود، ولم أعد أستطيع الحصول على المزيد من الأجهزة،'),
      c(36.2, 40.33, "because really, they're physical objects and you kind of have to have them.", 'لأنها في الحقيقة أشياء مادية، ويجب أن تمتلكها.'),
      c(42.01, 49.26, "So I put this Kickstarter together, and I just made it very clear in the Kickstarter: 'I just want money to buy these consoles, so I can take photos.'", 'لذلك أطلقت حملة تمويل على Kickstarter، وأوضحت فيها تماماً: «أريد المال فقط لشراء هذه الأجهزة حتى أصوّرها».'),
      c(49.26, 51.4, 'I need the consoles to take photos.', 'أحتاج الأجهزة لألتقط الصور.'),
      c(51.4, 54.16, 'I ended up with $17,000 in the end.', 'وفي النهاية حصلت على 17,000 دولار.'),
      c(56.21, 61.9, 'And that pretty much just all went right to buying stuff.', 'وذهب كل ذلك تقريباً مباشرة إلى شراء الأشياء.'),
      c(61.9, 66.85, 'One of the things that I thought would be a big sell for people to see the value of this', 'من الأشياء التي ظننت أنها ستقنع الناس بقيمة هذا العمل'),
      c(66.85, 71.4, 'is the fact that the pictures that I had put up already had gotten so much reuse.', 'أن الصور التي نشرتها كانت قد أُعيد استخدامها كثيراً بالفعل.'),
      c(73.64, 82.8, 'Literally within the span of just one or two years, a lot of those pictures were becoming the default pictures for that item.', 'حرفياً خلال سنة أو سنتين فقط، أصبحت كثير من تلك الصور هي الصور الأساسية لتلك الأجهزة.'),
      c(82.8, 89.33, "If someone does a YouTube video about the Super Nintendo, they're going to show my picture when they're talking about it.", 'إذا صنع أحد فيديو على يوتيوب عن جهاز «سوبر نينتندو»، فسيعرض صورتي عندما يتحدث عنه.'),
      c(89.33, 94.78, 'And so the whole Wikipedia effect is that you take these photos and you put them on the pages,', 'إذن «تأثير ويكيبيديا» هو أنك تلتقط هذه الصور وتضعها على الصفحات،'),
      c(94.78, 99.68, 'and they almost become the default photos for those items over time.', 'فتصبح مع الوقت تقريباً الصور الأساسية لتلك الأشياء.'),
      c(101.23, 107.47, 'So you think about what kind of impact that can have over the history of something.', 'فكّر إذن في الأثر الذي يمكن أن يحدثه ذلك على تاريخ شيء ما.'),
    ],
    keywords: [k('photographer', 'مصوّر', '/fəˈtɑːɡrəfər/'), k('pictures', 'صور', '/ˈpɪktʃərz/'), k('video games', 'ألعاب الفيديو', '/ˈvɪdioʊ ɡeɪmz/'),
      k('physical', 'مادي / ملموس', '/ˈfɪzɪkl/'), k('money', 'مال', '/ˈmʌni/'), k('value', 'قيمة', '/ˈvæljuː/'), k('default', 'افتراضي / أساسي', '/dɪˈfɔːlt/'), k('impact', 'أثر', '/ˈɪmpækt/')],
    questions: [
      q(p('ما عمل إيفان؟', "What is Evan's job?"), ['مصوّر', 'مبرمج ألعاب', 'صحفي'], 1),
      q(p('أين يعيش؟', 'Where does he live?'), ['بروكلين', 'بوسطن', 'لندن'], 2),
      q(p('كم جمع من المال في حملة Kickstarter؟', 'How much money did he raise on Kickstarter?'), ['17,000 دولار', '7,000 دولار', '70,000 دولار'], 10),
      q(p('ما هو «تأثير ويكيبيديا» حسب كلامه؟', 'What is the “Wikipedia effect”, according to him?'), ['تصبح صوره الصور الأساسية لتلك الأشياء مع الوقت', 'تزداد زيارات صفحته', 'يتعلم الناس التصوير'], 17),
    ],
  },
  {
    id: 'halloween', level: 'advanced', topic: p('مناسبات وثقافة', 'Holidays & culture'),
    title: p('الهالوين في البيت الأبيض', 'Halloween at the White House'),
    summary: p('الرئيس أوباما يستقبل الأطفال بأزيائهم في الهالوين: كلام سريع وعفوي ومليء بالمزاح.', 'President Obama greets children in costumes on Halloween: fast, spontaneous and full of jokes.'),
    cues: [
      c(0.1, 4.47, "Happy Halloween! Hey, Prince. What's going on, man?", 'هالوين سعيد! مرحباً يا «برنس». ما الأخبار يا رجل؟', 'The President'),
      c(4.47, 9.58, '(singing) Purple rain. Purple rain.', '(يغني) «Purple rain» — أغنية شهيرة للمغني برنس.', 'The President'),
      c(15.65, 17.75, 'How you doing?', 'كيف حالك؟', 'The President'),
      c(17.75, 21.82, "Superman, you've got to give me a high five!", 'يا سوبرمان، يجب أن تضرب كفّك بكفّي!', 'The President'),
      c(21.82, 22.82, "That's POTUS!", 'هذا هو الرئيس!', 'Child'),
      c(22.82, 25.76, 'You look so powerful. High five.', 'تبدو قوياً جداً. اضرب كفّي.', 'The President'),
      c(25.76, 32.3, 'You are so strong! You knocked me over!', 'أنت قوي جداً! لقد أسقطتني!', 'The President'),
      c(32.3, 36.2, 'Hey, how you doing, fireman? Good to see you. How are you?', 'أهلاً، كيف حالك يا رجل الإطفاء؟ سعيد برؤيتك. كيف حالك؟', 'The President'),
      c(36.2, 39.37, 'Happy Halloween, Ghostbuster. Look at this, Jimmy Fallon.', 'هالوين سعيد يا صائد الأشباح. انظروا إلى هذا، جيمي فالون.', 'The President'),
      c(39.37, 42.21, "You're the bride of Frankenstein? That's what I thought!", 'أنتِ عروس فرانكنشتاين؟ هذا ما ظننته!', 'The President'),
      c(42.21, 45.85, "You've been lifting weights, haven't you? You look so big!", 'لقد كنت ترفع الأثقال، أليس كذلك؟ تبدو ضخماً جداً!', 'The President'),
      c(45.85, 48.18, "And he's got his hair like Superman.", 'وشعره مثل سوبرمان.', 'Woman'),
      c(48.18, 51.58, "He's got Superman's hair!", 'لديه شعر سوبرمان!', 'The President'),
      c(51.58, 56.95, "Air Force One! Hey, Michelle. That's a good one right there.", 'الطائرة الرئاسية! مرحباً ميشيل. هذا زيّ رائع فعلاً.', 'The President'),
      c(56.95, 62.76, "Michelle, lame duck! That's really good. This is one of the better ones. There's a lame duck.", 'ميشيل، «بطة عرجاء»! هذا جميل جداً. هذا من أفضلها. ها هي البطة العرجاء. (مزحة: «البطة العرجاء» وصف للرئيس في آخر ولايته)', 'The President & Mrs. Obama'),
      c(62.76, 67.06, 'These look like a couple of Obamas right here. Here you go.', 'هؤلاء يشبهون عائلة أوباما صغيرة. تفضلوا.', 'The President'),
      c(67.06, 72.5, "Just get your candy, that's the main thing. See you, buddy!", 'فقط خذ حلواك، هذا هو المهم. أراك يا صديقي!', 'The President'),
      c(74.44, 76.98, "I'm doing my thing.", 'أنا أقوم بحركتي الخاصة.', 'Child'),
      c(76.98, 78.14, 'I was flexing.', 'كنت أستعرض عضلاتي.', 'The President'),
      c(78.14, 79.38, 'Happy Halloween.', 'هالوين سعيد.', 'Mrs. Obama'),
      c(79.38, 82.01, "That's POTUS! I know, that was POTUS.", 'هذا هو الرئيس! أعرف، كان ذلك الرئيس.', 'Children'),
    ],
    keywords: [k('Happy Halloween', 'هالوين سعيد', '/ˈhæpi ˌhæloʊˈiːn/'), k('high five', 'ضربة كف بكف (تحية)', '/haɪ faɪv/'), k('POTUS', 'رئيس الولايات المتحدة (اختصار)', '/ˈpoʊtəs/'),
      k('powerful', 'قوي', '/ˈpaʊərfl/'), k('strong', 'قوي', '/strɔːŋ/'), k('lifting weights', 'رفع الأثقال', '/ˈlɪftɪŋ weɪts/'), k('lame duck', 'بطة عرجاء: رئيس في آخر ولايته', '/leɪm dʌk/'), k('candy', 'حلوى', '/ˈkændi/')],
    questions: [
      q(p('ما معنى «POTUS»؟', 'What does “POTUS” mean?'), ['رئيس الولايات المتحدة', 'شرطي', 'بطل خارق'], 4),
      q(p('ماذا طلب الرئيس من الطفل «سوبرمان»؟', 'What did the President ask “Superman” for?'), ['ضربة كف (high five)', 'صورة', 'حلوى'], 3),
      q(p('ماذا قال الرئيس للطفل الذي أسقطه؟', 'What did the President say to the boy who knocked him over?'), ['أنت قوي جداً!', 'أنت سريع جداً!', 'أنت ذكي جداً!'], 6),
      q(p('حسب الرئيس، ما «الشيء الأهم» للأطفال؟', 'According to the President, what is “the main thing” for the kids?'), ['أن يأخذوا الحلوى', 'أن يلبسوا زياً جميلاً', 'أن يقابلوا الرئيس'], 16),
    ],
  },
];

export const VIDEOS = RAW.map((v) => {
  const s = SOURCES[v.id];
  if (!s) throw new Error(`missing source for video ${v.id}`);
  return {
    ...v,
    duration: s.duration,
    media: { webm: s.webm, mp4: s.mp4, poster: s.poster, width: s.width, height: s.height },
    source: { title: s.file.replace(/^File:/, ''), pageUrl: s.pageUrl, license: s.license, licenseUrl: s.licenseUrl, author: s.author },
  };
});
