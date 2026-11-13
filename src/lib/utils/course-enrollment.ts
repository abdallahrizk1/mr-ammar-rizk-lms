export interface EnrollmentRecord {
  course_id: string;
  status: string;
  expires_at?: string | null;
  is_temporary_activation?: boolean | null;
  payment_receipt_id?: string | null;
  receipt_status?: string | null;
}

export interface CourseModuleLink {
  course_id: string;
  module_id: string;
}

export interface CourseMeta {
  id: string;
  is_bundle?: boolean | null;
  is_free?: boolean | null;
}

export interface ResolvedCourseAccess {
  isEnrolled: boolean;
  isTemporary: boolean;
  isCoveredByBundle: boolean;
  hiddenInMyCourses: boolean;
  isFree: boolean;
  hasContentAccess: boolean;
}

export function isEnrollmentActive(
  enr: EnrollmentRecord,
  nowMs = Date.now(),
  rejectedReceiptIds?: Set<string>
): boolean {
  if (enr.status !== 'active' && enr.status !== 'temp_active') return false;
  if (enr.receipt_status === 'rejected') return false;
  if (enr.payment_receipt_id && rejectedReceiptIds?.has(enr.payment_receipt_id)) return false;
  if (!enr.expires_at) return true;
  const expMs = new Date(enr.expires_at).getTime();
  return Number.isFinite(expMs) && expMs > nowMs;
}

export function buildActiveEnrollmentMap(
  enrollments: EnrollmentRecord[],
  nowMs = Date.now(),
  rejectedReceiptIds?: Set<string>
): Map<string, EnrollmentRecord> {
  const map = new Map<string, EnrollmentRecord>();
  for (const enr of enrollments) {
    if (!enr?.course_id || !isEnrollmentActive(enr, nowMs, rejectedReceiptIds)) continue;
    const prev = map.get(enr.course_id);
    const isPerm = enr.status === 'active' && !enr.is_temporary_activation;
    const prevPerm = prev ? prev.status === 'active' && !prev.is_temporary_activation : false;
    if (!prev || (isPerm && !prevPerm)) {
      map.set(enr.course_id, enr);
    }
  }
  return map;
}

export function buildCourseModuleMap(links: CourseModuleLink[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const link of links) {
    if (!link?.course_id || !link?.module_id) continue;
    let set = map.get(link.course_id);
    if (!set) {
      set = new Set<string>();
      map.set(link.course_id, set);
    }
    set.add(link.module_id);
  }
  return map;
}

export function findCoveringEnrolledBundle(
  courseId: string,
  courseMetaMap: Map<string, CourseMeta>,
  courseModuleMap: Map<string, Set<string>>,
  activeDirectMap: Map<string, EnrollmentRecord>
): EnrollmentRecord | null {
  if (courseMetaMap.get(courseId)?.is_bundle) return null;
  const targetModules = courseModuleMap.get(courseId);
  if (!targetModules || targetModules.size === 0) return null;

  let bestBundleEnr: EnrollmentRecord | null = null;
  activeDirectMap.forEach((bundleEnr, bundleId) => {
    if (!courseMetaMap.get(bundleId)?.is_bundle) return;
    const bundleModules = courseModuleMap.get(bundleId);
    if (!bundleModules || bundleModules.size === 0) return;
    for (const modId of Array.from(targetModules)) {
      if (!bundleModules.has(modId)) return;
    }
    const isPerm = bundleEnr.status === 'active' && !bundleEnr.is_temporary_activation;
    const bestIsPerm = bestBundleEnr
      ? bestBundleEnr.status === 'active' && !bestBundleEnr.is_temporary_activation
      : false;
    if (!bestBundleEnr || (isPerm && !bestIsPerm)) {
      bestBundleEnr = bundleEnr;
    }
  });
  return bestBundleEnr;
}

export function resolveCourseAccess(
  course: CourseMeta,
  courseMetaMap: Map<string, CourseMeta>,
  courseModuleMap: Map<string, Set<string>>,
  activeDirectMap: Map<string, EnrollmentRecord>
): ResolvedCourseAccess {
  const directEnr = activeDirectMap.get(course.id) || null;
  const bundleEnr = findCoveringEnrolledBundle(
    course.id,
    courseMetaMap,
    courseModuleMap,
    activeDirectMap
  );
  const isCoveredByBundle = !!bundleEnr;
  const isEnrolled = !!(directEnr || bundleEnr);
  const isPermanent = [directEnr, bundleEnr].some(
    (e) => e && e.status === 'active' && !e.is_temporary_activation
  );
  const isTemporary = isEnrolled && !isPermanent;
  const isFree = !!course.is_free;

  return {
    isEnrolled,
    isTemporary,
    isCoveredByBundle,
    hiddenInMyCourses: isEnrolled && isCoveredByBundle && !course.is_bundle,
    isFree,
    hasContentAccess: isEnrolled || isFree,
  };
}
