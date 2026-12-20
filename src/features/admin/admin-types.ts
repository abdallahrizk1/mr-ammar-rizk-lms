export type StaffRole = 'super_admin' | 'admin' | 'assistant';

export interface AdminPermissions {
  manage_courses?: boolean;
  manage_exams?: boolean;
  manage_payments?: boolean;
  manage_students?: boolean;
  manage_forum?: boolean;
  manage_settings?: boolean;
}

export interface AdminUserSession {
  id: string;
  fullName: string;
  phone: string;
  role: StaffRole;
  permissions: AdminPermissions;
}

export interface AdminCourse {
  id: string;
  title: string;
  description: string | null;
  grade_level: string;
  education_type: string;
  price: number;
  validity_days: number;
  is_bundle: boolean;
  is_suggested?: boolean;
  thumbnail_url?: string | null;
  banner_image_url?: string | null;
  is_published: boolean;
  created_at: string;
  deleted_at: string | null;
}

export interface AdminModule {
  id: string;
  title: string;
  sort_order: number;
  course_id?: string;
  lessons_count?: number;
}

export interface AdminLesson {
  id: string;
  module_id: string;
  title: string;
  sort_order: number;
  required_pass_percentage: number;
  publish_at: string | null;
}

export interface AdminLessonItem {
  id: string;
  lesson_id: string;
  title: string;
  item_type: 'video' | 'pdf' | 'quiz' | 'homework' | 'solution_video' | 'solution_pdf';
  video_provider?: 'cloudflare_r2' | 'youtube_unlisted';
  solution_kind?: 'quiz' | 'homework' | null;
  section_title?: string | null;
  media_meta?: Record<string, any>;
  sort_order: number;
  r2_path_or_url?: string | null;
  exam_id?: string | null;
  unlock_after_exam_id?: string | null;
  duration_seconds?: number;
}

export interface AdminExam {
  id: string;
  lesson_id: string | null;
  title: string;
  description?: string | null;
  exam_type: 'quiz' | 'homework' | 'comprehensive';
  target_grade_level?: string | null;
  target_education_type?: string | null;
  target_course_id?: string | null;
  is_published?: boolean;
  show_on_landing?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  reward_text?: string | null;
  hide_answers_until_end?: boolean;
  hide_score_until_end?: boolean;
  answers_released_manually?: boolean;
  published_notified_at?: string | null;
  duration_minutes: number;
  pass_percentage: number;
  max_attempts?: number | null;
  allow_review_before_pass?: boolean;
  unlock_next_while_grading?: boolean;
  shuffle_questions: boolean;
  questions_count?: number;
  created_at?: string;
  lesson_title?: string;
  lesson_sort_order?: number;
  module_id?: string;
  module_title?: string;
  module_sort_order?: number;
  course_id?: string;
  course_title?: string;
  grade_level?: string;
}

export interface AdminQuestion {
  id: string;
  exam_id: string;
  question_type: 'mcq' | 'essay';
  question_text?: string | null;
  image_url: string | null;
  correct_option: 'a' | 'b' | 'c' | 'd' | 'A' | 'B' | 'C' | 'D' | null;
  essay_input_mode?: 'text_only' | 'image_only' | 'both';
  model_answer_text?: string | null;
  model_answer_image_r2_path?: string | null;
  points: number;
  sort_order: number;
}

