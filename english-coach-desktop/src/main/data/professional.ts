/**
 * Professional English (phase 7).
 *  - TRACKS: a field the learner picks (general office, technology, customer service & sales, health),
 *    each with specialised words (full word-bank entries, so they can be saved to the notebook and
 *    reviewed with spaced repetition), workplace terms and a "day at work" dialogue.
 *  - UNITS: communication skills for every job (colleagues, meetings, problems, questions, phone calls,
 *    interviews, customers, emails), each with key phrases, a model dialogue, questions and an AI role-play.
 * Language is kept at A1–A2: short sentences, common words.
 * Question convention: the first option is the correct one (shuffled on load).
 */
import { seededShuffle } from './course';
import type { Bi, Cast, Line } from '../../shared/course';

export interface Phrase { en: string; ar: string; use: Bi }
export interface ProQuestion { prompt: Bi; options: string[]; answer: number }
export interface Dialogue { title?: Bi; cast: Cast; lines: Line[] }
export interface WritingTask { id: string; prompt: Bi; keywords: string[] }
export interface Track { id: string; icon: string; title: Bi; description: Bi; words: string[][]; terms: Phrase[]; dialogue: Dialogue }
export interface Unit { id: string; icon: string; title: Bi; goal: Bi; phrases: Phrase[]; dialogue: Dialogue; questions: ProQuestion[]; tutor?: string | null; writingTasks?: WritingTask[] }

const p = (ar: string, en: string): Bi => ({ ar, en });
const l = (who: string, en: string, ar: string): Line => ({ who, en, ar });
// word: [en, ar, ipa, say, pos, example, exampleAr, sitAr, sitEn]
const ph = (en: string, ar: string, useAr: string, useEn: string): Phrase => ({ en, ar, use: { ar: useAr, en: useEn } });
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const q = (prompt: Bi, options: string[]): ProQuestion => { const o = seededShuffle(options, hash(options.join('|'))); return { prompt, options: o, answer: o.indexOf(options[0]) }; };

