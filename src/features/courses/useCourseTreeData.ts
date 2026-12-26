'use client';

import { useQuery } from '@tanstack/react-query';
import { CourseDetailPayload, loadCourseDetailTree } from '@/features/courses/course-detail-loader';

export function useCourseTreeData(courseId?: string, initialData?: CourseDetailPayload) {
  const hasInitialCourse = Boolean(initialData?.course);
  return useQuery<CourseDetailPayload>({
    queryKey: ['course-detail-tree', courseId],
    queryFn: () => loadCourseDetailTree(courseId || ''),
    enabled: !!courseId,
    initialData: hasInitialCourse ? initialData : undefined,
    initialDataUpdatedAt: hasInitialCourse ? 0 : undefined,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnReconnect: false,
  });
}
