/**
 * Sample/demo content for the marketing site's discovery surfaces. This is
 * illustrative data (not real students/teachers) used to show how discovery
 * looks and feels. Cards never show its ratings, viewer or follower counts
 * (that would read as social proof), and every card is labelled an example — it intentionally is not wired to any backend yet (see
 * artifacts/api-server for the real API). Swap this file for real data
 * fetching once the marketing site talks to that API.
 */

export type ClassStatus = 'live' | 'upcoming';

export interface ClassItem {
  id: string;
  title: string;
  teacher: string;
  teacherId: string;
  initials: string;
  avatar: 'avatar-a' | 'avatar-b' | 'avatar-c' | 'avatar-d';
  subject: string;
  grade: string;
  rating: string;
  viewers?: string;
  status: ClassStatus;
  theme: 'thumb-coral' | 'thumb-ink' | 'thumb-sun' | 'thumb-mint';
  equation: string;
  caption: string;
  price: string;
  date?: string;
  time?: string;
  day?: string;
}

export const classes: ClassItem[] = [
  { id: 'limits', title: 'النهايات ببساطة: كيف تفكر فيها قبل أن تحسبها؟', teacher: 'أ. نورا عبد الحميد', teacherId: 'noura', initials: 'نع', avatar: 'avatar-a', subject: 'رياضيات', grade: 'ثالث ثانوي', rating: '4.9', viewers: '342', status: 'live', theme: 'thumb-coral', equation: 'x → ∞', caption: 'فهم النهايات', price: '100 ج.م' },
  { id: 'chemistry', title: 'التفاعلات الكيميائية: من المعادلة إلى التجربة', teacher: 'د. يوسف الحسيني', teacherId: 'yazan', initials: 'يح', avatar: 'avatar-b', subject: 'كيمياء', grade: 'ثاني ثانوي', rating: '4.8', viewers: '218', status: 'live', theme: 'thumb-ink', equation: 'H₂O', caption: 'التفاعلات الكيميائية', price: '90 ج.م' },
  { id: 'writing', title: 'كتابة إجابة واضحة ومنظمة في الاختبار', teacher: 'أ. ليلى الشريف', teacherId: 'layan', initials: 'لش', avatar: 'avatar-c', subject: 'لغة عربية', grade: 'أول ثانوي', rating: '4.9', viewers: '97', status: 'live', theme: 'thumb-sun', equation: '« ! »', caption: 'مهارات الكتابة', price: '70 ج.م' },
  { id: 'physics', title: 'الحركة الدائرية: السرعة والقوة المركزية', teacher: 'أ. كريم السيد', teacherId: 'fahad', initials: 'كس', avatar: 'avatar-d', subject: 'فيزياء', grade: 'ثالث ثانوي', rating: '4.7', status: 'upcoming', theme: 'thumb-mint', equation: 'F = ma', caption: 'حصة قادمة', price: '100 ج.م', date: 'الخميس', time: '07:30 م', day: '21' },
  { id: 'grammar', title: 'أساسيات النحو: المبتدأ والخبر', teacher: 'أ. سارة منصور', teacherId: 'sara', initials: 'سم', avatar: 'avatar-a', subject: 'لغة عربية', grade: 'ثاني إعدادي', rating: '4.9', status: 'upcoming', theme: 'thumb-coral', equation: 'مبتدأ + خبر', caption: 'احجز موعدك', price: '60 ج.م', date: 'السبت', time: '05:00 م', day: '23' },
  { id: 'calculus', title: 'التكامل: حساب المساحة تحت المنحنى', teacher: 'د. مازن فؤاد', teacherId: 'mazen', initials: 'مف', avatar: 'avatar-b', subject: 'رياضيات', grade: 'ثالث ثانوي', rating: '4.8', status: 'upcoming', theme: 'thumb-ink', equation: '∫ f(x)', caption: 'حصة قادمة', price: '100 ج.م', date: 'الأحد', time: '08:00 م', day: '24' },
  { id: 'english', title: 'المحادثة الإنجليزية: تكوين الجمل والتعبير عن الأفكار', teacher: 'أ. ريم النجار', teacherId: 'reem', initials: 'رن', avatar: 'avatar-c', subject: 'لغة إنجليزية', grade: 'جميع المراحل', rating: '4.9', status: 'upcoming', theme: 'thumb-sun', equation: 'say it', caption: 'حصة قادمة', price: '80 ج.م', date: 'الإثنين', time: '06:30 م', day: '25' },
];

export const liveClasses = classes.filter((c) => c.status === 'live');
export const upcomingClasses = classes.filter((c) => c.status === 'upcoming');

export interface TeacherItem {
  id: string;
  name: string;
  subject: string;
  specialty: string;
  initials: string;
  avatar: 'avatar-a' | 'avatar-b' | 'avatar-c' | 'avatar-d';
  rating: string;
  ratingCount: string;
  followers: string;
  classCount: string;
  verified: boolean;
}

export const teachers: TeacherItem[] = [
  { id: 'noura', name: 'أ. نورا عبد الحميد', subject: 'رياضيات', specialty: 'رياضيات', initials: 'نع', avatar: 'avatar-a', rating: '4.9', ratingCount: '612', followers: '12.4k', classCount: '48', verified: true },
  { id: 'yazan', name: 'د. يوسف الحسيني', subject: 'كيمياء', specialty: 'كيمياء', initials: 'يح', avatar: 'avatar-b', rating: '4.8', ratingCount: '389', followers: '8.7k', classCount: '31', verified: true },
  { id: 'layan', name: 'أ. ليلى الشريف', subject: 'لغة عربية', specialty: 'لغة عربية', initials: 'لش', avatar: 'avatar-c', rating: '4.9', ratingCount: '201', followers: '6.2k', classCount: '22', verified: true },
  { id: 'fahad', name: 'أ. كريم السيد', subject: 'فيزياء', specialty: 'فيزياء', initials: 'كس', avatar: 'avatar-d', rating: '4.7', ratingCount: '154', followers: '4.1k', classCount: '19', verified: false },
  { id: 'sara', name: 'أ. سارة منصور', subject: 'لغة عربية', specialty: 'لغة عربية', initials: 'سم', avatar: 'avatar-a', rating: '4.9', ratingCount: '133', followers: '3.6k', classCount: '15', verified: false },
  { id: 'mazen', name: 'د. مازن فؤاد', subject: 'رياضيات', specialty: 'رياضيات', initials: 'مف', avatar: 'avatar-b', rating: '4.8', ratingCount: '340', followers: '9.8k', classCount: '27', verified: true },
  { id: 'reem', name: 'أ. ريم النجار', subject: 'لغة إنجليزية', specialty: 'لغة إنجليزية', initials: 'رن', avatar: 'avatar-c', rating: '4.9', ratingCount: '184', followers: '2.8k', classCount: '22', verified: false },

];

export const subjects = ['الكل', 'رياضيات', 'فيزياء', 'كيمياء', 'لغة عربية', 'لغة إنجليزية', 'دراسات اجتماعية'];
