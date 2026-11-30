/**
 * Starter course — the first 7 daily lessons for an absolute beginner (Arabic speaker).
 * Each day has six activities: listening, vocabulary, video, conversation, review, quiz.
 *
 * Authoring convention: in every multiple-choice list the FIRST option is the correct one.
 * Options are shuffled deterministically when the module loads (see `mc`).
 */

import type { ActivityDef, Bi, Day, Mcq, PublicDay, ReviewItem, Word } from '../../shared/course';

// ---------- helpers ----------
function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Deterministic shuffle so the correct answer is not always first, but stays stable between requests. */
export function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let s = seed || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/** Multiple choice: first option is correct. Returns { options, answer }. */
function mc(options: string[], salt = ''): Mcq {
  const correct = options[0];
  const shuffled = seededShuffle(options, hash(options.join('|') + salt));
  return { options: shuffled, answer: shuffled.indexOf(correct) };
}
const p = (ar: string, en: string): Bi => ({ ar, en });
const line = (who: string, en: string, ar: string) => ({ who, en, ar });
const word = (en: string, ar: string, say: string, example: string, exampleAr: string): Word => ({ en, ar, say, example, exampleAr });
const choice = (prompt: Bi, text: string | null, options: string[]) => ({ type: 'choice' as const, prompt, text, ...mc(options, text || prompt.en) });
const listen = (prompt: Bi, audio: string, options: string[]) => ({ type: 'listen' as const, prompt, audio, ...mc(options, audio) });
const turn = (coach: string, coachAr: string, reply: string, replyAr: string, accept: string[]) => ({ coach, coachAr, reply, replyAr, accept });
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty',
  'sixty', 'seventy', 'eighty', 'ninety', 'hundred', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Activity order and length in minutes — 60 minutes in total. */
export const ACTIVITIES: ActivityDef[] = [
  { key: 'listening', minutes: 10, title: p('الاستماع', 'Listening'), icon: 'headphones' },
  { key: 'vocabulary', minutes: 10, title: p('تعلم الكلمات', 'Vocabulary'), icon: 'book' },
  { key: 'video', minutes: 10, title: p('الفيديو والترجمة', 'Video & translation'), icon: 'video' },
  { key: 'conversation', minutes: 20, title: p('المحادثة', 'Conversation'), icon: 'chat' },
  { key: 'review', minutes: 5, title: p('المراجعة', 'Review'), icon: 'refresh' },
  { key: 'quiz', minutes: 5, title: p('الاختبار', 'Quiz'), icon: 'check' },
];