// =====================================================================
export const TRACKS: Track[] = [
  {
    id: 'general', icon: '🏢', title: p('إنجليزية العمل العامة', 'General workplace English'),
    description: p('لأي وظيفة: المكتب، الفريق، المشاريع، المواعيد. مناسب إذا لم تحدد مجالك بعد.', 'For any job: office, team, projects, schedules. Good if you have not chosen a field yet.'),
    words: [
      ['meeting', 'اجتماع', '/ˈmiːtɪŋ/', 'ميتينج', 'n', 'The meeting is at ten.', 'الاجتماع في العاشرة.', 'عندما يجتمع الفريق لمناقشة العمل.', 'When the team gets together to talk about work.'],
      ['manager', 'مدير', '/ˈmænɪdʒər/', 'مانِجَر', 'n', 'My manager is very helpful.', 'مديري متعاون جداً.', 'للحديث عن الشخص المسؤول عنك في العمل.', 'To talk about the person in charge of you at work.'],
      ['colleague', 'زميل عمل', '/ˈkɑːliːɡ/', 'كوليج', 'n', 'This is my colleague, Omar.', 'هذا زميلي عمر.', 'عند تقديم شخص يعمل معك.', 'When you introduce someone you work with.'],
      ['team', 'فريق', '/tiːm/', 'تيم', 'n', 'Our team has five people.', 'فريقنا فيه خمسة أشخاص.', 'للحديث عن مجموعة العمل التي تنتمي لها.', 'To talk about the group you work in.'],
      ['project', 'مشروع', '/ˈprɑːdʒekt/', 'بروجِكت', 'n', 'We are working on a new project.', 'نعمل على مشروع جديد.', 'للحديث عن عمل كبير له هدف وموعد.', 'To talk about a big piece of work with a goal and a date.'],
      ['deadline', 'موعد التسليم', '/ˈdedlaɪn/', 'ديدلاين', 'n', 'The deadline is Friday.', 'موعد التسليم يوم الجمعة.', 'لآخر يوم لإنهاء عمل ما.', 'For the last day to finish a task.'],
      ['report', 'تقرير', '/rɪˈpɔːrt/', 'ريبورت', 'n', 'I will send the report today.', 'سأرسل التقرير اليوم.', 'لمستند يشرح نتائج العمل.', 'For a document that explains work results.'],
      ['schedule', 'جدول المواعيد', '/ˈskedʒuːl/', 'سكيدجول', 'n', 'Let me check my schedule.', 'دعني أراجع جدول مواعيدي.', 'قبل أن توافق على موعد.', 'Before you agree to a time.'],
      ['task', 'مهمة', '/tæsk/', 'تاسك', 'n', 'I have three tasks today.', 'لدي ثلاث مهام اليوم.', 'لعمل صغير محدد يجب إنجازه.', 'For a small, clear piece of work to do.'],
      ['salary', 'راتب', '/ˈsæləri/', 'سالاري', 'n', 'The salary is paid every month.', 'يُدفع الراتب كل شهر.', 'في المقابلات والعقود.', 'In interviews and contracts.'],
      ['email', 'بريد إلكتروني', '/ˈiːmeɪl/', 'إيميل', 'n', 'Please send me an email.', 'من فضلك أرسل لي بريداً إلكترونياً.', 'للتواصل المكتوب في العمل.', 'For written communication at work.'],
      ['company', 'شركة', '/ˈkʌmpəni/', 'كَمبَني', 'n', 'I work for a big company.', 'أعمل في شركة كبيرة.', 'لتقول أين تعمل.', 'To say where you work.'],
    ],
    terms: [
      ph('on time', 'في الموعد', 'عندما يصل شيء أو شخص في الوقت المحدد: The meeting started on time.', 'When something happens at the planned time: The meeting started on time.'),
      ph('day off', 'يوم إجازة', 'لطلب يوم راحة من العمل: Can I take a day off on Sunday?', 'To ask for a day without work: Can I take a day off on Sunday?'),
      ph('work from home', 'العمل من البيت', 'عندما لا تذهب للمكتب: I work from home on Thursdays.', "When you don't go to the office: I work from home on Thursdays."),
      ph('a quick question', 'سؤال سريع', 'لتبدأ سؤالاً بأدب: I have a quick question.', 'To start a question politely: I have a quick question.'),
      ph("I'll get back to you", 'سأرد عليك لاحقاً', 'عندما لا تعرف الإجابة الآن.', "When you don't know the answer yet."),
      ph('as soon as possible', 'في أقرب وقت ممكن', 'لشيء عاجل. تُكتب أحياناً ASAP.', 'For something urgent. Sometimes written ASAP.'),
      ph('in charge of', 'مسؤول عن', 'لتقول من المسؤول: Sara is in charge of the project.', 'To say who is responsible: Sara is in charge of the project.'),
      ph('follow up', 'يتابع', 'لتتابع موضوعاً بعد اجتماع أو رسالة: I will follow up tomorrow.', 'To check on something again later: I will follow up tomorrow.'),
    ],
    dialogue: {
      title: p('أول يوم في المكتب', 'First day at the office'),
      cast: { A: { name: 'Mr. Lee', emoji: '👨‍💼' }, B: { name: 'You', emoji: '🧑' } },
      lines: [
        l('A', 'Good morning! Welcome to the team.', 'صباح الخير! أهلاً بك في الفريق.'),
        l('B', 'Good morning. Thank you, I am happy to be here.', 'صباح الخير. شكراً، أنا سعيد لوجودي هنا.'),
        l('A', 'This is your desk, and this is your computer.', 'هذا مكتبك، وهذا حاسوبك.'),
        l('B', 'Great. What time do we start every day?', 'رائع. متى نبدأ كل يوم؟'),
        l('A', 'We start at nine. We have a team meeting on Monday.', 'نبدأ في التاسعة. لدينا اجتماع للفريق يوم الإثنين.'),
        l('B', 'Who is in charge of my project?', 'من المسؤول عن مشروعي؟'),
        l('A', 'Sara is. She will send you an email today.', 'سارة. ستُرسل لك بريداً إلكترونياً اليوم.'),
        l('B', 'Perfect. Thank you for your help.', 'ممتاز. شكراً لمساعدتك.'),
      ],
    },
  },
  {
    id: 'tech', icon: '💻', title: p('التقنية والبرمجة', 'Technology & IT'),
    description: p('للبرمجة والدعم الفني وفرق التقنية: الأنظمة والأخطاء والتحديثات.', 'For software, IT support and tech teams: systems, bugs, updates.'),
    words: [
      ['software', 'برمجيات', '/ˈsɔːftwer/', 'سوفتوير', 'n', 'We use new software at work.', 'نستخدم برمجيات جديدة في العمل.', 'للحديث عن البرامج والتطبيقات.', 'To talk about programs and apps.'],
      ['bug', 'خطأ برمجي', '/bʌɡ/', 'باج', 'n', 'There is a bug in the app.', 'يوجد خطأ في التطبيق.', 'عندما لا يعمل البرنامج كما يجب.', "When a program doesn't work as it should."],
      ['update', 'تحديث', '/ˈʌpdeɪt/', 'أب ديت', 'n', 'Please install the new update.', 'من فضلك ثبّت التحديث الجديد.', 'لنسخة جديدة من البرنامج.', 'For a new version of a program.'],
      ['password', 'كلمة المرور', '/ˈpæswɜːrd/', 'باسوورد', 'n', 'Never share your password.', 'لا تشارك كلمة مرورك أبداً.', 'عند الدخول للأنظمة.', 'When logging in to systems.'],
      ['server', 'خادم', '/ˈsɜːrvər/', 'سيرفر', 'n', 'The server is very slow today.', 'الخادم بطيء جداً اليوم.', 'للحاسوب الذي يشغّل الخدمات للجميع.', 'For the computer that runs services for everyone.'],
      ['data', 'بيانات', '/ˈdeɪtə/', 'داتا', 'n', 'We save the data every night.', 'نحفظ البيانات كل ليلة.', 'للمعلومات المحفوظة في الأنظمة.', 'For information stored in systems.'],
      ['computer', 'حاسوب', '/kəmˈpjuːtər/', 'كمبيوتر', 'n', 'My computer is not working.', 'حاسوبي لا يعمل.', 'لجهازك في العمل.', 'For your machine at work.'],
      ['install', 'يثبّت', '/ɪnˈstɔːl/', 'إنستول', 'v', 'Can you install this program?', 'هل يمكنك تثبيت هذا البرنامج؟', 'لإضافة برنامج على الجهاز.', 'To add a program to a device.'],
      ['feature', 'ميزة', '/ˈfiːtʃər/', 'فيتشر', 'n', 'The app has a new feature.', 'التطبيق فيه ميزة جديدة.', 'لشيء جديد يستطيع البرنامج فعله.', 'For something new a program can do.'],
      ['user', 'مستخدم', '/ˈjuːzər/', 'يوزر', 'n', 'The user cannot log in.', 'المستخدم لا يستطيع تسجيل الدخول.', 'للشخص الذي يستخدم النظام.', 'For the person who uses the system.'],
      ['network', 'شبكة', '/ˈnetwɜːrk/', 'نِتوورك', 'n', 'The network is down.', 'الشبكة متوقفة.', 'للإنترنت والاتصال بين الأجهزة.', 'For the internet and connections between devices.'],
      ['test', 'يختبر', '/test/', 'تِست', 'v', 'We test the app before we send it.', 'نختبر التطبيق قبل أن نرسله.', 'للتأكد أن الشيء يعمل.', 'To check that something works.'],
    ],
    terms: [
      ph('fix a bug', 'يصلح خطأً برمجياً', 'عندما تحل مشكلة في البرنامج: I fixed the bug.', 'When you solve a problem in code: I fixed the bug.'),
      ph("it doesn't work", 'لا يعمل', 'أبسط طريقة لوصف مشكلة.', 'The simplest way to describe a problem.'),
      ph('restart the computer', 'أعد تشغيل الحاسوب', 'أول نصيحة في الدعم الفني.', 'The first tip in IT support.'),
      ph('log in', 'يسجّل الدخول', 'للدخول إلى نظام بالاسم وكلمة المرور.', 'To enter a system with a name and password.'),
      ph('back up the data', 'ينسخ البيانات احتياطياً', 'لحفظ نسخة إضافية من الملفات.', 'To keep an extra copy of files.'),
      ph('the system is down', 'النظام متوقف', 'عندما لا يعمل النظام لأي أحد.', 'When the system is not working for anyone.'),
      ph('send me a screenshot', 'أرسل لي صورة للشاشة', 'لتفهم المشكلة التي يراها شخص آخر.', 'To see the problem someone else sees.'),
      ph('it works now', 'يعمل الآن', 'بعد حل المشكلة.', 'After the problem is solved.'),
    ],
    dialogue: {
      title: p('مكالمة للدعم الفني', 'A call to IT support'),
      cast: { A: { name: 'Nada (IT)', emoji: '👩‍💻' }, B: { name: 'Karim', emoji: '🧑' } },
      lines: [
        l('A', 'IT support, this is Nada. How can I help?', 'الدعم الفني، معك ندى. كيف أساعدك؟'),
        l('B', 'Hi Nada. I cannot log in to the system.', 'أهلاً ندى. لا أستطيع تسجيل الدخول إلى النظام.'),
        l('A', 'OK. Do you see an error message?', 'حسناً. هل ترى رسالة خطأ؟'),
        l('B', 'Yes. It says: wrong password.', 'نعم. مكتوب: كلمة مرور خاطئة.'),
        l('A', 'Did you change your password this week?', 'هل غيّرت كلمة مرورك هذا الأسبوع؟'),
        l('B', 'Yes, I changed it yesterday.', 'نعم، غيّرتها أمس.'),
        l('A', 'Please restart the computer and try the new password.', 'من فضلك أعد تشغيل الحاسوب وجرّب كلمة المرور الجديدة.'),
        l('B', 'It works now. Thank you!', 'يعمل الآن. شكراً!'),
      ],
    },
  },
  {
    id: 'customer', icon: '🛍️', title: p('المبيعات وخدمة العملاء', 'Sales & customer service'),
    description: p('للمحلات ومراكز الاتصال والمبيعات: الطلبات والأسعار والشكاوى.', 'For shops, call centres and sales: orders, prices, complaints.'),
    words: [
      ['customer', 'عميل', '/ˈkʌstəmər/', 'كاستَمَر', 'n', 'The customer wants a refund.', 'العميل يريد استرداد ماله.', 'للشخص الذي يشتري منك.', 'For the person who buys from you.'],
      ['price', 'سعر', '/praɪs/', 'برايس', 'n', 'The price is fifty pounds.', 'السعر خمسون جنيهاً.', 'عند الحديث عن تكلفة منتج.', 'When talking about the cost of a product.'],
      ['discount', 'خصم', '/ˈdɪskaʊnt/', 'ديسكاونت', 'n', 'We have a ten percent discount.', 'لدينا خصم عشرة بالمائة.', 'لتخفيض في السعر.', 'For a lower price.'],
      ['order', 'طلب', '/ˈɔːrdər/', 'أوردر', 'n', 'Your order is ready.', 'طلبك جاهز.', 'لما طلبه العميل.', 'For what the customer asked to buy.'],
      ['delivery', 'توصيل', '/dɪˈlɪvəri/', 'ديليفري', 'n', 'Delivery takes two days.', 'التوصيل يستغرق يومين.', 'لإرسال المنتج إلى العميل.', 'For sending the product to the customer.'],
      ['receipt', 'إيصال', '/rɪˈsiːt/', 'ريسيت', 'n', 'Here is your receipt.', 'تفضل إيصالك.', 'لورقة الدفع. حرف p لا يُنطق.', 'For the payment paper. The “p” is silent.'],
      ['refund', 'استرداد المال', '/ˈriːfʌnd/', 'ريفاند', 'n', 'Can I get a refund?', 'هل يمكنني استرداد مالي؟', 'عندما يرجع العميل منتجاً.', 'When a customer returns a product.'],
      ['product', 'منتج', '/ˈprɑːdʌkt/', 'برودَكت', 'n', 'This product is very popular.', 'هذا المنتج مطلوب جداً.', 'لأي شيء تبيعه.', 'For anything you sell.'],
      ['complaint', 'شكوى', '/kəmˈpleɪnt/', 'كومبلينت', 'n', 'We received a complaint today.', 'وصلتنا شكوى اليوم.', 'عندما يكون العميل غير راضٍ.', 'When a customer is not happy.'],
      ['offer', 'عرض', '/ˈɔːfər/', 'أوفَر', 'n', 'This offer ends on Friday.', 'هذا العرض ينتهي يوم الجمعة.', 'لسعر خاص لفترة محددة.', 'For a special price for a short time.'],
      ['available', 'متوفر', '/əˈveɪləbəl/', 'أفيلابِل', 'adj', 'Is this size available?', 'هل هذا المقاس متوفر؟', 'لتقول إن المنتج موجود للبيع.', 'To say a product is there to buy.'],
      ['service', 'خدمة', '/ˈsɜːrvɪs/', 'سيرفيس', 'n', 'Thank you for the great service.', 'شكراً على الخدمة الرائعة.', 'لطريقة مساعدة العملاء.', 'For the way you help customers.'],
    ],
    terms: [
      ph('How can I help you?', 'كيف يمكنني مساعدتك؟', 'أول جملة مع أي عميل.', 'The first sentence with any customer.'),
      ph('Let me check.', 'دعني أتحقق.', 'عندما تحتاج وقتاً لتبحث عن معلومة.', 'When you need a moment to find information.'),
      ph("I'm sorry for the problem.", 'أعتذر عن المشكلة.', 'لتهدئة عميل غاضب.', 'To calm an unhappy customer.'),
      ph('Your order number, please.', 'رقم طلبك من فضلك.', 'لتجد طلب العميل في النظام.', "To find the customer's order in the system."),
      ph('We will call you back.', 'سنتصل بك لاحقاً.', 'عندما لا يمكن حل المشكلة الآن.', "When the problem can't be solved right now."),
      ph('Thank you for waiting.', 'شكراً لانتظارك.', 'بعد أن تجعل العميل ينتظر.', 'After you make a customer wait.'),
      ph('Is there anything else?', 'هل هناك شيء آخر؟', 'قبل إنهاء المحادثة مع العميل.', 'Before you end the talk with a customer.'),
      ph('in stock', 'متوفر في المخزن', 'لتقول إن المنتج موجود: It is in stock.', 'To say a product is there: It is in stock.'),
    ],
    dialogue: {
      title: p('عميل لديه مشكلة في الطلب', 'A customer with an order problem'),
      cast: { A: { name: 'Mona (service)', emoji: '👩‍💼' }, B: { name: 'Customer', emoji: '🧔' } },
      lines: [
        l('A', 'Good afternoon. How can I help you?', 'مساء الخير. كيف يمكنني مساعدتك؟'),
        l('B', 'Hello. My order is late. It did not arrive.', 'أهلاً. طلبي متأخر. لم يصل.'),
        l('A', "I'm sorry for the problem. Your order number, please.", 'أعتذر عن المشكلة. رقم طلبك من فضلك.'),
        l('B', 'It is four, five, two, nine.', 'إنه أربعة، خمسة، اثنان، تسعة.'),
        l('A', 'Thank you. Let me check. The delivery is tomorrow morning.', 'شكراً. دعني أتحقق. التوصيل غداً صباحاً.'),
        l('B', 'OK. Can I get a discount for the delay?', 'حسناً. هل يمكنني الحصول على خصم بسبب التأخير؟'),
        l('A', 'Yes, we can give you ten percent. Is there anything else?', 'نعم، يمكننا إعطاؤك عشرة بالمائة. هل هناك شيء آخر؟'),
        l('B', 'No, thank you. That is great service.', 'لا، شكراً. هذه خدمة رائعة.'),
      ],
    },
  },
  {
    id: 'health', icon: '🩺', title: p('الطب والصحة', 'Medicine & health'),
    description: p('للمستشفيات والعيادات والصيدليات: المرضى والمواعيد والأدوية.', 'For hospitals, clinics and pharmacies: patients, appointments, medicine.'),
    words: [
      ['patient', 'مريض', '/ˈpeɪʃənt/', 'بيشِنت', 'n', 'The patient is waiting.', 'المريض ينتظر.', 'للشخص الذي يتلقى العلاج.', 'For the person who gets treatment.'],
      ['nurse', 'ممرض / ممرضة', '/nɜːrs/', 'نيرس', 'n', 'The nurse will help you.', 'الممرضة ستساعدك.', 'لمن يعتني بالمرضى مع الطبيب.', 'For the person who cares for patients with the doctor.'],
      ['medicine', 'دواء', '/ˈmedɪsɪn/', 'ميديسِن', 'n', 'Take this medicine after food.', 'خذ هذا الدواء بعد الأكل.', 'عند وصف العلاج.', 'When describing treatment.'],
      ['pain', 'ألم', '/peɪn/', 'بين', 'n', 'I have pain in my back.', 'لدي ألم في ظهري.', 'عندما يصف المريض ما يشعر به.', 'When a patient says how they feel.'],
      ['appointment', 'موعد', '/əˈpɔɪntmənt/', 'أبوينتمِنت', 'n', 'Your appointment is at four.', 'موعدك في الرابعة.', 'لحجز وقت مع الطبيب.', 'For booking a time with the doctor.'],
      ['fever', 'حُمّى / حرارة', '/ˈfiːvər/', 'فيفَر', 'n', 'The child has a fever.', 'الطفل عنده حرارة.', 'عندما ترتفع حرارة الجسم.', 'When body temperature is high.'],
      ['prescription', 'وصفة طبية', '/prɪˈskrɪpʃən/', 'بريسكريبشِن', 'n', 'You need a prescription for this.', 'تحتاج وصفة طبية لهذا.', 'لورقة الطبيب لصرف الدواء.', "For the doctor's paper to get medicine."],
      ['pharmacy', 'صيدلية', '/ˈfɑːrməsi/', 'فارمَسي', 'n', 'The pharmacy is on the first floor.', 'الصيدلية في الطابق الأول.', 'لمكان صرف الأدوية.', 'For the place to get medicine.'],
      ['emergency', 'طوارئ', '/ɪˈmɜːrdʒənsi/', 'إيمِرجِنسي', 'n', 'Call this number in an emergency.', 'اتصل بهذا الرقم في حالة الطوارئ.', 'لحالة خطيرة وعاجلة.', 'For a serious, urgent situation.'],
      ['blood', 'دم', '/blʌd/', 'بلَد', 'n', 'We need a blood test.', 'نحتاج تحليل دم.', 'في التحاليل والفحوصات.', 'In tests and check-ups.'],
      ['headache', 'صداع', '/ˈhedeɪk/', 'هِديك', 'n', 'I have a bad headache.', 'لدي صداع شديد.', 'لألم في الرأس.', 'For pain in the head.'],
      ['healthy', 'صحي / بصحة جيدة', '/ˈhelθi/', 'هِلثي', 'adj', 'Eat healthy food.', 'تناول طعاماً صحياً.', 'لنصائح الصحة.', 'For health advice.'],
    ],
    terms: [
      ph('How do you feel?', 'كيف تشعر؟', 'أول سؤال للمريض.', 'The first question for a patient.'),
      ph('Where does it hurt?', 'أين يؤلمك؟', 'لتعرف مكان الألم.', 'To find where the pain is.'),
      ph('twice a day', 'مرتين في اليوم', 'لشرح مواعيد الدواء.', 'To explain when to take medicine.'),
      ph('make an appointment', 'يحجز موعداً', 'لحجز وقت مع الطبيب.', 'To book a time with the doctor.'),
      ph('Do you have any allergies?', 'هل لديك حساسية من شيء؟', 'قبل إعطاء أي دواء.', 'Before giving any medicine.'),
      ph('Lie down, please.', 'استلقِ من فضلك.', 'أثناء الفحص.', 'During an examination.'),
      ph('Get well soon!', 'أتمنى لك الشفاء العاجل!', 'عند وداع المريض.', 'When saying goodbye to a patient.'),
      ph('fill in this form', 'املأ هذه الاستمارة', 'في الاستقبال عند التسجيل.', 'At reception when registering.'),
    ],
    dialogue: {
      title: p('مريض في الاستقبال', 'A patient at reception'),
      cast: { A: { name: 'Nurse Huda', emoji: '👩‍⚕️' }, B: { name: 'Patient', emoji: '🧑' } },
      lines: [
        l('A', 'Hello. Do you have an appointment?', 'أهلاً. هل لديك موعد؟'),
        l('B', 'No, I do not. I have a bad headache and a fever.', 'لا. لدي صداع شديد وحرارة.'),
        l('A', "I'm sorry. Please fill in this form.", 'آسفة لذلك. من فضلك املأ هذه الاستمارة.'),
        l('B', 'OK. Do I need to wait long?', 'حسناً. هل يجب أن أنتظر طويلاً؟'),
        l('A', 'About twenty minutes. Do you have any allergies?', 'حوالي عشرين دقيقة. هل لديك حساسية من شيء؟'),
        l('B', 'No, I do not.', 'لا.'),
        l('A', 'Good. The doctor will see you soon. Please sit here.', 'جيد. الطبيب سيراك قريباً. تفضل اجلس هنا.'),
        l('B', 'Thank you very much.', 'شكراً جزيلاً.'),
      ],
    },
  },
];

