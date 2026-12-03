/** Light-hearted lines shown while something takes a moment. Short, kind, never about money or the order being at risk. */
export const FUNNY: Record<'en' | 'ar', string[]> = {
  en: ['Warming up the packing tape…', 'Asking the shelves nicely…', 'Counting every last item…', 'Teaching the boxes to behave…', 'Polishing the checkout button…', 'Almost there, hang tight…', 'Fetching the good stuff…', 'Making sure nothing is missing…'],
  ar: ['نسخّن شريط التغليف…', 'نكلّم الرفوف بلطف…', 'نعدّ كل قطعة…', 'نرتّب الصناديق…', 'نلمّع زر الشراء…', 'قربنا نخلّص، لحظة…', 'نجيب لك الأحلى…', 'نتأكد ما ينقص شي…'],
};
export const funnyLine = (lang: 'en' | 'ar', i: number) => FUNNY[lang][((i % FUNNY[lang].length) + FUNNY[lang].length) % FUNNY[lang].length];