// ======================================================================
const DAYS: Day[] = [
  // ------------------------------------------------------------ Day 1
  {
    day: 1,
    title: p('التحيات', 'Greetings'),
    goal: p('تلقي التحية وترد عليها في الصباح والمساء، وتسأل «كيف حالك؟».', 'Greet people morning and evening and ask “How are you?”.'),
    grammarTip: p('حتى الظهر نقول: Good morning.\nبعد الظهر نقول: Good afternoon.\nفي المساء نقول: Good evening.\nأما Good night فتعني «تصبح على خير» وتُقال فقط عند الوداع ليلاً.',
      'Use Good morning until noon, Good afternoon after noon, Good evening in the evening. Good night is only for saying goodbye at night.'),
    listening: {
      cast: { A: { name: 'Sara', emoji: '👩' }, B: { name: 'Omar', emoji: '👨' } },
      context: p('سارة وعمر جاران، يتقابلان في الصباح.', 'Sara and Omar are neighbours. They meet in the morning.'),
      lines: [
        line('A', 'Good morning, Omar!', 'صباح الخير يا عمر!'),
        line('B', 'Good morning, Sara! How are you?', 'صباح الخير يا سارة! كيف حالك؟'),
        line('A', "I'm fine, thank you. And you?", 'أنا بخير، شكراً. وأنت؟'),
        line('B', "I'm good, thanks.", 'أنا بخير، شكراً.'),
        line('A', 'Have a nice day!', 'أتمنى لك يوماً سعيداً!'),
        line('B', 'You too. Goodbye!', 'وأنتِ أيضاً. مع السلامة!'),
        line('A', 'Bye! See you later.', 'إلى اللقاء! أراك لاحقاً.'),
      ],
      questions: [
        { prompt: p('في أي وقت من اليوم يتقابلان؟', 'What time of day is it?'), ...mc(['الصباح', 'المساء', 'الليل']) },
        { prompt: p('كيف حال سارة؟', 'How is Sara?'), ...mc(['بخير', 'متعبة', 'حزينة']) },
        { prompt: p('ماذا قال عمر في النهاية؟', 'What does Omar say at the end?'), ...mc(['Goodbye!', 'Good night!', 'Hello!']) },
      ],
    },
    vocabulary: [
      word('hello', 'مرحباً', 'هَلُو', 'Hello, Sara!', 'مرحباً يا سارة!'),
      word('hi', 'أهلاً', 'هاي', 'Hi, Omar!', 'أهلاً يا عمر!'),
      word('good morning', 'صباح الخير', 'جود مورنينج', 'Good morning, teacher!', 'صباح الخير يا معلم!'),
      word('good evening', 'مساء الخير', 'جود إيفنينج', 'Good evening, everyone.', 'مساء الخير للجميع.'),
      word('how are you?', 'كيف حالك؟', 'هاو آر يو', 'Hi Lina, how are you?', 'أهلاً لينا، كيف حالك؟'),
      word('fine', 'بخير', 'فاين', "I'm fine.", 'أنا بخير.'),
      word('thank you', 'شكراً لك', 'ثانك يو', 'Thank you, Omar.', 'شكراً لك يا عمر.'),
      word('goodbye', 'مع السلامة', 'جود باي', 'Goodbye! See you later.', 'مع السلامة! أراك لاحقاً.'),
    ],
    video: {
      title: p('في المحل مساءً', 'At the shop in the evening'),
      cast: { A: { name: 'Shopkeeper', emoji: '🧔' }, B: { name: 'Ali', emoji: '🧑' } },
      scenes: [
        line('A', 'Good evening!', 'مساء الخير!'),
        line('B', 'Good evening. How are you?', 'مساء الخير. كيف حالك؟'),
        line('A', "I'm fine, thank you. And you?", 'أنا بخير، شكراً. وأنت؟'),
        line('B', 'Fine, thanks. Water, please.', 'بخير، شكراً. ماء من فضلك.'),
        line('A', 'Here you are.', 'تفضّل.'),
        line('B', 'Thank you. Goodbye!', 'شكراً. مع السلامة!'),
        line('A', 'Goodbye! Have a good night.', 'مع السلامة! تصبح على خير.'),
      ],
      translate: [
        { en: 'Good evening!', ...mc(['مساء الخير!', 'صباح الخير!', 'تصبح على خير!']) },
        { en: 'How are you?', ...mc(['كيف حالك؟', 'من أنت؟', 'أين أنت؟']) },
        { en: 'Water, please.', ...mc(['ماء من فضلك.', 'شكراً على الماء.', 'أين الماء؟']) },
      ],
    },
    conversation: {
      scenario: p('تقابل جارك في الصباح. رد على تحيته وتكلم معه.', 'You meet your neighbour in the morning. Answer and talk with them.'),
      turns: [
        turn('Good morning!', 'صباح الخير!', 'Good morning!', 'صباح الخير!', ['good morning', 'morning', 'hello', 'hi']),
        turn('How are you?', 'كيف حالك؟', "I'm fine, thank you. And you?", 'أنا بخير، شكراً. وأنت؟', ['fine', 'good', 'ok', 'okay', 'great']),
        turn("I'm good, thanks.", 'أنا بخير، شكراً.', 'Have a nice day!', 'أتمنى لك يوماً سعيداً!', ['nice day', 'good day', 'have a']),
        turn('Thank you! You too.', 'شكراً! وأنت أيضاً.', 'Goodbye!', 'مع السلامة!', ['bye', 'goodbye', 'see you']),
        turn('Hi! Good evening.', 'أهلاً! مساء الخير.', 'Good evening! How are you?', 'مساء الخير! كيف حالك؟', ['good evening', 'evening']),
        turn("I'm fine, thank you.", 'أنا بخير، شكراً.', 'Good night!', 'تصبح على خير!', ['good night', 'night', 'bye']),
      ],
      repeat: ['Hello!', 'Good morning.', 'How are you?', "I'm fine, thank you.", 'Goodbye! See you later.'],
    },
    quiz: [
      choice(p('ما معنى «صباح الخير» بالإنجليزية؟', 'How do you say «صباح الخير» in English?'), null, ['Good morning', 'Good night', 'Good evening']),
      choice(p('ماذا تقول عندما تغادر؟', 'What do you say when you leave?'), null, ['Goodbye!', 'Hello!', 'Thank you!']),
      listen(p('استمع: ما معنى ما سمعته؟', 'Listen: what does it mean?'), 'How are you?', ['كيف حالك؟', 'ما اسمك؟', 'من أين أنت؟']),
      choice(p('أكمل الجملة:', 'Complete the sentence:'), "I'm fine, ___ you.", ['thank', 'thanks', 'think']),
      choice(p('ما معنى Thank you؟', 'What does “Thank you” mean?'), 'Thank you', ['شكراً لك', 'من فضلك', 'مرحباً']),
      listen(p('استمع: ما معنى ما سمعته؟', 'Listen: what does it mean?'), 'Good evening', ['مساء الخير', 'صباح الخير', 'تصبح على خير']),
    ],
  },

  // ------------------------------------------------------------ Day 2
  {
    day: 2,
    title: p('التعارف', 'Introducing yourself'),
    goal: p('تقدم نفسك: اسمك ومن أين أنت وماذا تعمل، وتسأل الآخرين نفس الأسئلة.', 'Introduce yourself — your name, where you are from, what you do — and ask others.'),
    grammarTip: p('I am = I\'m (أنا). مثال: I\'m Karim. وللسؤال عن الاسم: What\'s your name? حيث What\'s = What is. ونستخدم a قبل المهنة: I\'m a student.',
      'I am = I\'m. Ask a name with What\'s your name? (What\'s = What is). Use “a” before a job: I\'m a student.'),
    listening: {
      cast: { A: { name: 'Lina', emoji: '👩' }, B: { name: 'Karim', emoji: '👨' } },
      context: p('لينا وكريم يتقابلان لأول مرة في مكان عام.', 'Lina and Karim meet for the first time.'),
      lines: [
        line('A', "Hello! My name is Lina. What's your name?", 'مرحباً! اسمي لينا. ما اسمك؟'),
        line('B', 'Hi, Lina. My name is Karim.', 'أهلاً يا لينا. اسمي كريم.'),
        line('A', 'Nice to meet you, Karim.', 'سعيدة بمقابلتك يا كريم.'),
        line('B', 'Nice to meet you too. Where are you from?', 'وأنا أيضاً سعيد بمقابلتك. من أين أنتِ؟'),
        line('A', "I'm from Jordan. And you?", 'أنا من الأردن. وأنت؟'),
        line('B', "I'm from Egypt. I'm a student.", 'أنا من مصر. أنا طالب.'),
        line('A', "Oh, nice! I'm a teacher.", 'جميل! أنا معلمة.'),
      ],
      questions: [
        { prompt: p('ما اسم الرجل؟', "What is the man's name?"), ...mc(['Karim', 'Kamal', 'Omar']) },
        { prompt: p('من أين لينا؟', 'Where is Lina from?'), ...mc(['الأردن', 'مصر', 'المغرب']) },
        { prompt: p('ماذا يعمل كريم؟', 'What does Karim do?'), ...mc(['طالب', 'معلم', 'طبيب']) },
      ],
    },
    vocabulary: [
      word('name', 'اسم', 'نِيم', 'My name is Karim.', 'اسمي كريم.'),
      word('my', 'ـي (لي)', 'ماي', 'This is my book.', 'هذا كتابي.'),
      word('your', 'ـك (لك)', 'يُور', "What's your name?", 'ما اسمك؟'),
      word('nice to meet you', 'سعيد بمقابلتك', 'نايس تو ميت يو', 'Nice to meet you, Lina.', 'سعيد بمقابلتك يا لينا.'),
      word('from', 'من', 'فروم', "I'm from Egypt.", 'أنا من مصر.'),
      word('where', 'أين', 'وير', 'Where are you from?', 'من أين أنت؟'),
      word('student', 'طالب', 'ستيودنت', "I'm a student.", 'أنا طالب.'),
      word('teacher', 'معلم', 'تيتشر', 'She is a teacher.', 'هي معلمة.'),
    ],
    video: {
      title: p('أول يوم في الكورس', 'First day of the course'),
      cast: { A: { name: 'Mr. Adam', emoji: '👨‍🏫' }, B: { name: 'Nour', emoji: '👩‍🎓' } },
      scenes: [
        line('A', "Hello, everyone! I'm your teacher. My name is Adam.", 'مرحباً بالجميع! أنا معلمكم. اسمي آدم.'),
        line('B', 'Hello, Mr. Adam.', 'مرحباً يا أستاذ آدم.'),
        line('A', "What's your name?", 'ما اسمك؟'),
        line('B', 'My name is Nour.', 'اسمي نور.'),
        line('A', 'Nice to meet you, Nour. Where are you from?', 'سعيد بمقابلتك يا نور. من أين أنتِ؟'),
        line('B', "I'm from Morocco.", 'أنا من المغرب.'),
        line('A', 'Welcome to the class!', 'أهلاً بكِ في الفصل!'),
      ],
      translate: [
        { en: "What's your name?", ...mc(['ما اسمك؟', 'كيف حالك؟', 'أين تسكن؟']) },
        { en: 'Nice to meet you.', ...mc(['سعيد بمقابلتك.', 'إلى اللقاء.', 'شكراً لك.']) },
        { en: "I'm from Morocco.", ...mc(['أنا من المغرب.', 'أنا في المغرب.', 'أنا أحب المغرب.']) },
      ],
    },
    conversation: {
      scenario: p('أنت في كورس جديد وتقابل زميلاً اسمه سام. عرّف بنفسك.', 'You are at a new course and meet Sam. Introduce yourself.'),
      turns: [
        turn("Hi! My name is Sam. What's your name?", 'أهلاً! اسمي سام. ما اسمك؟', 'My name is {name}.', 'اسمي {name}.', ['my name is', 'i am', 'name']),
        turn('Nice to meet you!', 'سعيد بمقابلتك!', 'Nice to meet you too.', 'وأنا أيضاً سعيد بمقابلتك.', ['nice to meet you', 'nice']),
        turn('Where are you from?', 'من أين أنت؟', "I'm from Egypt.", 'أنا من مصر.', ['from']),
        turn('Are you a student?', 'هل أنت طالب؟', "Yes, I am. / No, I'm not.", 'نعم. / لا.', ['yes', 'no']),
        turn("I'm a teacher. And you?", 'أنا معلم. وأنت؟', "I'm a student.", 'أنا طالب.', ['i am', 'student', 'work']),
        turn('Great! See you in class.', 'رائع! أراك في الفصل.', 'See you!', 'أراك!', ['see you', 'bye', 'goodbye']),
      ],
      repeat: ['My name is Sara.', "What's your name?", 'Nice to meet you.', 'Where are you from?', "I'm from Egypt."],
    },
    quiz: [
      choice(p('كيف تسأل «ما اسمك؟» بالإنجليزية؟', 'How do you ask «ما اسمك؟»?'), null, ["What's your name?", 'Where are you from?', 'How are you?']),
      choice(p('أكمل الجملة:', 'Complete the sentence:'), 'My ___ is Karim.', ['name', 'from', 'nice']),
      listen(p('استمع: ما معنى ما سمعته؟', 'Listen: what does it mean?'), 'Nice to meet you.', ['سعيد بمقابلتك', 'مع السلامة', 'صباح الخير']),
      choice(p('ما الرد المناسب على: Where are you from?', 'Best answer to: Where are you from?'), null, ["I'm from Egypt.", "I'm fine.", 'My name is Ali.']),
      choice(p('ما معنى teacher؟', 'What does “teacher” mean?'), 'teacher', ['معلم', 'طالب', 'طبيب']),
      listen(p('استمع: ما معنى ما سمعته؟', 'Listen: what does it mean?'), "I'm a student.", ['أنا طالب', 'أنا معلم', 'أنا من مصر']),
    ],
  },

  // ------------------------------------------------------------ Day 3
  {
    day: 3,
    title: p('الأرقام من ١ إلى ١٠ والعمر', 'Numbers 1–10 & age'),
    goal: p('تعد من 1 إلى 10، وتقول رقم هاتفك، وتسأل عن العمر وتجيب.', 'Count 1–10, say your phone number, and ask and answer about age.'),
    grammarTip: p('للسؤال عن العمر نقول: How old are you? والإجابة: I\'m 25 (years old). عند قول رقم الهاتف نقرأ كل رقم وحده، والصفر يُقال zero أو oh.',
      'Ask age with How old are you? Answer: I\'m 25 (years old). Say phone numbers digit by digit; 0 is “zero” or “oh”.'),
    listening: {
      cast: { A: { name: 'Coach', emoji: '🧑‍💼' }, B: { name: 'Tom', emoji: '👦' } },
      context: p('توم يسجل في نادٍ رياضي للأطفال.', 'Tom is joining a kids’ sports club.'),
      lines: [
        line('A', "Hi! What's your name?", 'أهلاً! ما اسمك؟'),
        line('B', 'My name is Tom.', 'اسمي توم.'),
        line('A', 'How old are you, Tom?', 'كم عمرك يا توم؟'),
        line('B', "I'm ten years old.", 'عمري عشر سنوات.'),
        line('A', "And what's your phone number?", 'وما رقم هاتفك؟'),
        line('B', "It's five, three, eight, two, seven, one, four.", 'إنه ٥، ٣، ٨، ٢، ٧، ١، ٤.'),
        line('A', 'Thank you, Tom. You are in team number two.', 'شكراً يا توم. أنت في الفريق رقم ٢.'),
      ],
      questions: [
        { prompt: p('كم عمر توم؟', 'How old is Tom?'), ...mc(['10', '2', '7']) },
        { prompt: p('في أي فريق توم؟', 'Which team is Tom in?'), ...mc(['2', '3', '5']) },
        { prompt: p('ما أول رقم في هاتفه؟', 'What is the first digit of his phone number?'), ...mc(['5', '3', '8']) },
      ],
    },
    vocabulary: [
      word('one', '١ — واحد', 'وَن', 'One apple.', 'تفاحة واحدة.'),
      word('two', '٢ — اثنان', 'تُو', 'Two cats.', 'قطتان.'),
      word('three', '٣ — ثلاثة', 'ثري', 'Three books.', 'ثلاثة كتب.'),
      word('four', '٤ — أربعة', 'فور', 'Four days.', 'أربعة أيام.'),
      word('five', '٥ — خمسة', 'فايف', 'Five minutes.', 'خمس دقائق.'),
      word('six', '٦ — ستة', 'سِكس', "It's six o'clock.", 'الساعة السادسة.'),
      word('seven', '٧ — سبعة', 'سِفِن', 'Seven days a week.', 'سبعة أيام في الأسبوع.'),
      word('eight', '٨ — ثمانية', 'إيت', "I'm eight years old.", 'عمري ثماني سنوات.'),
      word('nine', '٩ — تسعة', 'ناين', "At nine o'clock.", 'في الساعة التاسعة.'),
      word('ten', '١٠ — عشرة', 'تِن', 'Ten pounds.', 'عشرة جنيهات.'),
      word('how old are you?', 'كم عمرك؟', 'هاو أولد آر يو', "How old are you? — I'm thirty.", 'كم عمرك؟ — عمري ثلاثون.'),
    ],
    video: {
      title: p('في سوق الفاكهة', 'At the fruit market'),
      cast: { A: { name: 'Seller', emoji: '👳' }, B: { name: 'Mona', emoji: '👩' } },
      scenes: [
        line('A', 'Hello! Apples?', 'أهلاً! تفاح؟'),
        line('B', 'Yes, please. Four apples.', 'نعم من فضلك. أربع تفاحات.'),
        line('A', 'Four apples. Anything else?', 'أربع تفاحات. هل تريدين شيئاً آخر؟'),
        line('B', 'And six oranges, please.', 'وست برتقالات من فضلك.'),
        line('A', 'Here you are. Ten pieces.', 'تفضلي. عشر قطع.'),
        line('B', 'Thank you!', 'شكراً!'),
      ],
      translate: [
        { en: 'Four apples, please.', ...mc(['أربع تفاحات من فضلك.', 'أربع برتقالات من فضلك.', 'تفاحة واحدة من فضلك.']) },
        { en: 'Anything else?', ...mc(['هل تريد شيئاً آخر؟', 'كم السعر؟', 'أين السوق؟']) },
        { en: 'six', ...mc(['ستة', 'سبعة', 'خمسة']) },
      ],
    },
    conversation: {
      scenario: p('أنت تسجل اشتراكاً في الجيم. أجب عن أسئلة الموظف.', 'You are signing up at a gym. Answer the receptionist.'),
      turns: [
        turn("Hello! What's your name?", 'أهلاً! ما اسمك؟', 'My name is {name}.', 'اسمي {name}.', ['my name is', 'i am', 'name']),
        turn('How old are you?', 'كم عمرك؟', "I'm 25 years old.", 'عمري ٢٥ سنة.', ['years old', 'i am', ...NUMBERS]),
        turn("What's your phone number?", 'ما رقم هاتفك؟', "It's zero one two, three four five...", 'إنه ٠١٢، ٣٤٥...', NUMBERS),
        turn('How many days a week do you want to train?', 'كم يوماً في الأسبوع تريد أن تتمرن؟', 'Four days.', 'أربعة أيام.', NUMBERS),
        turn('Great! Your locker number is seven. OK?', 'رائع! رقم خزانتك ٧. تمام؟', 'OK, thank you.', 'تمام، شكراً.', ['ok', 'okay', 'thank', 'yes']),
        turn("You're welcome. See you tomorrow!", 'عفواً. أراك غداً!', 'See you tomorrow!', 'أراك غداً!', ['see you', 'bye', 'tomorrow']),
      ],
      repeat: ['One, two, three, four, five.', 'Six, seven, eight, nine, ten.', 'How old are you?', "I'm ten years old.", 'My phone number is five, three, eight.'],
    },
    quiz: [
      choice(p('ما الرقم seven؟', 'Which number is “seven”?'), 'seven', ['7', '9', '6']),
      listen(p('استمع: ما الرقم الذي سمعته؟', 'Listen: which number did you hear?'), 'three', ['3', '8', '2']),
      choice(p('كيف تقول «خمسة» بالإنجليزية؟', 'How do you say «خمسة»?'), null, ['five', 'four', 'nine']),
      choice(p('ما معنى How old are you؟', 'What does “How old are you?” mean?'), 'How old are you?', ['كم عمرك؟', 'ما رقمك؟', 'كيف حالك؟']),
      listen(p('استمع: ماذا قال؟', 'Listen: what did he say?'), "I'm eight years old.", ['عمري 8 سنوات', 'عمري 18 سنة', 'عمري 3 سنوات']),
      choice(p('احسب:', 'Calculate:'), 'two + three = ?', ['five', 'six', 'four']),
    ],
  },

  // ------------------------------------------------------------ Day 4
  {
    day: 4,
    title: p('الأرقام الكبيرة والأسعار', 'Bigger numbers & prices'),
    goal: p('تقول الأرقام حتى 100، وتسأل عن السعر «بكم؟» وتفهم الإجابة.', 'Say numbers up to 100, ask “How much is it?” and understand the price.'),
    grammarTip: p('انتبه للفرق في النطق: thirteen (13) الضغط على آخر الكلمة «ثيرتين»، أما thirty (30) فالضغط على أولها «ثيرتي». وللسؤال عن السعر: How much is it?',
      'Listen to the stress: thirTEEN (13) vs THIRty (30). Ask prices with How much is it?'),
    listening: {
      cast: { A: { name: 'Waiter', emoji: '🧑‍🍳' }, B: { name: 'Mona', emoji: '👩' } },
      context: p('منى تطلب في مقهى.', 'Mona is ordering in a café.'),
      lines: [
        line('A', 'Hello! What would you like?', 'أهلاً! ماذا تريدين؟'),
        line('B', 'A coffee, please. How much is it?', 'قهوة من فضلك. بكم هي؟'),
        line('A', "It's fifteen pounds.", 'بخمسة عشر جنيهاً.'),
        line('B', 'And a sandwich?', 'وساندويتش؟'),
        line('A', 'The sandwich is twenty pounds.', 'الساندويتش بعشرين جنيهاً.'),
        line('B', 'OK. Thirty-five pounds, right?', 'حسناً. خمسة وثلاثون جنيهاً، صحيح؟'),
        line('A', 'Yes, thirty-five, please.', 'نعم، خمسة وثلاثون من فضلك.'),
      ],
      questions: [
        { prompt: p('بكم القهوة؟', 'How much is the coffee?'), ...mc(['15', '50', '5']) },
        { prompt: p('بكم الساندويتش؟', 'How much is the sandwich?'), ...mc(['20', '12', '30']) },
        { prompt: p('كم المجموع؟', 'What is the total?'), ...mc(['35', '25', '45']) },
      ],
    },
    vocabulary: [
      word('eleven', '١١ — أحد عشر', 'إليفِن', 'Eleven players.', 'أحد عشر لاعباً.'),
      word('twelve', '١٢ — اثنا عشر', 'تْوِلف', 'Twelve months.', 'اثنا عشر شهراً.'),
      word('fifteen', '١٥ — خمسة عشر', 'فِفتين', 'Fifteen pounds.', 'خمسة عشر جنيهاً.'),
      word('twenty', '٢٠ — عشرون', 'تْوِنتي', "I'm twenty.", 'عمري عشرون.'),
      word('thirty', '٣٠ — ثلاثون', 'ثيرتي', 'Thirty minutes.', 'ثلاثون دقيقة.'),
      word('fifty', '٥٠ — خمسون', 'فِفتي', 'Fifty pounds, please.', 'خمسون جنيهاً من فضلك.'),
      word('one hundred', '١٠٠ — مائة', 'وَن هَندرِد', 'One hundred percent!', 'مائة بالمائة!'),
      word('how much is it?', 'بكم هذا؟', 'هاو ماتش إز إت', 'How much is it? — Ten pounds.', 'بكم هذا؟ — بعشرة جنيهات.'),
    ],
    video: {
      title: p('في المكتبة', 'At the bookshop'),
      cast: { A: { name: 'Customer', emoji: '🧑' }, B: { name: 'Seller', emoji: '👩‍💼' } },
      scenes: [
        line('A', 'Excuse me. How much is this book?', 'لو سمحتِ. بكم هذا الكتاب؟'),
        line('B', "It's forty pounds.", 'بأربعين جنيهاً.'),
        line('A', 'And this pen?', 'وهذا القلم؟'),
        line('B', 'The pen is twelve pounds.', 'القلم باثني عشر جنيهاً.'),
        line('A', 'OK. The book and the pen, please.', 'حسناً. الكتاب والقلم من فضلك.'),
        line('B', "That's fifty-two pounds.", 'المجموع اثنان وخمسون جنيهاً.'),
        line('A', 'Here you are. Thank you!', 'تفضلي. شكراً!'),
      ],
      translate: [
        { en: 'How much is this book?', ...mc(['بكم هذا الكتاب؟', 'أين الكتاب؟', 'هل هذا كتابك؟']) },
        { en: 'forty', ...mc(['40', '14', '4']) },
        { en: 'Here you are.', ...mc(['تفضّل.', 'أين أنت؟', 'أنت هنا.']) },
      ],
    },
    conversation: {
      scenario: p('أنت في مقهى. اطلب مشروباً واسأل عن السعر وادفع.', 'You are in a café. Order a drink, ask the price and pay.'),
      turns: [
        turn('Hi! What would you like?', 'أهلاً! ماذا تريد؟', 'A tea, please.', 'شاي من فضلك.', ['tea', 'coffee', 'juice', 'water', 'please']),
        turn('Small or large?', 'صغير أم كبير؟', 'Large, please.', 'كبير من فضلك.', ['small', 'large', 'big']),
        turn('Anything else?', 'شيء آخر؟', 'No, thank you. How much is it?', 'لا، شكراً. بكم؟', ['how much', 'no', 'thank']),
        turn("It's twenty-five pounds.", 'بخمسة وعشرين جنيهاً.', 'Here you are.', 'تفضّل.', ['here you are', 'here', 'ok', 'okay']),
        turn('Thank you! Your number is fourteen.', 'شكراً! رقمك أربعة عشر.', 'Fourteen. Thank you!', 'أربعة عشر. شكراً!', ['fourteen', '14', 'thank']),
        turn('Have a nice day!', 'يوماً سعيداً!', 'You too!', 'وأنت أيضاً!', ['you too', 'thank', 'bye']),
      ],
      repeat: ['How much is it?', "It's twenty pounds.", 'Fifteen. Fifty.', 'Thirteen. Thirty.', 'One hundred.'],
    },
    quiz: [
      choice(p('ما الرقم twenty؟', 'Which number is “twenty”?'), 'twenty', ['20', '12', '2']),
      listen(p('استمع: ما الرقم الذي سمعته؟', 'Listen: which number did you hear?'), 'fifty', ['50', '15', '5']),
      choice(p('كيف تسأل «بكم هذا؟»', 'How do you ask «بكم هذا؟»?'), null, ['How much is it?', 'What is it?', 'Where is it?']),
      listen(p('استمع: ما السعر؟', 'Listen: what is the price?'), "It's thirty pounds.", ['30 جنيهاً', '13 جنيهاً', '300 جنيه']),
      choice(p('ما الرقم one hundred؟', 'Which number is “one hundred”?'), 'one hundred', ['100', '1000', '10']),
      choice(p('احسب:', 'Calculate:'), 'ten + ten = ?', ['twenty', 'twelve', 'ten']),
    ],
  },

  // ------------------------------------------------------------ Day 5
  {
    day: 5,
    title: p('الأسئلة البسيطة', 'Simple questions'),
    goal: p('تستخدم كلمات السؤال What / Where / Who / When / How، وتسأل أسئلة نعم/لا.', 'Use What / Where / Who / When / How and ask yes/no questions.'),
    grammarTip: p('أسئلة نعم/لا: مع to be نقدّم الفعل: You are a student → Are you a student? ومع باقي الأفعال نستخدم Do: You speak English → Do you speak English?',
      'Yes/no questions: with “to be” swap the order (Are you…?). With other verbs use Do (Do you speak English?).'),
    listening: {
      cast: { A: { name: 'Hassan', emoji: '👨' }, B: { name: 'Sara', emoji: '👩' } },
      context: p('حسن يتصل بصديقته سارة على الهاتف.', 'Hassan calls his friend Sara.'),
      lines: [
        line('A', 'Hi Sara! Where are you?', 'أهلاً سارة! أين أنتِ؟'),
        line('B', "Hi Hassan! I'm at home.", 'أهلاً حسن! أنا في البيت.'),
        line('A', 'What are you doing?', 'ماذا تفعلين؟'),
        line('B', "I'm studying English.", 'أذاكر الإنجليزية.'),
        line('A', 'Great! Are you free tomorrow?', 'رائع! هل أنتِ متفرغة غداً؟'),
        line('B', 'Yes, I am. When?', 'نعم. متى؟'),
        line('A', "At five o'clock. Let's go to the park.", 'الساعة الخامسة. هيا نذهب إلى الحديقة.'),
        line('B', 'OK! See you at five.', 'حسناً! أراك في الخامسة.'),
      ],
      questions: [
        { prompt: p('أين سارة؟', 'Where is Sara?'), ...mc(['في البيت', 'في العمل', 'في الحديقة']) },
        { prompt: p('ماذا تفعل سارة؟', 'What is Sara doing?'), ...mc(['تذاكر الإنجليزية', 'تطبخ', 'تنام']) },
        { prompt: p('متى سيتقابلان؟', 'When will they meet?'), ...mc(['الساعة 5', 'الساعة 3', 'الساعة 9']) },
      ],
    },
    vocabulary: [
      word('what', 'ماذا / ما', 'وات', 'What is this?', 'ما هذا؟'),
      word('who', 'مَن', 'هُو', 'Who is he?', 'من هو؟'),
      word('when', 'متى', 'وِن', 'When do you study?', 'متى تذاكر؟'),
      word('how', 'كيف', 'هاو', 'How are you?', 'كيف حالك؟'),
      word('why', 'لماذا', 'واي', 'Why are you tired?', 'لماذا أنت متعب؟'),
      word('are you...?', 'هل أنت...؟', 'آر يو', 'Are you free?', 'هل أنت متفرغ؟'),
      word('do you...?', 'هل (تفعل)...؟', 'دو يو', 'Do you speak English?', 'هل تتحدث الإنجليزية؟'),
      word('at home', 'في البيت', 'آت هوم', "I'm at home.", 'أنا في البيت.'),
    ],
    video: {
      title: p('أول يوم في العمل', 'First day at work'),
      cast: { A: { name: 'Mark', emoji: '👨‍💼' }, B: { name: 'Yasmin', emoji: '👩‍💼' } },
      scenes: [
        line('A', 'Hi! Are you new here?', 'أهلاً! هل أنتِ جديدة هنا؟'),
        line('B', "Yes, I am. I'm Yasmin.", 'نعم. أنا ياسمين.'),
        line('A', 'Welcome! Do you speak English?', 'أهلاً بكِ! هل تتحدثين الإنجليزية؟'),
        line('B', 'Yes, a little.', 'نعم، قليلاً.'),
        line('A', 'Where is your desk?', 'أين مكتبك؟'),
        line('B', "It's next to the window.", 'بجانب النافذة.'),
        line('A', 'When do you start work?', 'متى تبدئين العمل؟'),
        line('B', "At nine o'clock.", 'الساعة التاسعة.'),
      ],
      translate: [
        { en: 'Are you new here?', ...mc(['هل أنت جديد هنا؟', 'أين أنت؟', 'هل أنت بخير؟']) },
        { en: 'Do you speak English?', ...mc(['هل تتحدث الإنجليزية؟', 'هل تحب الإنجليزية؟', 'هل تدرس الإنجليزية؟']) },
        { en: 'When do you start work?', ...mc(['متى تبدأ العمل؟', 'أين تعمل؟', 'ماذا تعمل؟']) },
      ],
    },
    conversation: {
      scenario: p('صديقة جديدة اسمها إيما تسألك أسئلة، ثم تطلب منك أن تسألها أنت.', 'A new friend, Emma, asks you questions — then you ask her.'),
      turns: [
        turn('Where do you live?', 'أين تسكن؟', 'I live in Cairo.', 'أسكن في القاهرة.', ['i live', 'live in', 'in']),
        turn('What do you do?', 'ماذا تعمل؟', "I'm a student.", 'أنا طالب.', ['i am', 'i work', 'student', 'work']),
        turn('Do you like English?', 'هل تحب الإنجليزية؟', 'Yes, I do.', 'نعم.', ['yes', 'no']),
        turn('Is English easy or difficult?', 'هل الإنجليزية سهلة أم صعبة؟', "It's difficult, but I like it.", 'صعبة، لكنني أحبها.', ['easy', 'difficult', 'hard']),
        turn('Now you ask me! Ask me my name.', 'الآن اسألني أنت! اسألني عن اسمي.', "What's your name?", 'ما اسمك؟', ['what is your name', 'your name']),
        turn('My name is Emma. Ask me where I am from.', 'اسمي إيما. اسألني من أين أنا.', 'Where are you from?', 'من أين أنتِ؟', ['where are you from', 'where']),
        turn("I'm from London. Ask me if I like Cairo.", 'أنا من لندن. اسألني هل أحب القاهرة.', 'Do you like Cairo?', 'هل تحبين القاهرة؟', ['do you like', 'like']),
      ],
      repeat: ["What's your name?", 'Where do you live?', 'Do you speak English?', 'When do you start work?', 'Are you free tomorrow?'],
    },
    quiz: [
      choice(p('ما معنى «متى؟»', 'How do you say «متى؟»?'), null, ['When?', 'Where?', 'Who?']),
      choice(p('ما معنى هذا السؤال؟', 'What does this question mean?'), 'Who is he?', ['من هو؟', 'أين هو؟', 'كيف هو؟']),
      choice(p('أكمل السؤال:', 'Complete the question:'), '___ you speak English?', ['Do', 'Are', 'Is']),
      choice(p('أكمل السؤال:', 'Complete the question:'), '___ you a student?', ['Are', 'Do', 'Is']),
      listen(p('استمع: ما معنى السؤال؟', 'Listen: what does the question mean?'), 'Where do you live?', ['أين تسكن؟', 'ماذا تعمل؟', 'متى تنام؟']),
      listen(p('استمع: ما معنى السؤال؟', 'Listen: what does the question mean?'), 'What time is it?', ['كم الساعة؟', 'ما هذا؟', 'أين الساعة؟']),
    ],
  },

  // ------------------------------------------------------------ Day 6
  {
    day: 6,
    title: p('جمل يومية: روتيني', 'Daily sentences: my routine'),
    goal: p('تصف يومك بجمل بسيطة: أستيقظ، آكل، أذهب للعمل، أنام.', 'Describe your day: I wake up, I eat, I go to work, I sleep.'),
    grammarTip: p('للعادات اليومية نستخدم المضارع البسيط: I + الفعل كما هو: I wake up, I eat. وللوقت نستخدم at: at seven o\'clock.',
      'For routines use the present simple: I + verb (I wake up, I eat). Use “at” with times: at seven o\'clock.'),
    listening: {
      cast: { A: { name: 'Omar', emoji: '👨' } },
      context: p('عمر يحكي عن يومه.', 'Omar talks about his day.'),
      lines: [
        line('A', "I wake up at seven o'clock.", 'أستيقظ الساعة السابعة.'),
        line('A', 'I drink tea and eat breakfast.', 'أشرب الشاي وأتناول الفطور.'),
        line('A', 'I go to work by bus.', 'أذهب إلى العمل بالحافلة.'),
        line('A', 'I work from nine to five.', 'أعمل من التاسعة إلى الخامسة.'),
        line('A', 'In the evening, I go to the gym.', 'في المساء، أذهب إلى الجيم.'),
        line('A', 'I sleep at eleven.', 'أنام الساعة الحادية عشرة.'),
      ],
      questions: [
        { prompt: p('متى يستيقظ عمر؟', 'When does Omar wake up?'), ...mc(['الساعة 7', 'الساعة 9', 'الساعة 11']) },
        { prompt: p('كيف يذهب إلى العمل؟', 'How does he go to work?'), ...mc(['بالحافلة', 'بالسيارة', 'مشياً']) },
        { prompt: p('ماذا يفعل في المساء؟', 'What does he do in the evening?'), ...mc(['يذهب إلى الجيم', 'يذاكر', 'يطبخ']) },
      ],
    },
    vocabulary: [
      word('wake up', 'يستيقظ', 'ويك أب', "I wake up at seven.", 'أستيقظ في السابعة.'),
      word('eat', 'يأكل', 'إيت', 'I eat bread.', 'آكل خبزاً.'),
      word('drink', 'يشرب', 'درِنك', 'I drink tea.', 'أشرب الشاي.'),
      word('breakfast', 'الفطور', 'بريكفَست', 'I eat breakfast at home.', 'أتناول الفطور في البيت.'),
      word('go to work', 'يذهب إلى العمل', 'جو تو وورك', 'I go to work at eight.', 'أذهب إلى العمل في الثامنة.'),
      word('by bus', 'بالحافلة', 'باي باص', 'I go to work by bus.', 'أذهب إلى العمل بالحافلة.'),
      word('every day', 'كل يوم', 'إيفري داي', 'I study every day.', 'أذاكر كل يوم.'),
      word('sleep', 'ينام', 'سليب', 'I sleep at eleven.', 'أنام في الحادية عشرة.'),
    ],
    video: {
      title: p('صديقان يقارنان يومهما', 'Two friends compare their day'),
      cast: { A: { name: 'Nada', emoji: '👩' }, B: { name: 'Sami', emoji: '👨' } },
      scenes: [
        line('A', 'What time do you wake up?', 'متى تستيقظ؟'),
        line('B', 'I wake up at six. And you?', 'أستيقظ في السادسة. وأنتِ؟'),
        line('A', "At eight. I'm not a morning person!", 'في الثامنة. أنا لا أحب الصباح!'),
        line('B', 'Do you eat breakfast?', 'هل تتناولين الفطور؟'),
        line('A', 'Yes, every day. I eat eggs and bread.', 'نعم، كل يوم. آكل البيض والخبز.'),
        line('B', 'I only drink coffee.', 'أنا أشرب القهوة فقط.'),
        line('A', 'Coffee is not breakfast, Sami!', 'القهوة ليست فطوراً يا سامي!'),
      ],
      translate: [
        { en: 'I wake up at six.', ...mc(['أستيقظ الساعة السادسة.', 'أنام الساعة السادسة.', 'آكل الساعة السادسة.']) },
        { en: 'every day', ...mc(['كل يوم', 'اليوم', 'كل أسبوع']) },
        { en: 'I only drink coffee.', ...mc(['أشرب القهوة فقط.', 'لا أشرب القهوة.', 'أحب القهوة كثيراً.']) },
      ],
    },
    conversation: {
      scenario: p('مدربك يسألك عن يومك. أجب بجمل كاملة.', 'Your coach asks about your day. Answer in full sentences.'),
      turns: [
        turn('What time do you wake up?', 'متى تستيقظ؟', "I wake up at seven.", 'أستيقظ في السابعة.', ['wake up', 'at', ...NUMBERS]),
        turn('Do you eat breakfast?', 'هل تتناول الفطور؟', 'Yes, I do. I eat eggs.', 'نعم. آكل البيض.', ['yes', 'no']),
        turn('How do you go to work?', 'كيف تذهب إلى العمل؟', 'I go by car.', 'أذهب بالسيارة.', ['by', 'walk', 'i go']),
        turn('What do you do in the evening?', 'ماذا تفعل في المساء؟', 'I go to the gym.', 'أذهب إلى الجيم.', ['i go', 'i study', 'i watch', 'i read', 'i play', 'i eat', 'i sleep', 'gym']),
        turn('What time do you sleep?', 'متى تنام؟', 'I sleep at eleven.', 'أنام في الحادية عشرة.', ['sleep', 'at', ...NUMBERS]),
        turn('Great routine! Do you study English every day?', 'روتين رائع! هل تذاكر الإنجليزية كل يوم؟', 'Yes, I study every day.', 'نعم، أذاكر كل يوم.', ['yes', 'study', 'every day']),
      ],
      repeat: ['I wake up at seven.', 'I eat breakfast.', 'I go to work by bus.', 'I go to the gym in the evening.', 'I sleep at eleven.'],
    },
    quiz: [
      choice(p('كيف تقول «يشرب»؟', 'How do you say «يشرب»?'), null, ['drink', 'eat', 'sleep']),
      choice(p('أكمل الجملة:', 'Complete the sentence:'), 'I ___ up at seven.', ['wake', 'go', 'eat']),
      listen(p('استمع: ما المعنى؟', 'Listen: what does it mean?'), 'I go to work by bus.', ['أذهب إلى العمل بالحافلة', 'أذهب إلى العمل بالسيارة', 'أذهب إلى العمل مشياً']),
      choice(p('ما معنى breakfast؟', 'What does “breakfast” mean?'), 'breakfast', ['الفطور', 'العشاء', 'الغداء']),
      listen(p('استمع: ما المعنى؟', 'Listen: what does it mean?'), 'I sleep at eleven.', ['أنام الساعة 11', 'أستيقظ الساعة 11', 'أنام الساعة 7']),
      choice(p('أي جملة صحيحة؟', 'Which sentence is correct?'), null, ['I eat breakfast every day.', 'I breakfast eat every day.', 'Every I eat day breakfast.']),
    ],
  },

  // ------------------------------------------------------------ Day 7
  {
    day: 7,
    title: p('مراجعة الأسبوع: أول محادثة حقيقية', 'Week review: your first real conversation'),
    goal: p('تجمع كل ما تعلمته: التحية، التعارف، الأرقام، الأسئلة والجمل اليومية في محادثة واحدة.', 'Combine everything: greetings, introductions, numbers, questions and daily sentences.'),
    grammarTip: p('لا تقلق من الأخطاء! في المحادثة الحقيقية الأهم أن تفهم وتُفهَم. إذا لم تفهم قل: Sorry, can you repeat, please? أو: Slowly, please.',
      "Don't worry about mistakes! If you don't understand, say: Sorry, can you repeat, please? or Slowly, please."),
    listening: {
      cast: { A: { name: 'Adam', emoji: '👱‍♂️' }, B: { name: 'Huda', emoji: '🧕' } },
      context: p('في مقهى مزدحم، آدم يبحث عن مقعد.', 'In a busy café, Adam is looking for a seat.'),
      lines: [
        line('A', 'Hi! Is this seat free?', 'أهلاً! هل هذا المقعد فارغ؟'),
        line('B', 'Yes, it is. Please sit.', 'نعم. تفضل اجلس.'),
        line('A', "Thank you. I'm Adam. What's your name?", 'شكراً. أنا آدم. ما اسمك؟'),
        line('B', "I'm Huda. Nice to meet you.", 'أنا هدى. سعيدة بمقابلتك.'),
        line('A', 'Nice to meet you too. Where are you from?', 'وأنا أيضاً. من أين أنتِ؟'),
        line('B', "I'm from Egypt. And you?", 'أنا من مصر. وأنت؟'),
        line('A', "I'm from Canada. I work here in Cairo.", 'أنا من كندا. أعمل هنا في القاهرة.'),
        line('B', 'Do you like Cairo?', 'هل تحب القاهرة؟'),
        line('A', 'Yes, I love it! The food is great.', 'نعم، أحبها جداً! الطعام رائع.'),
      ],
      questions: [
        { prompt: p('من أين آدم؟', 'Where is Adam from?'), ...mc(['كندا', 'مصر', 'أمريكا']) },
        { prompt: p('أين يعمل آدم؟', 'Where does Adam work?'), ...mc(['في القاهرة', 'في كندا', 'في لندن']) },
        { prompt: p('ماذا يحب آدم في القاهرة؟', 'What does Adam like in Cairo?'), ...mc(['الطعام', 'الطقس', 'المواصلات']) },
      ],
    },
    vocabulary: [
      word('seat', 'مقعد', 'سيت', 'Is this seat free?', 'هل هذا المقعد فارغ؟'),
      word('free', 'فارغ / متاح', 'فري', 'Are you free tomorrow?', 'هل أنت متفرغ غداً؟'),
      word('sit', 'يجلس', 'سِت', 'Please sit.', 'تفضل اجلس.'),
      word('love', 'يحب جداً', 'لَف', 'I love Cairo.', 'أحب القاهرة جداً.'),
      word('food', 'طعام', 'فود', 'The food is great.', 'الطعام رائع.'),
      word('great', 'رائع', 'جريت', "That's great!", 'هذا رائع!'),
      word('repeat', 'يكرر', 'ريبيت', 'Can you repeat, please?', 'هل يمكنك التكرار من فضلك؟'),
      word('slowly', 'ببطء', 'سلولي', 'Slowly, please.', 'ببطء من فضلك.'),
    ],
    video: {
      title: p('استراحة الغداء', 'Lunch break'),
      cast: { A: { name: 'Sara', emoji: '👩' }, B: { name: 'Ali', emoji: '🧑' } },
      scenes: [
        line('A', 'Hi Ali! How are you?', 'أهلاً علي! كيف حالك؟'),
        line('B', 'Great, thanks! Are you hungry?', 'رائع، شكراً! هل أنتِ جائعة؟'),
        line('A', 'Yes! What time is it?', 'نعم! كم الساعة؟'),
        line('B', "It's one o'clock. Let's eat.", 'الساعة الواحدة. هيا نأكل.'),
        line('A', 'Where?', 'أين؟'),
        line('B', 'The café next to the office. A sandwich is thirty pounds.', 'المقهى بجانب المكتب. الساندويتش بثلاثين جنيهاً.'),
        line('A', "Perfect. Let's go!", 'ممتاز. هيا بنا!'),
      ],
      translate: [
        { en: 'Are you hungry?', ...mc(['هل أنت جائع؟', 'هل أنت متعب؟', 'هل أنت سعيد؟']) },
        { en: "Let's eat.", ...mc(['هيا نأكل.', 'أنا آكل.', 'لا تأكل.']) },
        { en: 'What time is it?', ...mc(['كم الساعة؟', 'أين أنت؟', 'ماذا تريد؟']) },
      ],
    },
    conversation: {
      scenario: p('أنت في مقهى، وشخص اسمه آدم يريد الجلوس بجانبك. تحدث معه من البداية للنهاية.', 'You are in a café and Adam wants to sit next to you. Talk with him from start to finish.'),
      turns: [
        turn('Hi! Is this seat free?', 'أهلاً! هل هذا المقعد فارغ؟', 'Yes, it is. Please sit.', 'نعم. تفضل اجلس.', ['yes', 'no', 'sit']),
        turn("Thanks! I'm Adam. What's your name?", 'شكراً! أنا آدم. ما اسمك؟', 'My name is {name}.', 'اسمي {name}.', ['my name is', 'i am', 'name']),
        turn('Nice to meet you! Where are you from?', 'سعيد بمقابلتك! من أين أنت؟', "I'm from Egypt.", 'أنا من مصر.', ['from']),
        turn('Cool! How old are you?', 'جميل! كم عمرك؟', "I'm 25 years old.", 'عمري ٢٥ سنة.', ['years', 'i am', ...NUMBERS]),
        turn('What do you do every day?', 'ماذا تفعل كل يوم؟', 'I study English every day.', 'أذاكر الإنجليزية كل يوم.', ['i study', 'i work', 'i go', 'i eat', 'i wake', 'every day']),
        turn('How much is the coffee here?', 'بكم القهوة هنا؟', "It's twenty pounds.", 'بعشرين جنيهاً.', ['pounds', 'it is', ...NUMBERS]),
        turn('Nice talking to you. Goodbye!', 'سعدت بالحديث معك. مع السلامة!', 'Goodbye! See you later.', 'مع السلامة! أراك لاحقاً.', ['bye', 'see you']),
      ],
      repeat: ['Is this seat free?', 'Nice to meet you.', 'Where are you from?', 'How much is it?', 'Sorry, can you repeat, please?'],
    },
    quiz: [
      choice(p('ما الرد المناسب على: How are you?', 'Best answer to: How are you?'), null, ["I'm fine, thank you.", "I'm from Egypt.", "I'm ten."]),
      listen(p('استمع: ما معنى ما سمعته؟', 'Listen: what does it mean?'), 'Is this seat free?', ['هل هذا المقعد فارغ؟', 'هل هذا مقعدك؟', 'أين المقعد؟']),
      choice(p('كيف تطلب من شخص أن يكرر كلامه؟', 'How do you ask someone to say it again?'), null, ['Can you repeat, please?', 'Can you sit, please?', 'Can you eat, please?']),
      listen(p('استمع: ما الرقم؟', 'Listen: which number?'), 'thirty', ['30', '13', '3']),
      choice(p('أكمل:', 'Complete:'), '___ do you live? — In Cairo.', ['Where', 'When', 'Who']),
      choice(p('أي جملة صحيحة؟', 'Which sentence is correct?'), null, ['I wake up at seven.', 'I up wake at seven.', 'I at seven wake up.']),
    ],
  },
];

