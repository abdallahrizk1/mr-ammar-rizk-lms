export interface StudentProfile {
  name: string;
  memberSince: string;
  memberDate: string;
  phone: string;
  parentPhone: string;
  governorate: string;
  area?: string;
  gender?: 'male' | 'female';
  grade: string;
  studyType: 'عام' | 'أزهري' | 'لغات';
}

export interface StudentStats {
  videosWatched: number;
  totalVideos: number;
  quizzesTaken: number;
  quizzesPassed: number;
  totalQuizzes: number;
}

export interface EnrolledCourseItem {
  id: string;
  title: string;
  grade: string;
  status: 'active' | 'temporary';
  statusLabel: string;
  expiresAt: string;
  progress: number;
}

export interface InvoiceItem {
  id: string;
  referenceNumber?: string;
  courseTitle: string;
  amount: string;
  method: 'كود سنتر' | 'فودافون كاش' | 'إنستا باي' | 'مجاني';
  date: string;
  status: 'مفعل نهائياً' | 'تفعيل مؤقت قيد المراجعة' | 'مرفوض';
}

export interface LoginSessionItem {
  id: string;
  deviceType: 'mobile' | 'desktop';
  deviceName: string;
  os: string;
  browser: string;
  lastActive: string;
  loginDate: string;
  isActive?: boolean;
  revokedReason?: string | null;
}

export const INITIAL_STUDENT_PROFILE: StudentProfile = {
  name: 'أحمد محمد العوضي',
  memberSince: '3 أشهر',
  memberDate: 'أغسطس 2026',
  phone: '01012345678',
  parentPhone: '01198765432',
  governorate: 'القاهرة',
  area: 'مدينة نصر',
  grade: 'الصف الأول الثانوي (العلوم المتكاملة)',
  studyType: 'عام',
};

export const INITIAL_STUDENT_STATS: StudentStats = {
  videosWatched: 24,
  totalVideos: 32,
  quizzesTaken: 18,
  quizzesPassed: 17,
  totalQuizzes: 20,
};

export const INITIAL_ENROLLED_COURSES: EnrolledCourseItem[] = [
  {
    id: 'c-comprehensive',
    title: 'الكورس الشامل في العلوم المتكاملة — أولى ثانوي',
    grade: 'الصف الأول الثانوي (العلوم المتكاملة)',
    status: 'active',
    statusLabel: 'مفعل نهائياً',
    expiresAt: '1 يوليو 2027',
    progress: 75,
  },
  {
    id: 'c-prep3',
    title: 'كورس العلوم الشامل — تالتة إعدادي',
    grade: 'الصف الثالث الإعدادي (العلوم)',
    status: 'temporary',
    statusLabel: 'تفعيل مؤقت قيد المراجعة',
    expiresAt: '15 نوفمبر 2026',
    progress: 10,
  },
];

const INVOICE_TITLES = [
  'الكورس الشامل في العلوم المتكاملة — أولى ثانوي',
  'كورس الوحدة الأولى: الأنظمة البيئية المائية',
  'مذكرة بنك الأسئلة الشامل (نسخة مطبوعة)',
  'كورس العلوم الشامل — تالتة إعدادي',
  'مذكرة أطلس الرسومات التشريحية والبيانية',
  'ورشة حل مسائل الكثافة والضغط المائي',
  'كورس الغلاف الجوي وتوازن النظام المناخي',
  'كورس القوى والحركة والمرايا والعدسات',
  'كورس التفاعلات الكيميائية والاستدامة البيئية',
  'باقة المراجعة الشهرية الأولى (أكتوبر)',
  'باقة المراجعة الشهرية الثانية (نوفمبر)',
  'اختبارات كتاب الامتحان والتميز التفاعلية',
];

const PAYMENT_METHODS: Array<'كود سنتر' | 'فودافون كاش' | 'إنستا باي'> = [
  'فودافون كاش',
  'إنستا باي',
  'كود سنتر',
];

export const INITIAL_INVOICES: InvoiceItem[] = INVOICE_TITLES.map((courseTitle, i) => ({
  id: `INV-2026-${String(101 + i).padStart(3, '0')}`,
  courseTitle,
  amount: i === 0 ? '1200 ج.م' : i % 3 === 2 ? '150 ج.م' : '350 ج.م',
  method: PAYMENT_METHODS[i % 3],
  date: `${10 + i} أكتوبر 2026`,
  status: i === 1 ? 'تفعيل مؤقت قيد المراجعة' : 'مفعل نهائياً',
}));

export const INITIAL_LOGIN_SESSIONS: LoginSessionItem[] = Array.from({ length: 12 }, (_, i) => {
  const isMobile = i % 2 === 0;
  return {
    id: `s-${i + 1}`,
    deviceType: isMobile ? 'mobile' : 'desktop',
    deviceName: isMobile ? 'iPhone 15 Pro Max' : 'Windows PC (منزل)',
    os: isMobile ? 'iOS 18.1' : 'Windows 11',
    browser: isMobile ? 'Safari Mobile' : 'Google Chrome 130',
    lastActive: i === 0 ? 'نشط الآن' : `منذ ${i} يوم`,
    loginDate: `${30 - (i % 20)} أكتوبر 2026 - 0${(i % 8) + 1}:15 م`,
  };
});
