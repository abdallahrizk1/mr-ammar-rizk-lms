import { createClient } from '@/lib/supabase/client';
import { verifyClientSession, handleProtectedRpcAuthFailure } from '@/lib/supabase/client-session';

export const STUDENT_DASHBOARD_QUERY_KEY = ['student-dashboard-data'] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchStudentDashboardData(): Promise<any> {
  try {
    const supabase = createClient();
    const { session } = await verifyClientSession({ supabase });
    if (!session?.user) {
      return { __unauthenticated: true as const };
    }
    const { data, error } = await supabase.rpc('get_student_dashboard_data');
    if (error && (await handleProtectedRpcAuthFailure(error, supabase))) {
      return { __unauthenticated: true as const };
    }
    if (error) {
      return { __error: error.message || 'تعذر تحميل بيانات لوحة التحكم' };
    }
    return data || { __error: 'تعذر تحميل بيانات لوحة التحكم' };
  } catch {
    return { __error: 'حدث خطأ في الاتصال بالخادم' };
  }
}
