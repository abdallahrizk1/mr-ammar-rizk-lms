import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import type { AdminExam } from './admin-types';
import type { CourseTreeCourseOpt, CourseTreeModuleOpt, CourseTreeLinkOpt, CourseTreeLessonOpt } from './CreateExamModal';
import { localDateTimeInputToIso, type ComprehensiveFormState } from './comprehensive-form-helpers';

export interface AdminExamsQueryPayload {
  exams: AdminExam[];
  courses: CourseTreeCourseOpt[];
  modules: CourseTreeModuleOpt[];
  links: CourseTreeLinkOpt[];
  lessons: CourseTreeLessonOpt[];
  error: string | null;
}

const EMPTY_RES = (error: string): AdminExamsQueryPayload => ({
  exams: [], courses: [], modules: [], links: [], lessons: [], error,
});

export async function fetchAdminExamsData(): Promise<AdminExamsQueryPayload> {
  try {
    const supabase = createClient();
    const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
    if (!session?.user) return EMPTY_RES('انتهت الجلسة، يرجى إعادة تسجيل الدخول');

    const [examsRes, coursesRes, modulesRes, linksRes, lessonsRes] = await Promise.all([
      supabase.from('exams')
        .select('id, lesson_id, title, description, exam_type, target_grade_level, target_education_type, target_course_id, is_published, show_on_landing, starts_at, ends_at, reward_text, hide_answers_until_end, hide_score_until_end, answers_released_manually, published_notified_at, duration_minutes, pass_percentage, max_attempts, allow_review_before_pass, unlock_next_while_grading, shuffle_questions, created_at, exam_questions(id, deleted_at)')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('courses').select('id, title, grade_level').is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('modules').select('id, title').is('deleted_at', null),
      supabase.from('course_modules_map').select('course_id, module_id, sort_order'),
      supabase.from('lessons').select('id, title, module_id, sort_order').is('deleted_at', null).limit(1000),
    ]);

    const err = examsRes.error || coursesRes.error || modulesRes.error || linksRes.error || lessonsRes.error;
    if (err) {
      await handleProtectedRpcAuthFailure(err, supabase);
      return EMPTY_RES(err.message || 'تعذر تحميل الامتحانات');
    }

    const courses = (coursesRes.data || []) as CourseTreeCourseOpt[];
    const modules = (modulesRes.data || []) as CourseTreeModuleOpt[];
    const links = (linksRes.data || []) as (CourseTreeLinkOpt & { sort_order?: number })[];
    const lessons = (lessonsRes.data || []) as CourseTreeLessonOpt[];
    const cMap = new Map(courses.map((c) => [c.id, c]));
    const mMap = new Map(modules.map((m) => [m.id, m]));
    const lMap = new Map(lessons.map((l) => [l.id, l]));
    const modToCourse = new Map<string, string>();
    const modOrderMap = new Map<string, number>();
    for (const lk of links) {
      if (!modToCourse.has(lk.module_id)) modToCourse.set(lk.module_id, lk.course_id);
      if (!modOrderMap.has(lk.module_id)) modOrderMap.set(lk.module_id, lk.sort_order ?? 999);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const enriched: AdminExam[] = (examsRes.data || []).map((ex: any) => {
      const lesson = ex.lesson_id ? lMap.get(ex.lesson_id) : undefined;
      const mod = lesson ? mMap.get(lesson.module_id) : undefined;
      const courseId = ex.exam_type === 'comprehensive'
        ? (ex.target_course_id || undefined)
        : (lesson ? modToCourse.get(lesson.module_id) : undefined);
      const course = courseId ? cMap.get(courseId) : undefined;
      return {
        id: ex.id, lesson_id: ex.lesson_id ?? null, title: ex.title, description: ex.description,
        exam_type: ex.exam_type, target_grade_level: ex.target_grade_level,
        target_education_type: ex.target_education_type || 'all', target_course_id: ex.target_course_id ?? null,
        is_published: ex.is_published !== false, show_on_landing: ex.show_on_landing !== false,
        starts_at: ex.starts_at, ends_at: ex.ends_at, reward_text: ex.reward_text,
        hide_answers_until_end: ex.hide_answers_until_end !== false, hide_score_until_end: !!ex.hide_score_until_end,
        answers_released_manually: !!ex.answers_released_manually, published_notified_at: ex.published_notified_at,
        duration_minutes: ex.duration_minutes, pass_percentage: ex.pass_percentage,
        max_attempts: ex.max_attempts, allow_review_before_pass: ex.allow_review_before_pass,
        unlock_next_while_grading: ex.unlock_next_while_grading !== false, shuffle_questions: ex.shuffle_questions,
        created_at: ex.created_at,
        questions_count: Array.isArray(ex.exam_questions) ? ex.exam_questions.filter((q: { deleted_at?: string | null }) => !q.deleted_at).length : 0,
        lesson_title: lesson?.title, lesson_sort_order: lesson?.sort_order,
        module_id: mod?.id, module_title: mod?.title, module_sort_order: mod ? (modOrderMap.get(mod.id) ?? 999) : 999,
        course_id: course?.id, course_title: course?.title,
        grade_level: ex.exam_type === 'comprehensive' ? (ex.target_grade_level || 'all') : course?.grade_level,
      };
    });

    return { exams: enriched, courses, modules, links, lessons, error: null };
  } catch {
    return EMPTY_RES('حدث خطأ في الاتصال بالسيرفر');
  }
}

export interface SaveAdminExamInput {
  editingExamId: string | null;
  examType: 'quiz' | 'homework' | 'comprehensive';
  title: string;
  selectedLessonId: string;
  durationMinutes: string;
  passPercentage: string;
  maxAttempts: string;
  allowReviewBeforePass: boolean;
  unlockNextWhileGrading: boolean;
  shuffleQuestions: boolean;
  compForm: ComprehensiveFormState;
}

export async function saveAdminExam(input: SaveAdminExamInput): Promise<{ exam?: AdminExam; notice?: string; error?: string }> {
  const supabase = createClient();
  const { session } = await verifyClientSession({ supabase, verifyTtlMs: 60_000 });
  if (!session?.user) return { error: 'انتهت الجلسة، يرجى إعادة تسجيل الدخول' };

  const isComp = input.examType === 'comprehensive';
  const parsedMax = input.maxAttempts.trim() ? Math.max(1, Math.round(Number(input.maxAttempts))) : null;
  const parsedPass = input.passPercentage.trim() === '' ? 50 : Math.min(100, Math.max(0, Number(input.passPercentage)));
  const startsIso = isComp ? localDateTimeInputToIso(input.compForm.startsAtLocal) : null;
  const endsIso = isComp ? localDateTimeInputToIso(input.compForm.endsAtLocal) : null;
  if (startsIso && endsIso && new Date(endsIso).getTime() <= new Date(startsIso).getTime()) {
    return { error: 'موعد النهاية يجب أن يكون بعد موعد البداية' };
  }

  const payload: Record<string, unknown> = {
    title: input.title.trim(),
    exam_type: input.examType,
    lesson_id: isComp ? null : input.selectedLessonId,
    duration_minutes: Math.max(1, Number(input.durationMinutes) || (isComp ? 60 : 20)),
    pass_percentage: Number.isFinite(parsedPass) ? parsedPass : 50,
    max_attempts: Number.isFinite(parsedMax as number) ? parsedMax : null,
    allow_review_before_pass: isComp ? false : input.allowReviewBeforePass,
    unlock_next_while_grading: isComp ? false : input.unlockNextWhileGrading,
    shuffle_questions: input.shuffleQuestions,
  };

  if (isComp) {
    payload.target_grade_level = input.compForm.targetGradeLevel || '1';
    payload.target_education_type = input.compForm.targetEducationType || 'all';
    payload.target_course_id = input.compForm.targetCourseId || null;
    payload.reward_text = input.compForm.rewardText.trim() || null;
    payload.starts_at = startsIso;
    payload.ends_at = endsIso;
    payload.is_published = input.compForm.isPublished;
    payload.show_on_landing = input.compForm.targetCourseId ? false : input.compForm.showOnLanding;
    payload.hide_answers_until_end = input.compForm.hideAnswersUntilEnd;
    payload.hide_score_until_end = input.compForm.hideScoreUntilEnd;
    payload.answers_released_manually = input.editingExamId ? input.compForm.answersReleasedManually : false;
  }

  const { data, error } = input.editingExamId
    ? await supabase.from('exams').update(payload).eq('id', input.editingExamId).select().single()
    : await supabase.from('exams').insert(payload).select().single();

  if (error || !data) {
    if (error) await handleProtectedRpcAuthFailure(error, supabase);
    return { error: error?.message || 'تعذر حفظ الامتحان' };
  }

  if (!isComp) {
    if (!input.editingExamId) {
      const { error: itemErr } = await supabase.from('lesson_items').insert({
        lesson_id: input.selectedLessonId, title: data.title, item_type: input.examType,
        exam_id: data.id, sort_order: input.examType === 'quiz' ? 3 : 4,
      });
      if (itemErr) return { exam: data, error: itemErr.message || 'تم إنشاء الامتحان ولكن تعذر ربطه بالمحاضرة' };
    } else {
      await supabase.from('lesson_items').update({ title: data.title, item_type: input.examType, lesson_id: input.selectedLessonId }).eq('exam_id', data.id).is('deleted_at', null);
    }
  } else if (input.compForm.isPublished && input.compForm.sendNotification && !input.compForm.alreadyNotified) {
    const { data: notifRes } = await supabase.rpc('admin_publish_comprehensive_exam_notification', { p_exam_id: data.id });
    if (notifRes?.sent) return { exam: data, notice: 'تم نشر الامتحان الشامل وإرسال الإشعار للطلاب المستهدفين بنجاح' };
  }

  return { exam: data };
}
