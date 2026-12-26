import { NextResponse } from 'next/server';
import { BRAND_NAME, DEFAULT_SITE_DESCRIPTION, getSiteOrigin, SITE_NAME, TEACHER_NAME } from '@/lib/utils/seo-config';
import { extractSafeSocialUrls } from '@/lib/utils/seo-jsonld';
import { formatGradeLevel, PLATFORM_GRADES } from '@/lib/utils/grades';
import { fetchPublicLandingCourses, fetchPublicSocialLinks } from '@/lib/server/public-seo-data';
import { fetchPublicComprehensiveExams } from '@/lib/server/public-seo-feeds';

export const dynamic = 'force-dynamic';

export async function GET() {
  const origin = getSiteOrigin();
  const [courses, socialLinks, exams] = await Promise.all([
    fetchPublicLandingCourses(),
    fetchPublicSocialLinks(),
    fetchPublicComprehensiveExams(),
  ]);

  const lines: string[] = [
    `# ${SITE_NAME} (${BRAND_NAME})`,
    '',
    `> ${DEFAULT_SITE_DESCRIPTION}`,
    '',
    '## نبذة عن المنصة والمدرس',
    `- المدرس: ${TEACHER_NAME} (الأستاذ عمار رزق)`,
    `- الموقع الرسمي: ${origin}`,
    '- اللغة والمنهج: المنهج المصري (عام، أزهري، ولغات/تجريبي)',
    ...PLATFORM_GRADES.map((g) => `- ${g.label}`),
    '',
    '## الروابط الأساسية',
    `- [الصفحة الرئيسية](${origin}/): التعريف بالمنصة والكورسات المتاحة وخطوات المذاكرة والأسئلة المتكررة`,
    `- [دليل الكورسات](${origin}/courses): استعراض جميع الكورسات المنشورة حسب الصف الدراسي`,
    `- [مركز المساعدة والدعم الفني](${origin}/help): طريقة الاشتراك والتفعيل وتشغيل المحاضرات على الموبايل والتابلت`,
    `- [الشروط والأحكام](${origin}/terms): شروط استخدام المنصة وسياسة الاسترجاع`,
    `- [الدليل الكامل للمناهج والمحاضرات (llms-full.txt)](${origin}/llms-full.txt): الفهرس التفصيلي لجميع الكورسات والأبواب وعناوين المحاضرات`,
    '',
  ];

  const publishedCourses = courses || [];
  if (publishedCourses.length > 0) {
    lines.push('## الكورسات المتاحة حالياً');
    for (const c of publishedCourses) {
      const priceLabel = c.is_free || c.price <= 0 ? 'مجاني' : `${c.price} ج.م`;
      const desc = c.description ? ` — ${c.description.replace(/\s+/g, ' ').trim()}` : '';
      lines.push(`- [${c.title}](${origin}/courses/${c.id}): ${formatGradeLevel(c.grade_level)} | ${priceLabel}${desc}`);
    }
    lines.push('');
  }

  if (exams.length > 0) {
    lines.push('## الامتحانات الشاملة المجانية');
    for (const ex of exams) {
      const reward = ex.reward_text ? ` | ${ex.reward_text}` : '';
      lines.push(
        `- [${ex.title}](${origin}/exams/${ex.id}): ${formatGradeLevel(ex.target_grade_level)} | ${ex.questions_count} سؤال (${ex.duration_minutes} دقيقة)${reward}`
      );
    }
    lines.push('');
  }

  const sameAs = extractSafeSocialUrls(socialLinks);
  if (sameAs.length > 0) {
    lines.push('## الحسابات الرسمية');
    for (const url of sameAs) {
      lines.push(`- ${url}`);
    }
    lines.push('');
  }

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
