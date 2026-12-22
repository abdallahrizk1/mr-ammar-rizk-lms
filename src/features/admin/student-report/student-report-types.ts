export interface StudentReportProfile {
  id: string; full_name: string; phone: string; parent_phone: string;
  grade_level: string; education_type: string; governorate: string; area?: string; gender: 'male' | 'female';
  review_status: 'pending_review' | 'verified' | 'suspended';
  is_verified_by_admin: boolean; instant_activation_banned: boolean;
  created_at: string; updated_at: string;
}

export interface StudentReportSummary {
  active_courses_count: number; total_enrollments_count: number;
  completed_lessons_count: number; total_enrolled_lessons_count: number; overall_progress_pct: number;
  total_watch_seconds: number; watch_seconds_last_7_days: number;
  quizzes_attempted_count: number; quizzes_passed_count: number; quizzes_avg_pct: number; pending_quizzes_count: number;
  homeworks_attempted_count: number; homeworks_passed_count: number; homeworks_avg_pct: number; pending_homeworks_count: number;
  unresolved_quiz_mistakes_count: number; unresolved_homework_mistakes_count: number;
  devices_count: number; last_active_at: string | null; logouts_today: number; logouts_week: number;
  forum_questions_count: number; forum_pending_count: number; manual_unlocks_count: number;
}

export interface StudentCourseLessonStatus {
  lesson_id: string; lesson_title: string; module_id: string; module_title: string;
  module_sort_order: number; lesson_sort_order: number;
  is_completed: boolean; completed_at: string | null; watched_duration_seconds: number; is_manually_unlocked: boolean;
}

export interface StudentReportCourse {
  enrollment_id: string; course_id: string; title: string; grade_level: string; education_type: string;
  is_bundle: boolean; is_free: boolean; price: number; status: string;
  effective_status: 'active' | 'temp_active' | 'expired' | 'revoked'; is_active: boolean;
  enrollment_method: 'vodafone_cash' | 'instapay' | 'center_code' | 'free';
  is_temporary_activation: boolean; enrolled_at: string; expires_at: string | null;
  total_lessons: number; completed_lessons: number; progress_pct: number; watched_seconds: number;
  lessons: StudentCourseLessonStatus[];
}

export interface StudentDailyWatchLog { activity_date: string; watched_seconds: number; }

export interface StudentWatchHistoryItem {
  id: string; lesson_id: string; lesson_title: string; course_title: string;
  watched_duration_seconds: number; completed_at: string;
}

export interface StudentReportExamAttempt {
  id: string; exam_id: string; exam_title: string; exam_type: 'quiz' | 'homework';
  lesson_id: string | null; lesson_title: string; module_title: string;
  course_id: string | null; course_title: string; course_ids: string[];
  status: 'in_progress' | 'submitted' | 'expired_submitted';
  grading_status?: 'graded' | 'pending_review';
  graded_at?: string | null;
  score: number; total_points: number; score_percentage: number; pass_percentage: number; passed: boolean;
  total_questions: number; solved_questions: number; correct_answers_count: number;
  started_at: string; submitted_at: string | null; duration_seconds_taken: number | null;
}

export interface StudentPendingAssessment {
  exam_id: string; title: string; exam_type: 'quiz' | 'homework';
  pass_percentage: number; duration_minutes: number;
  lesson_id: string; lesson_title: string; module_title: string;
  course_id: string; course_title: string; course_ids: string[];
}

export interface StudentMistakeByExam {
  exam_id: string; exam_title: string; source_type: 'quiz' | 'homework'; mistakes_count: number;
}

export interface StudentReportPayments {
  visible: boolean;
  invoices: Array<{
    id: string; course_id: string; course_title: string; payment_method: string;
    amount: number; reference_number: string | null; status: string; created_at: string;
  }>;
  receipts: Array<{
    id: string; course_id: string; course_title: string; amount: number; payment_method: string;
    sender_phone: string; reference_number: string; has_image: boolean;
    status: 'pending_review' | 'approved' | 'rejected' | 'cancelled';
    reviewed_at: string | null; created_at: string;
  }>;
  activation_codes: Array<{
    id: string; code: string; course_id: string; course_title: string;
    price_amount: number; used_at: string | null;
  }>;
  code_attempts: Array<{
    id: string; attempted_code: string; succeeded: boolean; created_at: string;
  }>;
}

export interface StudentLoginSession {
  id: string; device_type: string; device_name: string; os_name: string; browser_name: string;
  logout_count_today: number; logout_count_week: number;
  last_logout_at: string | null; last_active_at: string; created_at: string;
  is_active?: boolean; revoked_at?: string | null; revoked_reason?: string | null; client_device_id?: string | null;
}

export interface StudentForumQuestion {
  id: string; course_title: string; question_text: string; has_image: boolean;
  status: 'pending' | 'answered'; is_public: boolean;
  reply_text: string | null; replied_at: string | null; created_at: string;
}

export interface StudentManualUnlock {
  id: string; lesson_id: string; lesson_title: string; module_title: string; course_title: string;
  unlocked_by_name: string; reason: string | null; created_at: string;
}

export interface UnlockableCourseTreeNode {
  course_id: string; course_title: string;
  lessons: Array<{ lesson_id: string; lesson_title: string; module_title: string }>;
}

export interface AvailableCourseOption {
  id: string; title: string; grade_level: string; is_free: boolean; price: number; validity_days: number;
}

export interface StudentFullReportPayload {
  permissions: { can_view_payments: boolean; can_manage_enrollments: boolean };
  student: StudentReportProfile;
  summary: StudentReportSummary;
  courses: StudentReportCourse[];
  daily_watch_logs: StudentDailyWatchLog[];
  watch_history: StudentWatchHistoryItem[];
  exam_attempts: StudentReportExamAttempt[];
  pending_assessments: StudentPendingAssessment[];
  mistakes_summary: { quiz_count: number; homework_count: number; by_exam: StudentMistakeByExam[] };
  payments: StudentReportPayments;
  sessions: StudentLoginSession[];
  forum_questions: StudentForumQuestion[];
  manual_unlocks: StudentManualUnlock[];
  available_courses: AvailableCourseOption[];
  unlockable_courses_tree: UnlockableCourseTreeNode[];
}

export interface AdminAttemptDetailsPayload {
  attempt: {
    id: string; exam_id: string; status: string; grading_status?: 'graded' | 'pending_review';
    score: number; total_points: number;
    score_percentage: number; passed: boolean; total_questions: number;
    solved_questions: number; correct_answers_count: number; started_at: string; submitted_at: string | null;
  };
  exam: { id: string; title: string; exam_type: 'quiz' | 'homework'; pass_percentage: number; duration_minutes: number };
  questions: Array<{
    question_id: string; question_type?: 'mcq' | 'essay'; image_url: string | null; question_text: string | null;
    selected_option: string | null; correct_option: string | null; is_correct: boolean; points: number;
    essay_text?: string | null; essay_image_r2_paths?: string[];
    awarded_points?: number | null; teacher_feedback?: string | null; teacher_voice_r2_path?: string | null;
    is_graded?: boolean;
  }>;
}
