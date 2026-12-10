/** A short math tip or quote for the student home page. One per day, the same for everyone. */
export const MATH_TIPS: { ar: string; en: string }[] = [
  { ar: "قبل حساب أي نهاية، جرّب التعويض المباشر أولًا. إذا ظهر لك 0/0 فحلّل أو اضرب في المرافق.", en: "Before any limit, try direct substitution first. If you get 0/0, factor or multiply by the conjugate." },
  { ar: "في قاعدة السلسلة: اشتق الدالة الخارجية واترك الداخلية كما هي، ثم اضرب في مشتقة الداخلية.", en: "Chain rule: differentiate the outer function, keep the inner one, then multiply by the inner derivative." },
  { ar: "log(a·b) = log a + log b. اللوغاريتم يحوّل الضرب إلى جمع، وهذا سر قوته.", en: "log(ab) = log a + log b. Logarithms turn multiplication into addition: that is their power." },
  { ar: "π راديان = 180°. للتحويل من درجات إلى راديان اضرب في π/180.", en: "π radians = 180°. To convert degrees to radians, multiply by π/180." },
  { ar: "ارسم دائمًا شكلًا تقريبيًا للمسألة، فالرسم يكشف نصف الحل.", en: "Always sketch the problem. A drawing often reveals half the solution." },
  { ar: "sin²x + cos²x = 1 هي أهم متطابقة مثلثية، احفظها جيدًا واشتق منها الباقي.", en: "sin²x + cos²x = 1 is the key trig identity. Learn it well and derive the others from it." },
  { ar: "«الرياضيات ليست عن الأرقام أو المعادلات، بل عن الفهم.» ويليام ثرستون", en: "“Mathematics is not about numbers, equations or algorithms: it is about understanding.” William Thurston" },
  { ar: "تحقّق من إجابتك بالتعويض في المعادلة الأصلية، خصوصًا في المعادلات اللوغاريتمية والجذرية.", en: "Check your answer by substituting into the original equation, especially for log and radical equations." },
  { ar: "مشتقة eˣ هي eˣ نفسها، ومشتقة ln x هي 1/x.", en: "The derivative of eˣ is eˣ itself, and the derivative of ln x is 1/x." },
  { ar: "الدالة متصلة عند a إذا كانت f(a) معرّفة والنهاية موجودة وتساوي f(a).", en: "f is continuous at a when f(a) is defined, the limit exists, and it equals f(a)." },
  { ar: "الخطأ خطوة في طريق الفهم. راجع أخطاءك في الاختبارات القصيرة فهي أفضل معلّم.", en: "A mistake is a step towards understanding. Review your quiz mistakes: they are your best teacher." },
  { ar: "«لا يوجد طريق ملكي إلى الهندسة.» إقليدس. التدريب اليومي هو الطريق.", en: "“There is no royal road to geometry.” Euclid. Daily practice is the road." },
  { ar: "في التوزيع الطبيعي: حوالي 68% من القيم تقع ضمن انحراف معياري واحد من الوسط.", en: "In a normal distribution about 68% of values lie within one standard deviation of the mean." },
  { ar: "قاعدة القسمة: (u/v)′ = (u′v − uv′) / v². تذكّرها: «تحت في مشتقة فوق ناقص فوق في مشتقة تحت».", en: "Quotient rule: (u/v)′ = (u′v − uv′) / v²: low d-high minus high d-low, over low squared." },
  { ar: "15 دقيقة من المراجعة يوميًا أفضل من 3 ساعات ليلة الاختبار.", en: "15 minutes of review every day beats 3 hours the night before the test." },
  { ar: "الدالة العكسية تعكس الدخل والخرج: إذا كان f(2) = 5 فإن f⁻¹(5) = 2.", en: "An inverse swaps input and output: if f(2) = 5 then f⁻¹(5) = 2." },
  { ar: "إذا كانت درجة البسط أقل من درجة المقام، فخط التقارب الأفقي هو y = 0.", en: "If the numerator's degree is less than the denominator's, the horizontal asymptote is y = 0." },
  { ar: "اقرأ السؤال مرتين قبل أن تبدأ، وضع خطًا تحت المطلوب.", en: "Read the question twice before starting, and underline what is asked." },
];

export function tipOfTheDay(now = new Date()) {
  const day = Math.floor(now.getTime() / 86_400_000);
  return MATH_TIPS[day % MATH_TIPS.length];
}
