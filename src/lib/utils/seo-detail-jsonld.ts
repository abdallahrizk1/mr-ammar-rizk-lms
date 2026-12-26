import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  TEACHER_NAME,
  toAbsoluteUrl,
  truncateMetaText,
} from '@/lib/utils/seo-config';
import { buildOrgAndTeacherNodes, type JsonLdCourseSummary } from '@/lib/utils/seo-jsonld';
import { formatEducationType, formatGradeLevel } from '@/lib/utils/grades';

export interface JsonLdLessonSummary {
  id: string;
  title: string;
  description?: string | null;
  sort_order?: number;
}

export interface JsonLdModuleSummary {
  id: string;
  title: string;
  description?: string | null;
  lessons: JsonLdLessonSummary[];
}

export interface JsonLdCourseCurriculum extends JsonLdCourseSummary {
  education_type?: string | null;
  modules: JsonLdModuleSummary[];
}

export interface JsonLdExamSummary {
  id: string;
  title: string;
  description?: string | null;
  reward_text?: string | null;
  target_grade_level?: string | null;
  target_education_type?: string | null;
  duration_minutes?: number | null;
  questions_count?: number | null;
}

export function buildCourseDetailJsonLd(params: { origin: string; course: JsonLdCourseCurriculum }) {
  const { origin, course } = params;
  const { orgNode, teacherNode } = buildOrgAndTeacherNodes(origin, []);
  const courseUrl = `${origin}/courses/${course.id}`;
  const priceNum = course.is_free ? 0 : Math.max(0, Number(course.price || 0));
  const gradeLabel = formatGradeLevel(course.grade_level);
  const eduLabel = formatEducationType(course.education_type);
  const totalLessons = course.modules.reduce((acc, m) => acc + m.lessons.length, 0);

  const hasPart = course.modules.map((mod, mIdx) => ({
    '@type': 'CreativeWork',
    position: mIdx + 1,
    name: mod.title,
    ...(mod.description ? { description: truncateMetaText(mod.description, 220) } : {}),
    hasPart: mod.lessons.map((les, lIdx) => ({
      '@type': 'LearningResource',
      position: lIdx + 1,
      name: les.title,
      ...(les.description ? { description: truncateMetaText(les.description, 220) } : {}),
      learningResourceType: 'Lecture',
      inLanguage: 'ar-EG',
    })),
  }));

  return {
    '@context': 'https://schema.org',
    '@graph': [
      orgNode,
      teacherNode,
      {
        '@type': 'Course',
        '@id': `${courseUrl}#course`,
        name: course.title,
        description: truncateMetaText(
          course.description || `${course.title} — ${gradeLabel} (${eduLabel}) مع ${TEACHER_NAME} (${totalLessons} محاضرة)`,
          280
        ),
        url: courseUrl,
        image: toAbsoluteUrl(course.thumbnail_url || DEFAULT_OG_IMAGE, origin),
        inLanguage: 'ar-EG',
        educationalLevel: gradeLabel,
        provider: { '@id': `${origin}/#organization` },
        instructor: { '@id': `${origin}/#teacher` },
        offers: {
          '@type': 'Offer',
          price: priceNum,
          priceCurrency: 'EGP',
          availability: 'https://schema.org/InStock',
          url: courseUrl,
        },
        ...(hasPart.length > 0 ? { hasPart } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin },
          { '@type': 'ListItem', position: 2, name: 'الكورسات', item: `${origin}/courses` },
          { '@type': 'ListItem', position: 3, name: course.title, item: courseUrl },
        ],
      },
    ],
  };
}

export function buildExamJsonLd(params: { origin: string; exam: JsonLdExamSummary }) {
  const { origin, exam } = params;
  const { orgNode } = buildOrgAndTeacherNodes(origin, []);
  const examUrl = `${origin}/exams/${exam.id}`;
  const gradeLabel = formatGradeLevel(exam.target_grade_level);
  const desc = truncateMetaText(
    exam.description ||
      `امتحان شامل مجاني (${exam.title}) لطلاب ${gradeLabel} — ${exam.questions_count || 0} سؤال خلال ${exam.duration_minutes || 30} دقيقة على ${SITE_NAME}.`,
    260
  );
  return {
    '@context': 'https://schema.org',
    '@graph': [
      orgNode,
      {
        '@type': 'LearningResource',
        '@id': `${examUrl}#exam`,
        learningResourceType: 'Quiz',
        name: exam.title,
        description: desc,
        url: examUrl,
        inLanguage: 'ar-EG',
        educationalLevel: gradeLabel,
        isAccessibleForFree: true,
        provider: { '@id': `${origin}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin },
          { '@type': 'ListItem', position: 2, name: exam.title, item: examUrl },
        ],
      },
    ],
  };
}
