import { NextResponse } from 'next/server';
import {
  BRAND_NAME,
  DEFAULT_SITE_DESCRIPTION,
  getSiteOrigin,
  HELP_FAQS,
  LANDING_FAQS,
  SITE_NAME,
  TEACHER_NAME,
} from '@/lib/utils/seo-config';
import { extractSafeSocialUrls } from '@/lib/utils/seo-jsonld';
import { formatEducationType, formatGradeLevel, PLATFORM_GRADES } from '@/lib/utils/grades';
import { fetchPublicSocialLinks } from '@/lib/server/public-seo-data';
import { fetchPublicComprehensiveExams, fetchPublicCoursesWithCurriculum } from '@/lib/server/public-seo-feeds';

export const dynamic = 'force-dynamic';

export async function GET() {
  const origin = getSiteOrigin();
  const [coursesCurriculum, socialLinks, exams] = await Promise.all([
    fetchPublicCoursesWithCurriculum(),
    fetchPublicSocialLinks(),
    fetchPublicComprehensiveExams(),
  ]);

  const lines: string[] = [
    `# ${SITE_NAME} (${BRAND_NAME}) — الفهرس التفصيلي للمناهج والمحاضرات`,
    '',
    `> ${DEFAULT_SITE_DESCRIPTION}`,
    '',
    '## الهوية الأكاديمية',
    `- المدرس: ${TEACHER_NAME} (الأستاذ عمار رزق)`,
    `- الموقع الرسمي: ${origin}`,
    '- آلية الدراسة: محاضرات فيديو منظمة، مذكرات PDF، كويز وواجب لكل محاضرة، فيديو حل تفصيلي، بنك غلطاتي، ومنتدى علمي.',
    ...PLATFORM_GRADES.map((g) => `- الصف الدراسي: ${g.label}`),
    '',
  ];

  const sameAs = extractSafeSocialUrls(socialLinks);
  if (sameAs.length > 0) {
    lines.push('## الروابط الرسمية للمدرس');
    for (const url of sameAs) lines.push(`- ${url}`);
    lines.push('');
  }

  if (coursesCurriculum.length > 0) {
    lines.push('## الكورسات والأبواب والمحاضرات المنشورة');
    lines.push('');
    for (const item of coursesCurriculum) {
      const { course, modules, lecturesCount } = item;
      const priceLabel = course.is_free || course.price <= 0 ? 'مجاني' : `${course.price} ج.م`;
      lines.push(`### ${course.title}`);
      lines.push(`- الرابط: ${origin}/courses/${course.id}`);
      lines.push(`- الصف الدراسي: ${formatGradeLevel(course.grade_level)} (${formatEducationType(course.education_type)})`);
      lines.push(`- الاشتراك: ${priceLabel} | إجمالي المحاضرات المنشورة: ${lecturesCount}`);
      if (course.description) {
        lines.push(`- الوصف: ${course.description.replace(/\s+/g, ' ').trim()}`);
      }
      if (modules.length > 0) {
        lines.push('- محتوى المنهج (الأبواب والمحاضرات):');
        for (const mod of modules) {
          const modDesc = mod.description ? ` — ${mod.description.replace(/\s+/g, ' ').trim()}` : '';
          lines.push(`  - **${mod.title}**${modDesc}`);
          for (let idx = 0; idx < mod.lessons.length; idx += 1) {
            const les = mod.lessons[idx];
            const lesDesc = les.description ? `: ${les.description.replace(/\s+/g, ' ').trim()}` : '';
            lines.push(`    ${idx + 1}. ${les.title}${lesDesc}`);
          }
        }
      }
      lines.push('');
    }
  }

  if (exams.length > 0) {
    lines.push('## الامتحانات الشاملة المجانية المتاحة');
    for (const ex of exams) {
      const desc = ex.description ? ` — ${ex.description.replace(/\s+/g, ' ').trim()}` : '';
      const reward = ex.reward_text ? ` | الجائزة: ${ex.reward_text}` : '';
      lines.push(
        `- **${ex.title}** (${origin}/exams/${ex.id}): ${formatGradeLevel(ex.target_grade_level)} | ${ex.questions_count} سؤال | ${ex.duration_minutes} دقيقة${reward}${desc}`
      );
    }
    lines.push('');
  }

  lines.push('## الأسئلة الشائعة عن المنصة');
  for (const faq of [...LANDING_FAQS, ...HELP_FAQS]) {
    lines.push(`- **${faq.q}**`);
    lines.push(`  ${faq.a}`);
  }
  lines.push('');

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
