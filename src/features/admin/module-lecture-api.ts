import { handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import type { AdminLesson, AdminModule } from './admin-types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchCourseModulesTree(supabase: any, courseId: string): Promise<{
  modules: AdminModule[];
  lessonsMap: Record<string, AdminLesson[]>;
  error: string | null;
}> {
  const { data: mapData, error: mapErr } = await supabase
    .from('course_modules_map')
    .select('sort_order, modules(id, title, created_at, deleted_at, lessons(id, module_id, title, sort_order, required_pass_percentage, publish_at, deleted_at))')
    .eq('course_id', courseId)
    .order('sort_order', { ascending: true });

  if (mapErr) {
    await handleProtectedRpcAuthFailure(mapErr, supabase);
    return { modules: [], lessonsMap: {}, error: mapErr.message || 'تعذر تحميل الأبواب والمحاضرات' };
  }
  if (!mapData) return { modules: [], lessonsMap: {}, error: null };

  const mods: AdminModule[] = [];
  const mapped: Record<string, AdminLesson[]> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mapData.forEach((m: any, idx: number) => {
    if (!m.modules?.id || m.modules?.deleted_at) return;
    const modId = m.modules.id;
    mods.push({ id: modId, title: m.modules.title, sort_order: m.sort_order ?? idx + 1 });
    const rawLessons: AdminLesson[] = Array.isArray(m.modules.lessons) ? m.modules.lessons : [];
    mapped[modId] = rawLessons
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((l: any) => !l.deleted_at)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  });

  return { modules: mods, lessonsMap: mapped, error: null };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function createAndLinkModule(supabase: any, courseId: string, title: string, sortOrder: number): Promise<string | null> {
  const { data: mod, error } = await supabase.from('modules').insert({ title }).select().single();
  if (error || !mod?.id) {
    if (error) await handleProtectedRpcAuthFailure(error, supabase);
    return error?.message || 'تعذر إنشاء الباب الجديد';
  }
  const { error: mapErr } = await supabase
    .from('course_modules_map')
    .insert({ course_id: courseId, module_id: mod.id, sort_order: sortOrder });
  if (mapErr) {
    await handleProtectedRpcAuthFailure(mapErr, supabase);
    return mapErr.message || 'تم إنشاء الباب لكن تعذر ربطه بالكورس';
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function linkExistingModuleToCourse(supabase: any, courseId: string, moduleId: string, sortOrder: number): Promise<string | null> {
  const { error } = await supabase
    .from('course_modules_map')
    .insert({ course_id: courseId, module_id: moduleId, sort_order: sortOrder });
  if (error) {
    await handleProtectedRpcAuthFailure(error, supabase);
    return error.message || 'تعذر ربط الباب بالكورس حالياً';
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function safeDeleteOrUnlinkModule(supabase: any, courseId: string, isBundle: boolean, moduleId: string): Promise<string | null> {
  const { count, error: countErr } = await supabase
    .from('course_modules_map')
    .select('course_id', { count: 'exact', head: true })
    .eq('module_id', moduleId);

  if (countErr || count === null) {
    if (countErr) await handleProtectedRpcAuthFailure(countErr, supabase);
    return countErr?.message || 'تعذر التحقق من ارتباط الباب بباقي الكورسات، تم إيقاف الحذف لحماية البيانات.';
  }

  if (isBundle || count > 1) {
    const { error } = await supabase.from('course_modules_map').delete().eq('course_id', courseId).eq('module_id', moduleId);
    if (error) {
      await handleProtectedRpcAuthFailure(error, supabase);
      return error.message || 'تعذر فك ارتباط الباب من الكورس';
    }
    return null;
  }

  const { error } = await supabase.from('modules').update({ deleted_at: new Date().toISOString() }).eq('id', moduleId);
  if (error) {
    await handleProtectedRpcAuthFailure(error, supabase);
    return error.message || 'تعذر حذف الباب حالياً';
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function softDeleteLessonById(supabase: any, lessonId: string): Promise<string | null> {
  const { error } = await supabase.from('lessons').update({ deleted_at: new Date().toISOString() }).eq('id', lessonId);
  if (error) {
    await handleProtectedRpcAuthFailure(error, supabase);
    return error.message || 'تعذر حذف المحاضرة حالياً';
  }
  return null;
}
