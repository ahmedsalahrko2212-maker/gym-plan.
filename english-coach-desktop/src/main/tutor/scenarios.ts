/**
 * Conversation scenarios for the AI voice tutor (phase 5).
 * `opener` is the tutor's first line (fixed, so a session starts instantly and costs nothing).
 * Phase 7 adds work role-plays (group "work") used by the career section.
 * `role` tells the model who it plays; `phrases` are useful phrases shown as hints and given to the model.
 */
import type { Bi } from '../../shared/api';

export interface Scenario { id: string; icon: string; title: Bi; goal: Bi; role: string; opener: Bi; phrases: { en: string; ar: string }[]; group?: string }
const p = (ar: string, en: string): Bi => ({ ar, en });
const ph = (en: string, ar: string) => ({ en, ar });

export const SCENARIOS: Scenario[] = [
  {
    id: 'introductions', icon: '👋', title: p('التعارف', 'Meeting someone'),
    goal: p('تحيّي شخصاً جديداً، تقول اسمك ومن أين أنت، وتسأله عن اسمه.', 'Greet a new person, say your name and where you are from, ask their name.'),
    role: 'a friendly new classmate called Emma at an English course',
    opener: p('مرحباً! أنا إيما. ما اسمك؟', "Hi! I'm Emma. What's your name?"),
    phrases: [ph('My name is ...', 'اسمي ...'), ph('Nice to meet you.', 'سعيد بمقابلتك.'), ph("I'm from ...", 'أنا من ...'), ph('Where are you from?', 'من أين أنت؟'), ph('How are you?', 'كيف حالك؟')],
  },
  {
    id: 'about-me', icon: '🙋', title: p('الحديث عن نفسي', 'Talking about myself'),
    goal: p('تتحدث عن عمرك ومدينتك وعملك أو دراستك وما تحبه.', 'Talk about your age, city, work or studies, and what you like.'),
    role: 'a friendly English tutor who wants to get to know the learner',
    opener: p('أهلاً! أخبرني عن نفسك. أين تسكن؟', 'Hello! Tell me about you. Where do you live?'),
    phrases: [ph('I live in ...', 'أسكن في ...'), ph("I'm ... years old.", 'عمري ... سنة.'), ph("I'm a student.", 'أنا طالب.'), ph('I work in ...', 'أعمل في ...'), ph('I like ...', 'أحب ...')],
  },
  {
    id: 'family', icon: '👨‍👩‍👧', title: p('العائلة', 'Family'),
    goal: p('تتحدث عن أفراد عائلتك: عددهم وأسماؤهم وأعمارهم.', 'Talk about your family members: how many, names and ages.'),
    role: 'a friendly English tutor asking about family',
    opener: p('هل لديك عائلة كبيرة؟', 'Do you have a big family?'),
    phrases: [ph('I have two brothers.', 'لدي أخوان.'), ph('My mother is ...', 'أمي ...'), ph("I'm married. / I'm single.", 'أنا متزوج. / أنا أعزب.'), ph('My sister is ten.', 'أختي عمرها عشر سنوات.'), ph('I live with my family.', 'أعيش مع عائلتي.')],
  },
  {
    id: 'food', icon: '🍲', title: p('الأكل', 'Food'),
    goal: p('تتحدث عن الأكل الذي تحبه، وماذا تأكل في الفطور والغداء.', 'Talk about food you like and what you eat for breakfast and lunch.'),
    role: 'a friendly English tutor chatting about food',
    opener: p('ما أكلك المفضل؟', "What's your favorite food?"),
    phrases: [ph('My favorite food is ...', 'أكلي المفضل هو ...'), ph('I eat ... for breakfast.', 'آكل ... في الفطور.'), ph("I don't like ...", 'لا أحب ...'), ph("It's delicious.", 'إنه لذيذ.'), ph('I drink tea.', 'أشرب الشاي.')],
  },
  {
    id: 'shopping', icon: '🛍️', title: p('التسوق', 'Shopping'),
    goal: p('تشتري شيئاً من محل: تسأل عن السعر والمقاس واللون وتدفع.', 'Buy something in a shop: ask the price, size and colour, and pay.'),
    role: 'a shop assistant in a clothes shop',
    opener: p('أهلاً! هل يمكنني مساعدتك؟', 'Hello! Can I help you?'),
    phrases: [ph("I'm looking for a shirt.", 'أبحث عن قميص.'), ph('How much is it?', 'بكم هذا؟'), ph('Do you have it in blue?', 'هل لديكم لون أزرق؟'), ph('Can I try it on?', 'هل يمكنني تجربته؟'), ph("I'll take it.", 'سآخذه.')],
  },
  {
    id: 'restaurant', icon: '🍽️', title: p('المطاعم', 'At a restaurant'),
    goal: p('تطلب طعاماً ومشروباً في مطعم، وتسأل عن الحساب.', 'Order food and a drink in a restaurant, and ask for the bill.'),
    role: 'a friendly waiter in a restaurant',
    opener: p('مساء الخير! طاولة لكم كم شخص؟', 'Good evening! A table for how many people?'),
    phrases: [ph('A table for two, please.', 'طاولة لشخصين من فضلك.'), ph("I'd like a chicken sandwich.", 'أريد ساندويتش دجاج.'), ph('Water, please.', 'ماء من فضلك.'), ph('The bill, please.', 'الحساب من فضلك.'), ph("It's very good.", 'إنه جيد جداً.')],
  },
  {
    id: 'travel', icon: '✈️', title: p('السفر', 'Travel'),
    goal: p('تتحدث في المطار والفندق: الجواز، الحجز، الغرفة.', 'Talk at the airport and hotel: passport, booking, room.'),
    role: 'a hotel receptionist welcoming a guest',
    opener: p('أهلاً بك في فندقنا! هل لديك حجز؟', 'Welcome to our hotel! Do you have a reservation?'),
    phrases: [ph('Yes, I have a reservation.', 'نعم، لدي حجز.'), ph('For three nights.', 'لثلاث ليالٍ.'), ph('Here is my passport.', 'تفضل جواز سفري.'), ph('What time is breakfast?', 'متى الفطور؟'), ph('Where is the elevator?', 'أين المصعد؟')],
  },
  {
    id: 'transport', icon: '🚌', title: p('المواصلات', 'Transport'),
    goal: p('تسأل عن الطريق والحافلة والتاكسي والوقت.', 'Ask for directions, the bus, a taxi and the time.'),
    role: 'a helpful person at a bus station',
    opener: p('مرحباً! إلى أين تذهب اليوم؟', 'Hi! Where are you going today?'),
    phrases: [ph("I'm going to the city center.", 'أنا ذاهب إلى وسط المدينة.'), ph('Which bus goes to ...?', 'أي حافلة تذهب إلى ...؟'), ph('How much is a ticket?', 'بكم التذكرة؟'), ph('Where is the bus stop?', 'أين موقف الحافلة؟'), ph('Can you call a taxi?', 'هل يمكنك طلب تاكسي؟')],
  },
  {
    id: 'daily-life', icon: '🏠', title: p('الحياة اليومية', 'Daily life'),
    goal: p('تصف يومك: متى تستيقظ، ماذا تفعل، متى تنام.', 'Describe your day: when you wake up, what you do, when you sleep.'),
    role: 'a friendly English tutor asking about the learner’s day',
    opener: p('متى تستيقظ في الصباح؟', 'What time do you wake up?'),
    phrases: [ph('I wake up at seven.', 'أستيقظ في السابعة.'), ph('I eat breakfast.', 'أتناول الفطور.'), ph('I go to work by bus.', 'أذهب إلى العمل بالحافلة.'), ph('In the evening, I ...', 'في المساء، أنا ...'), ph('I sleep at eleven.', 'أنام في الحادية عشرة.')],
  },
  {
    id: 'work', icon: '💼', title: p('العمل', 'Work'),
    goal: p('تتحدث عن عملك أو الوظيفة التي تريدها، ومواعيد العمل.', 'Talk about your job or the job you want, and your work hours.'),
    role: 'a friendly English tutor asking about work',
    opener: p('ماذا تعمل؟', 'What do you do?'),
    phrases: [ph("I'm a ...", 'أنا ...'), ph('I work in an office.', 'أعمل في مكتب.'), ph('I work from nine to five.', 'أعمل من التاسعة إلى الخامسة.'), ph('I like my job.', 'أحب عملي.'), ph('I want to be a ...', 'أريد أن أصبح ...')],
  },
  // ---------- phase 7: professional English role-plays (group "work") ----------
  {
    id: 'pro-colleagues', group: 'work', icon: '☕', title: p('دردشة مع زميل', 'Chat with a colleague'),
    goal: p('تتحدث مع زميل في استراحة: العطلة، القهوة، وطلب مساعدة بسيطة.', 'Chat with a colleague at a break: the weekend, coffee, and asking for a little help.'),
    role: 'a friendly colleague called Sara in the office kitchen on Monday morning',
    opener: p('صباح الخير! كيف كانت عطلتك؟', 'Good morning! How was your weekend?'),
    phrases: [ph('It was great, thanks.', 'كانت رائعة، شكراً.'), ph('Do you want a coffee?', 'هل تريد قهوة؟'), ph('Can you help me with this?', 'هل يمكنك مساعدتي في هذا؟'), ph('Thanks for your help.', 'شكراً لمساعدتك.'), ph('See you at lunch.', 'أراك في الغداء.')],
  },
  {
    id: 'pro-meetings', group: 'work', icon: '🗓️', title: p('اجتماع الفريق', 'Team meeting'),
    goal: p('تشارك في اجتماع قصير: تقول ماذا تعمل هذا الأسبوع، توافق، وتسأل سؤالاً.', 'Join a short meeting: say what you are working on this week, agree, and ask a question.'),
    role: 'a team manager leading a short weekly team meeting, asking each person for an update',
    opener: p('صباح الخير جميعاً. لنبدأ. على ماذا تعمل هذا الأسبوع؟', "Good morning, everyone. Let's start. What are you working on this week?"),
    phrases: [ph('This week I am working on ...', 'هذا الأسبوع أعمل على ...'), ph('I agree with you.', 'أتفق معك.'), ph('I have a question.', 'لدي سؤال.'), ph('Can you repeat that, please?', 'هل يمكنك تكرار ذلك؟'), ph('When is the deadline?', 'متى موعد التسليم؟')],
  },
  {
    id: 'pro-problems', group: 'work', icon: '🛠️', title: p('شرح مشكلة', 'Explain a problem'),
    goal: p('تشرح مشكلة في العمل: ما هي، ومتى بدأت، وماذا جربت، وتطلب حلاً.', 'Explain a problem at work: what it is, when it started, what you tried, and ask for a fix.'),
    role: 'a calm IT support person or office technician who asks simple questions to understand the problem',
    opener: p('أهلاً، أنا من الدعم الفني. ما المشكلة؟', 'Hi, I am from IT support. What is the problem?'),
    phrases: [ph("My computer doesn't work.", 'حاسوبي لا يعمل.'), ph('It started this morning.', 'بدأت هذا الصباح.'), ph('I tried to restart it.', 'حاولت إعادة تشغيله.'), ph('It is urgent.', 'إنه أمر عاجل.'), ph('Can you fix it today?', 'هل يمكنك إصلاحه اليوم؟')],
  },
  {
    id: 'pro-questions', group: 'work', icon: '❓', title: p('أسئلة للمدير', 'Questions for your manager'),
    goal: p('تسأل مديرك عن مهمة جديدة: المسؤول، الموعد، والأولوية.', 'Ask your manager about a new task: who is responsible, the deadline, and the priority.'),
    role: 'a kind manager who just gave the learner a new task (a short report) and waits for their questions',
    opener: p('لدي مهمة جديدة لك: تقرير قصير. هل لديك أسئلة؟', 'I have a new task for you: a short report. Do you have any questions?'),
    phrases: [ph('When is the deadline?', 'متى موعد التسليم؟'), ph('Who can help me?', 'من يمكنه مساعدتي؟'), ph('Is it urgent?', 'هل هو عاجل؟'), ph('How can I do this?', 'كيف أفعل هذا؟'), ph('Can you explain it again?', 'هل يمكنك شرحها مرة أخرى؟')],
  },
  {
    id: 'pro-phone', group: 'work', icon: '📞', title: p('مكالمة عمل', 'A work phone call'),
    goal: p('تتصل بشركة، تطلب شخصاً، وتترك رسالة مع رقمك.', 'Call a company, ask for a person, and leave a message with your number.'),
    role: 'a receptionist at Blue Bank answering the phone; the person the learner wants (Ms. Sara) is not in the office today',
    opener: p('صباح الخير، البنك الأزرق. كيف يمكنني مساعدتك؟', 'Good morning, Blue Bank. How can I help you?'),
    phrases: [ph('Hello, this is ... from ...', 'مرحباً، معك ... من ...'), ph('Can I speak to Ms. Sara, please?', 'هل يمكنني التحدث مع الأستاذة سارة؟'), ph('Can I leave a message?', 'هل يمكنني ترك رسالة؟'), ph('Can she call me back?', 'هل يمكنها معاودة الاتصال بي؟'), ph('My number is ...', 'رقمي هو ...')],
  },
  {
    id: 'pro-interview', group: 'work', icon: '🤝', title: p('مقابلة عمل', 'Job interview'),
    goal: p('تجيب عن أسئلة مقابلة عمل: عن نفسك، خبرتك، نقاط قوتك، ولماذا تريد الوظيفة.', 'Answer interview questions: about you, your experience, strengths, and why you want the job.'),
    role: 'a friendly job interviewer for an entry-level office job; ask one classic interview question at a time',
    opener: p('أهلاً، تفضل اجلس. حدثني عن نفسك.', 'Hello, please sit down. Tell me about yourself.'),
    phrases: [ph('I am ... and I am from ...', 'أنا ... ومن ...'), ph('I have ... years of experience.', 'لدي خبرة ... سنوات.'), ph('I am a fast learner.', 'أتعلم بسرعة.'), ph('I work well in a team.', 'أعمل جيداً ضمن فريق.'), ph('What are the working hours?', 'ما ساعات العمل؟')],
  },
  {
    id: 'pro-customers', group: 'work', icon: '🙋', title: p('خدمة عميل', 'Help a customer'),
    goal: p('أنت الموظف: تستقبل عميلاً لديه مشكلة، تعتذر، تفهم الطلب، وتقدم حلاً.', 'You are the employee: welcome a customer with a problem, apologise, understand, and offer a solution.'),
    role: 'a customer whose new phone does not charge; the LEARNER is the shop employee, so you answer their questions and react to their solution',
    opener: p('مرحباً. اشتريت هذا الهاتف الأسبوع الماضي، لكنه لا يشحن.', 'Hello. I bought this phone last week, but it does not charge.'),
    phrases: [ph("I'm sorry for the problem.", 'أعتذر عن المشكلة.'), ph('Do you have the receipt?', 'هل معك الإيصال؟'), ph('Let me check for you.', 'دعني أتحقق لك.'), ph('We can change it today.', 'يمكننا استبداله اليوم.'), ph('Is there anything else?', 'هل هناك شيء آخر؟')],
  },
];

export const scenarioById = (id: unknown) => SCENARIOS.find((s) => s.id === id) || null;
