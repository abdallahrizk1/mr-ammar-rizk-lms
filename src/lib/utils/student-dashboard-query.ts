import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';
import { attachErrorMeta } from '@/lib/supabase/query-error';

export const STUDENT_DASHBOARD_QUERY_KEY = ['student-dashboard-data'] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchStudentDashboardData(): Promise<any> {
  const supabase = createClient();
  const { session } = await verifyClientSession({ supabase, skipGetUser: true });
  if (!session?.user) {
    return { __unauthenticated: true as const };
  }
  const { data, error } = await supabase.rpc('get_student_dashboard_data');
  if (error && (await handleProtectedRpcAuthFailure(error, supabase))) {
    return { __unauthenticated: true as const };
  }
  if (error) {
    throw attachErrorMeta(new Error('تعذر تحميل بيانات لوحة التحكم حالياً'), error);
  }
  if (!data) {
    throw new Error('تعذر تحميل بيانات لوحة التحكم حالياً');
  }
  return data;
}
