/**
 * Conversation scenarios for the AI voice tutor (phase 5).
 * `opener` is the tutor's first line (fixed, so a session starts instantly and costs nothing).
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
];

export const scenarioById = (id: unknown) => SCENARIOS.find((s) => s.id === id) || null;
