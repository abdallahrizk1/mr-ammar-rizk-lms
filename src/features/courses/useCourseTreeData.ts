'use client';

import { useQuery } from '@tanstack/react-query';
import { CourseDetailPayload, loadCourseDetailTree } from '@/features/courses/course-detail-loader';

export function useCourseTreeData(courseId?: string) {
  return useQuery<CourseDetailPayload>({
    queryKey: ['course-detail-tree', courseId],
    queryFn: () => loadCourseDetailTree(courseId || ''),
    enabled: !!courseId,
    staleTime: (query) => (query.state.data?.isAuthenticated ? 5 * 60 * 1000 : 60 * 1000),
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
