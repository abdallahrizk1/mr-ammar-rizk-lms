'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { requireAdminCaller } from '@/lib/server/admin-auth-guard';
import { PUBLIC_CATALOG_CACHE_TAG, PUBLIC_UUID_REGEX } from '@/lib/server/public-seo-client';

export async function revalidatePublicCatalogAction(courseId?: string): Promise<{ success: boolean }> {
  try {
    await requireAdminCaller({ requiredPermission: 'manage_courses' });
    revalidateTag(PUBLIC_CATALOG_CACHE_TAG, { expire: 0 });
    revalidatePath('/');
    revalidatePath('/courses');
    if (courseId && PUBLIC_UUID_REGEX.test(courseId)) {
      revalidatePath(`/courses/${courseId}`);
    }
    return { success: true };
  } catch {
    return { success: false };
  }
}
