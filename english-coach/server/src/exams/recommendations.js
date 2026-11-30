/** Learning advice per skill (shown when a skill scores under 80 %), with the app page that helps most. */
const r = (ar, en, link, linkLabel) => ({ advice: { ar, en }, link, linkLabel });

export const RECOMMENDATIONS = {
  listening: r(
    'استمع كل يوم 10 دقائق: شاهد فيديو من مستواك بسرعة 0.75× مع الترجمة الإنجليزية فقط، وكرر كل جملة بزر ↻ قبل أن تنظر للترجمة العربية.',
    'Listen 10 minutes a day: watch a video at your level at 0.75× with English subtitles only, and repeat each sentence (↻) before checking the Arabic.',
    '/videos', { ar: 'الفيديوهات', en: 'Videos' },
  ),
  vocabulary: r(
    'راجع كلماتك يومياً من «المراجعة الذكية»: الكلمات التي أخطأت فيها أصبحت مستحقة للمراجعة اليوم. قل كل كلمة بصوت عالٍ مع مثالها.',
    'Review your words daily in “Smart review”: the words you missed are due today. Say each word out loud with its example.',
    '/words/review', { ar: 'المراجعة الذكية', en: 'Smart review' },
  ),
  sentences: r(
    'اقرأ نص دروسك السابقة جملةً جملة وترجمها في ذهنك، ثم أعد الدروس المذكورة في «دروس تحتاج إلى إعادة».',
    'Re-read your past lessons sentence by sentence and translate them in your head, then redo the lessons listed under “Lessons to redo”.',
    '/lesson', { ar: 'الدروس اليومية', en: 'Daily lessons' },
  ),
  conversation: r(
    'تحدث مع المدرس الذكي 20 دقيقة في سيناريو «التعارف» أو «الحياة اليومية»، وأجب بجمل كاملة قصيرة بدلاً من كلمة واحدة.',
    'Talk with the AI tutor for 20 minutes in “Meeting someone” or “Daily life”, and answer with short full sentences instead of single words.',
    '/tutor', { ar: 'المدرس الذكي', en: 'AI tutor' },
  ),
  pronunciation: r(
    'استمع للجملة ببطء ثم كررها 3 مرات. استخدم زر «جرّب نطقها» مع المدرس، وركّز على الكلمات التي ظهرت باللون الأحمر.',
    'Listen to the sentence slowly, then repeat it 3 times. Use “Try saying it” with the tutor and focus on the words shown in red.',
    '/tutor', { ar: 'المدرس الذكي', en: 'AI tutor' },
  ),
  expressions: r(
    'تعلّم التعبيرات مع مواقفها: افتح دفتر الكلمات، وصفِّ «الأسئلة والعبارات المفيدة»، واقرأ «متى تستخدمها؟» لكل تعبير.',
    'Learn expressions with their situations: open the word notebook, filter “Questions & useful phrases”, and read “When to use it” for each one.',
    '/words/notebook?topic=phrases', { ar: 'دفتر الكلمات', en: 'Word notebook' },
  ),
};