// =====================================================================
export const UNITS: Unit[] = [
  {
    id: 'colleagues', icon: '☕', tutor: 'pro-colleagues', title: p('المحادثة مع الزملاء', 'Talking with colleagues'),
    goal: p('تتحدث مع زملائك بلطف: التحية، طلب المساعدة، والشكر.', 'Chat politely with colleagues: greetings, asking for help, thanking.'),
    phrases: [
      ph('How was your weekend?', 'كيف كانت عطلتك؟', 'يوم الأحد أو الإثنين صباحاً مع زميل.', 'On the first work day of the week with a colleague.'),
      ph('Do you want a coffee?', 'هل تريد قهوة؟', 'لتكون ودوداً في استراحة العمل.', 'To be friendly at a break.'),
      ph('Can you help me with this?', 'هل يمكنك مساعدتي في هذا؟', 'عندما تحتاج مساعدة زميل في مهمة.', 'When you need a colleague to help with a task.'),
      ph('Thanks for your help.', 'شكراً لمساعدتك.', 'بعد أن يساعدك زميل.', 'After a colleague helps you.'),
      ph('See you at lunch.', 'أراك في الغداء.', 'عندما تتفق على لقاء زميل في استراحة الغداء.', 'When you plan to meet a colleague at lunch.'),
      ph('Have a good evening!', 'أتمنى لك مساءً سعيداً!', 'عند مغادرة العمل في آخر اليوم.', 'When you leave work at the end of the day.'),
    ],
    dialogue: {
      cast: { A: { name: 'Sara', emoji: '👩' }, B: { name: 'Ali', emoji: '🧑' } },
      lines: [
        l('A', 'Good morning, Ali! How was your weekend?', 'صباح الخير يا علي! كيف كانت عطلتك؟'),
        l('B', 'It was great, thanks. I visited my family.', 'كانت رائعة، شكراً. زرت عائلتي.'),
        l('A', 'Nice! Do you want a coffee?', 'جميل! هل تريد قهوة؟'),
        l('B', 'Yes, please. Can you help me with the report later?', 'نعم، من فضلك. هل يمكنك مساعدتي في التقرير لاحقاً؟'),
        l('A', 'Of course. I am free after eleven.', 'بالتأكيد. أنا متفرغة بعد الحادية عشرة.'),
        l('B', 'Thanks for your help. See you at lunch.', 'شكراً لمساعدتك. أراكِ في الغداء.'),
      ],
    },
    questions: [
      q(p('ماذا فعل علي في العطلة؟', 'What did Ali do at the weekend?'), ['زار عائلته', 'سافر إلى الخارج', 'عمل في المكتب']),
      q(p('بماذا يحتاج علي مساعدة؟', 'What does Ali need help with?'), ['التقرير', 'الحاسوب', 'الاجتماع']),
      q(p('متى ستكون سارة متفرغة؟', 'When is Sara free?'), ['بعد الحادية عشرة', 'بعد الغداء', 'غداً']),
    ],
  },
  {
    id: 'meetings', icon: '🗓️', tutor: 'pro-meetings', title: p('الاجتماعات', 'Meetings'),
    goal: p('تشارك في اجتماع: توافق، تسأل، وتطلب التكرار.', 'Take part in a meeting: agree, ask, and ask for repetition.'),
    phrases: [
      ph("Let's start the meeting.", 'لنبدأ الاجتماع.', 'عندما تدير الاجتماع وتريد البدء.', 'When you lead the meeting and want to begin.'),
      ph('Can everyone hear me?', 'هل يسمعني الجميع؟', 'في بداية اجتماع عبر الإنترنت.', 'At the start of an online meeting.'),
      ph('I agree with you.', 'أتفق معك.', 'عندما توافق على رأي زميل.', "When you agree with a colleague's idea."),
      ph('I have a question.', 'لدي سؤال.', 'لتطلب الكلمة بأدب.', 'To ask to speak politely.'),
      ph('Can you repeat that, please?', 'هل يمكنك تكرار ذلك من فضلك؟', 'عندما لم تسمع أو لم تفهم.', "When you didn't hear or understand."),
      ph("Let's finish here. Thank you, everyone.", 'لننتهِ هنا. شكراً للجميع.', 'لإنهاء الاجتماع.', 'To end the meeting.'),
    ],
    dialogue: {
      cast: { A: { name: 'Manager', emoji: '👨‍💼' }, B: { name: 'Lina', emoji: '👩' } },
      lines: [
        l('A', "Good morning, everyone. Let's start the meeting.", 'صباح الخير جميعاً. لنبدأ الاجتماع.'),
        l('A', 'Our new project starts next week. The deadline is in May.', 'مشروعنا الجديد يبدأ الأسبوع القادم. موعد التسليم في مايو.'),
        l('B', 'I have a question. Who is in charge of the project?', 'لدي سؤال. من المسؤول عن المشروع؟'),
        l('A', 'Omar is. He will send the plan on Monday.', 'عمر. سيرسل الخطة يوم الإثنين.'),
        l('B', 'Can you repeat that, please? Monday or Tuesday?', 'هل يمكنك تكرار ذلك من فضلك؟ الإثنين أم الثلاثاء؟'),
        l('A', "Monday. OK, let's finish here. Thank you, everyone.", 'الإثنين. حسناً، لننتهِ هنا. شكراً للجميع.'),
      ],
    },
    questions: [
      q(p('متى يبدأ المشروع الجديد؟', 'When does the new project start?'), ['الأسبوع القادم', 'اليوم', 'في مايو']),
      q(p('من المسؤول عن المشروع؟', 'Who is in charge of the project?'), ['عمر', 'لينا', 'المدير']),
      q(p('لماذا طلبت لينا التكرار؟', 'Why did Lina ask for repetition?'), ['لم تتأكد من اليوم', 'لم تسمع اسم المشروع', 'أرادت إنهاء الاجتماع']),
    ],
  },
  {
    id: 'problems', icon: '🛠️', tutor: 'pro-problems', title: p('شرح المشكلات', 'Explaining problems'),
    goal: p('تشرح مشكلة بوضوح: ما هي، ومتى بدأت، وماذا جربت.', 'Explain a problem clearly: what it is, when it started, what you tried.'),
    phrases: [
      ph('There is a problem with the printer.', 'توجد مشكلة في الطابعة.', 'لتبدأ شرح أي مشكلة.', 'To start explaining any problem.'),
      ph("It doesn't work.", 'لا يعمل.', 'أبسط وصف لشيء معطل.', 'The simplest way to say something is broken.'),
      ph('It started this morning.', 'بدأت هذا الصباح.', 'لتقول متى بدأت المشكلة.', 'To say when the problem started.'),
      ph('I tried to restart it, but it still does not work.', 'حاولت إعادة تشغيله، لكنه ما زال لا يعمل.', 'لتقول ماذا جربت.', 'To say what you tried.'),
      ph('Can you fix it today?', 'هل يمكنك إصلاحه اليوم؟', 'لتسأل عن موعد الحل.', 'To ask when it will be fixed.'),
      ph('It is urgent.', 'إنه أمر عاجل.', 'عندما تحتاج حلاً سريعاً.', 'When you need a quick solution.'),
    ],
    dialogue: {
      cast: { A: { name: 'Omar', emoji: '🧑' }, B: { name: 'Technician', emoji: '👷' } },
      lines: [
        l('A', 'Hello. There is a problem with the printer.', 'أهلاً. توجد مشكلة في الطابعة.'),
        l('B', 'OK. What is the problem?', 'حسناً. ما المشكلة؟'),
        l('A', "It doesn't print. It started this morning.", 'لا تطبع. بدأت هذا الصباح.'),
        l('B', 'Did you try to restart it?', 'هل حاولت إعادة تشغيلها؟'),
        l('A', 'Yes, I tried, but it still does not work. It is urgent.', 'نعم حاولت، لكنها ما زالت لا تعمل. إنه أمر عاجل.'),
        l('B', 'I understand. I will come in ten minutes.', 'أفهم. سآتي خلال عشر دقائق.'),
      ],
    },
    questions: [
      q(p('ما المشكلة؟', 'What is the problem?'), ['الطابعة لا تطبع', 'الحاسوب بطيء', 'الإنترنت متوقف']),
      q(p('متى بدأت المشكلة؟', 'When did the problem start?'), ['هذا الصباح', 'أمس', 'الأسبوع الماضي']),
      q(p('متى سيأتي الفني؟', 'When will the technician come?'), ['خلال عشر دقائق', 'غداً', 'بعد الغداء']),
    ],
  },
  {
    id: 'questions', icon: '❓', tutor: 'pro-questions', title: p('طرح الأسئلة المهنية', 'Asking work questions'),
    goal: p('تسأل عن المواعيد والمسؤوليات وطريقة العمل بأدب.', 'Ask politely about times, responsibilities and how to do things.'),
    phrases: [
      ph('What time is the meeting?', 'متى الاجتماع؟', 'لتعرف موعد الاجتماع.', 'To find out the meeting time.'),
      ph('Who is responsible for this?', 'من المسؤول عن هذا؟', 'لتعرف من تسأل عن موضوع.', 'To know who to ask about something.'),
      ph('When is the deadline?', 'متى موعد التسليم؟', 'لتعرف آخر موعد للعمل.', 'To know the last day for the work.'),
      ph('How can I do this?', 'كيف يمكنني فعل هذا؟', 'عندما تحتاج شرحاً لمهمة.', 'When you need a task explained.'),
      ph('Can you explain it again?', 'هل يمكنك شرحها مرة أخرى؟', 'عندما لم تفهم الشرح الأول.', "When you didn't understand the first time."),
      ph('Is it urgent?', 'هل هو عاجل؟', 'لتعرف أولوية المهمة.', 'To know how important a task is now.'),
    ],
    dialogue: {
      cast: { A: { name: 'You', emoji: '🧑' }, B: { name: 'Sara', emoji: '👩‍💼' } },
      lines: [
        l('A', 'Sara, I have a quick question. Who is responsible for the new report?', 'سارة، لدي سؤال سريع. من المسؤول عن التقرير الجديد؟'),
        l('B', 'You are! I sent you an email this morning.', 'أنت! أرسلت لك بريداً هذا الصباح.'),
        l('A', 'Oh, OK. When is the deadline?', 'أوه، حسناً. متى موعد التسليم؟'),
        l('B', 'Thursday at five.', 'الخميس في الخامسة.'),
        l('A', 'Is it urgent? I also have the sales task.', 'هل هو عاجل؟ لدي أيضاً مهمة المبيعات.'),
        l('B', 'Yes, the report is first. The sales task can wait.', 'نعم، التقرير أولاً. مهمة المبيعات يمكنها الانتظار.'),
      ],
    },
    questions: [
      q(p('من المسؤول عن التقرير الجديد؟', 'Who is responsible for the new report?'), ['المتحدث نفسه', 'سارة', 'المدير']),
      q(p('متى موعد التسليم؟', 'When is the deadline?'), ['الخميس في الخامسة', 'الإثنين صباحاً', 'غداً في التاسعة']),
      q(p('ما المهمة الأهم الآن؟', 'Which task is first?'), ['التقرير', 'مهمة المبيعات', 'البريد الإلكتروني']),
    ],
  },
  {
    id: 'phone', icon: '📞', tutor: 'pro-phone', title: p('المكالمات الهاتفية', 'Phone calls'),
    goal: p('تبدأ مكالمة عمل، تطلب شخصاً، وتترك رسالة.', 'Start a work call, ask for someone, and leave a message.'),
    phrases: [
      ph('Hello, this is Ahmed from Star Company.', 'مرحباً، معك أحمد من شركة ستار.', 'لتعرّف بنفسك في بداية المكالمة.', 'To introduce yourself at the start of a call.'),
      ph('Can I speak to Ms. Sara, please?', 'هل يمكنني التحدث مع الأستاذة سارة من فضلك؟', 'لتطلب شخصاً معيناً.', 'To ask for a specific person.'),
      ph('Just a moment, please.', 'لحظة من فضلك.', 'عندما تجعل المتصل ينتظر قليلاً.', 'When you ask the caller to wait a little.'),
      ph('She is not here right now.', 'هي غير موجودة الآن.', 'عندما يكون الشخص المطلوب غائباً.', 'When the person is not there.'),
      ph('Can I leave a message?', 'هل يمكنني ترك رسالة؟', 'عندما لا تجد الشخص الذي تريده.', "When you can't reach the person you want."),
      ph('Can you call me back?', 'هل يمكنك معاودة الاتصال بي؟', 'لتطلب أن يتصلوا بك لاحقاً.', 'To ask them to call you later.'),
    ],
    dialogue: {
      cast: { A: { name: 'Reception', emoji: '☎️' }, B: { name: 'Ahmed', emoji: '🧑' } },
      lines: [
        l('A', 'Good morning, Blue Bank. How can I help you?', 'صباح الخير، البنك الأزرق. كيف أساعدك؟'),
        l('B', 'Hello, this is Ahmed from Star Company. Can I speak to Ms. Sara, please?', 'مرحباً، معك أحمد من شركة ستار. هل يمكنني التحدث مع الأستاذة سارة؟'),
        l('A', 'Just a moment, please. Sorry, she is not here right now.', 'لحظة من فضلك. آسفة، هي غير موجودة الآن.'),
        l('B', 'Can I leave a message?', 'هل يمكنني ترك رسالة؟'),
        l('A', 'Of course.', 'بالتأكيد.'),
        l('B', 'Please ask her to call me back. My number is zero one two, three four five.', 'من فضلك اطلبي منها أن تعاود الاتصال بي. رقمي صفر واحد اثنان، ثلاثة أربعة خمسة.'),
      ],
    },
    questions: [
      q(p('من يتصل؟', 'Who is calling?'), ['أحمد من شركة ستار', 'سارة من البنك', 'موظف الاستقبال']),
      q(p('لماذا لم يتحدث مع سارة؟', "Why didn't he speak to Sara?"), ['لأنها غير موجودة', 'لأن الخط مشغول', 'لأنها في اجتماع']),
      q(p('ماذا طلب أحمد في رسالته؟', 'What did Ahmed ask in his message?'), ['أن تعاود الاتصال به', 'أن ترسل بريداً', 'أن تأتي لمكتبه']),
    ],
  },
  {
    id: 'interviews', icon: '🤝', tutor: 'pro-interview', title: p('المقابلات الشخصية', 'Job interviews'),
    goal: p('تجيب عن أسئلة مقابلة العمل الأساسية بثقة وبجمل بسيطة.', 'Answer basic job-interview questions confidently in simple sentences.'),
    phrases: [
      ph('Tell me about yourself.', 'حدثني عن نفسك.', 'أشهر سؤال في بداية أي مقابلة.', 'The most common first question in an interview.'),
      ph('I have two years of experience.', 'لدي خبرة سنتين.', 'لتقول مدة خبرتك.', 'To say how long you have worked.'),
      ph('I am a fast learner.', 'أتعلم بسرعة.', 'لتذكر نقطة قوة.', 'To mention a strength.'),
      ph('I work well in a team.', 'أعمل جيداً ضمن فريق.', 'لتقول إنك متعاون.', 'To say you cooperate well.'),
      ph('Why do you want this job?', 'لماذا تريد هذه الوظيفة؟', 'سؤال يسأله المحاور عن دافعك.', 'An interviewer asks about your reason.'),
      ph('Do you have any questions for us?', 'هل لديك أي أسئلة لنا؟', 'في نهاية المقابلة — جهّز سؤالاً!', 'At the end of the interview — prepare one!'),
    ],
    dialogue: {
      cast: { A: { name: 'Interviewer', emoji: '👩‍💼' }, B: { name: 'Karim', emoji: '🧑' } },
      lines: [
        l('A', 'Hello, Karim. Please sit down. Tell me about yourself.', 'أهلاً يا كريم. تفضل اجلس. حدثني عن نفسك.'),
        l('B', 'I am Karim. I am from Cairo. I have two years of experience in sales.', 'أنا كريم. أنا من القاهرة. لدي خبرة سنتين في المبيعات.'),
        l('A', 'Why do you want this job?', 'لماذا تريد هذه الوظيفة؟'),
        l('B', 'I like your company, and I want to learn more.', 'أحب شركتكم، وأريد أن أتعلم أكثر.'),
        l('A', 'What are your strengths?', 'ما نقاط قوتك؟'),
        l('B', 'I am a fast learner, and I work well in a team.', 'أتعلم بسرعة، وأعمل جيداً ضمن فريق.'),
        l('A', 'Great. Do you have any questions for us?', 'رائع. هل لديك أي أسئلة لنا؟'),
        l('B', 'Yes. What are the working hours?', 'نعم. ما ساعات العمل؟'),
      ],
    },
    questions: [
      q(p('كم سنة خبرة لدى كريم؟', 'How many years of experience does Karim have?'), ['سنتان', 'خمس سنوات', 'لا يوجد']),
      q(p('في أي مجال عمل كريم؟', 'What field did Karim work in?'), ['المبيعات', 'التقنية', 'الطب']),
      q(p('ماذا سأل كريم في النهاية؟', 'What did Karim ask at the end?'), ['عن ساعات العمل', 'عن الراتب', 'عن الإجازات']),
    ],
  },
  {
    id: 'customers', icon: '🙋', tutor: 'pro-customers', title: p('التعامل مع العملاء', 'Dealing with customers'),
    goal: p('تستقبل العميل، تفهم طلبه، تعتذر عن المشكلة، وتنهي بلطف.', "Welcome a customer, understand the request, apologise, and close politely."),
    phrases: [
      ph('Welcome! How can I help you?', 'أهلاً بك! كيف يمكنني مساعدتك؟', 'عندما يأتي عميل أو يتصل.', 'When a customer arrives or calls.'),
      ph('Let me check for you.', 'دعني أتحقق لك.', 'عندما تبحث عن معلومة للعميل.', 'When you look up information for the customer.'),
      ph("I'm sorry for the problem.", 'أعتذر عن المشكلة.', 'عندما يشتكي العميل.', 'When the customer complains.'),
      ph('We will fix it as soon as possible.', 'سنصلحها في أقرب وقت ممكن.', 'لتطمئن العميل.', 'To reassure the customer.'),
      ph('Thank you for your patience.', 'شكراً لصبرك.', 'بعد أن ينتظر العميل.', 'After the customer waits.'),
      ph('Is there anything else I can do?', 'هل هناك شيء آخر يمكنني فعله؟', 'قبل إنهاء الحديث.', 'Before you finish.'),
    ],
    dialogue: {
      cast: { A: { name: 'You', emoji: '🧑‍💼' }, B: { name: 'Customer', emoji: '👩' } },
      lines: [
        l('A', 'Welcome! How can I help you?', 'أهلاً بك! كيف يمكنني مساعدتك؟'),
        l('B', 'I bought this phone last week, but it does not charge.', 'اشتريت هذا الهاتف الأسبوع الماضي، لكنه لا يشحن.'),
        l('A', "I'm sorry for the problem. Do you have the receipt?", 'أعتذر عن المشكلة. هل معك الإيصال؟'),
        l('B', 'Yes, here it is.', 'نعم، تفضل.'),
        l('A', 'Thank you. Let me check for you. We can change it today.', 'شكراً. دعني أتحقق لك. يمكننا استبداله اليوم.'),
        l('B', 'Great, thank you!', 'رائع، شكراً!'),
        l('A', 'Thank you for your patience. Is there anything else I can do?', 'شكراً لصبرك. هل هناك شيء آخر يمكنني فعله؟'),
      ],
    },
    questions: [
      q(p('ما مشكلة الهاتف؟', "What is wrong with the phone?"), ['لا يشحن', 'الشاشة مكسورة', 'لا يتصل']),
      q(p('ماذا طلب الموظف من العميلة؟', 'What did the employee ask for?'), ['الإيصال', 'رقم الهاتف', 'كلمة المرور']),
      q(p('ما الحل؟', 'What is the solution?'), ['استبدال الهاتف اليوم', 'استرداد المال', 'إصلاحه بعد أسبوع']),
    ],
  },
  {
    id: 'emails', icon: '✉️', tutor: null, title: p('كتابة الرسائل المهنية', 'Writing work emails'),
    goal: p('تكتب رسالة عمل قصيرة: تحية، سبب الرسالة، طلب واضح، وخاتمة مهذبة.', 'Write a short work email: greeting, purpose, a clear request, and a polite closing.'),
    phrases: [
      ph('Dear Mr. Lee,', 'عزيزي السيد لي،', 'بداية رسمية للرسالة.', 'A formal start of an email.'),
      ph('I am writing to ask about the meeting.', 'أكتب لأسأل عن الاجتماع.', 'لتقول سبب الرسالة في أول سطر.', 'To say why you are writing in the first line.'),
      ph('Please find the report attached.', 'تجد التقرير مرفقاً.', 'عندما ترفق ملفاً بالرسالة.', 'When you attach a file.'),
      ph('Could you please send me the file?', 'هل يمكنك من فضلك إرسال الملف لي؟', 'لطلب شيء بأدب.', 'To ask for something politely.'),
      ph('Thank you for your help.', 'شكراً لمساعدتك.', 'قبل الخاتمة.', 'Before the closing.'),
      ph('Best regards,', 'مع أطيب التحيات،', 'خاتمة مهذبة قبل اسمك.', 'A polite closing before your name.'),
    ],
    dialogue: {
      title: p('رسالة نموذجية', 'A model email'),
      cast: { A: { name: 'Email', emoji: '✉️' } },
      lines: [
        l('A', 'Dear Mr. Lee,', 'عزيزي السيد لي،'),
        l('A', 'I am writing to ask for a day off on Sunday.', 'أكتب لأطلب يوم إجازة يوم الأحد.'),
        l('A', 'I have a family appointment in the morning.', 'لدي موعد عائلي في الصباح.'),
        l('A', 'I will finish my tasks before Thursday.', 'سأنهي مهامي قبل الخميس.'),
        l('A', 'Thank you for your help.', 'شكراً لمساعدتك.'),
        l('A', 'Best regards, Ahmed', 'مع أطيب التحيات، أحمد'),
      ],
    },
    questions: [
      q(p('ما سبب الرسالة؟', 'Why is Ahmed writing?'), ['ليطلب يوم إجازة', 'ليرسل تقريراً', 'ليشتكي من مشكلة']),
      q(p('أي جملة تُستخدم لإرفاق ملف؟', 'Which sentence is used to attach a file?'), ['Please find the report attached.', 'Best regards,', 'Dear Mr. Lee,']),
      q(p('أين تكتب «Best regards»؟', 'Where do you write “Best regards”?'), ['في آخر الرسالة قبل اسمك', 'في أول الرسالة', 'في عنوان الرسالة']),
    ],
    writingTasks: [
      { id: 'day-off', prompt: p('اكتب رسالة لمديرك (السيد لي) تطلب فيها يوم إجازة يوم الخميس، واذكر السبب.', 'Write to your manager (Mr. Lee) asking for a day off on Thursday, and give the reason.'), keywords: ['day off', 'thursday'] },
      { id: 'report', prompt: p('اكتب رسالة لزميلتك سارة ترسل فيها التقرير الأسبوعي مرفقاً وتطلب رأيها.', 'Write to your colleague Sara sending the weekly report as an attachment and asking for her opinion.'), keywords: ['report', 'attached'] },
      { id: 'customer', prompt: p('اكتب رسالة لعميل تعتذر فيها عن تأخر طلبه وتخبره بموعد التوصيل الجديد.', "Write to a customer apologising for a late order and giving the new delivery date."), keywords: ['sorry', 'order'] },
    ],
  },
];

export const trackById = (id: unknown): Track => TRACKS.find((t) => t.id === id) || TRACKS[0];
export const unitById = (id: unknown): Unit | null => UNITS.find((u) => u.id === id) || null;

/** Words of every track as word-bank entries (topic "professional", tagged with their track). */
export const PRO_WORD_ROWS = TRACKS.flatMap((t) => t.words.map((w) => ({ track: t.id, row: w })));