export const COURSE_DAYS = DAYS.length;

export function getDay(n: number): Day | null {
  return DAYS.find((d) => d.day === n) || null;
}

/** All vocabulary words taught in days 1..n. */
export function wordsUpTo(n: number): Word[] {
  return DAYS.filter((d) => d.day <= n).flatMap((d) => d.vocabulary);
}

/**
 * Review items for day n: all of today's words + up to 6 words from earlier days.
 * Each item asks for the Arabic meaning, with 3 distractors.
 */
export function reviewItems(n: number): ReviewItem[] {
  const today = getDay(n)!.vocabulary;
  const earlier = seededShuffle(DAYS.filter((d) => d.day < n).flatMap((d) => d.vocabulary), n * 7919).slice(0, 6);
  const pool = wordsUpTo(Math.max(n, 2));
  return [...earlier, ...today].map((w, i) => {
    const distractors = seededShuffle(pool.filter((x) => x.ar !== w.ar), hash(w.en) + i).slice(0, 3).map((x) => x.ar);
    return { en: w.en, say: w.say, fromEarlierDay: i < earlier.length, ...mc([w.ar, ...distractors], `${n}-${w.en}`) };
  });
}

/** Lesson content safe to send to the browser (quiz answers removed — the quiz is graded on the server). */
export function publicDay(n: number): PublicDay | null {
  const d = getDay(n);
  if (!d) return null;
  return {
    ...d,
    review: { items: reviewItems(n) },
    quiz: d.quiz.map(({ answer: _a, ...q }) => q),
  };
}
