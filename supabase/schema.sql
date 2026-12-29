-- Full v4.0 Schema to test
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;

DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('student', 'assistant', 'admin', 'super_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.enrollment_status AS ENUM ('active', 'temp_active', 'expired', 'revoked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('vodafone_cash', 'instapay', 'center_code', 'free');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'free';

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM ('pending_review', 'approved', 'rejected', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'cancelled';

DO $$ BEGIN
  CREATE TYPE public.exam_type AS ENUM ('quiz', 'homework', 'comprehensive');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE public.exam_type ADD VALUE IF NOT EXISTS 'comprehensive';

DO $$ BEGIN
  CREATE TYPE public.lecture_item_type AS ENUM ('video', 'pdf', 'quiz', 'homework', 'solution_video', 'solution_pdf');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- (1) PROFILES TABLE
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 3),
  phone TEXT NOT NULL UNIQUE CHECK (phone ~ '^01[0125][0-9]{8}$'),
  parent_phone TEXT NOT NULL CHECK (parent_phone ~ '^01[0125][0-9]{8}$'),
  grade_level TEXT NOT NULL DEFAULT '3' CHECK (grade_level IN ('prep_3', '1', '2', '3')),
  education_type TEXT NOT NULL DEFAULT 'general' CHECK (education_type IN ('general', 'azhar', 'languages')),
  governorate TEXT NOT NULL DEFAULT 'الإسكندرية',
  area TEXT NOT NULL DEFAULT 'غير محدد' CHECK (char_length(BTRIM(area)) >= 2 AND char_length(BTRIM(area)) <= 80),
  gender TEXT NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female')),
  role public.user_role NOT NULL DEFAULT 'student',
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  review_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (review_status IN ('pending_review', 'verified', 'suspended')),
  is_verified_by_admin BOOLEAN NOT NULL DEFAULT false,
  instant_activation_banned BOOLEAN NOT NULL DEFAULT false,
  last_notifications_read_at TIMESTAMPTZ,
  active_session_id UUID,
  active_session_started_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT chk_different_phones CHECK (phone <> parent_phone)
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- (2) LOGIN SESSIONS TABLE
CREATE TABLE IF NOT EXISTS public.login_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_type TEXT NOT NULL DEFAULT 'Mobile',
  device_name TEXT NOT NULL DEFAULT 'Unknown Device',
  os_name TEXT NOT NULL DEFAULT 'Unknown OS',
  browser_name TEXT NOT NULL DEFAULT 'Browser',
  client_device_id TEXT,
  auth_session_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT false,
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT CHECK (revoked_reason IS NULL OR revoked_reason IN ('replaced_by_new_login', 'admin_kick', 'password_change', 'logout', 'suspended')),
  logout_count_today INT NOT NULL DEFAULT 0 CHECK (logout_count_today >= 0),
  logout_count_week INT NOT NULL DEFAULT 0 CHECK (logout_count_week >= 0),
  last_logout_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.login_sessions ENABLE ROW LEVEL SECURITY;

-- (3) PLATFORM SETTINGS TABLE
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  vodafone_cash_numbers TEXT[] NOT NULL DEFAULT ARRAY['01000000000'],
  instapay_address TEXT NOT NULL DEFAULT 'ammar-rizk@instapay',
  support_whatsapp TEXT NOT NULL DEFAULT '201000000000',
  refund_policy_text TEXT NOT NULL DEFAULT 'يحق للطالب استرداد قيمة الاشتراك خلال 48 ساعة من التفعيل في حال عدم مشاهدة أكثر من محاضرة واحدة.',
  maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  guide_videos JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(guide_videos) = 'object'),
  social_links JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(social_links) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.platform_settings ADD COLUMN IF NOT EXISTS guide_videos JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.platform_settings ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- (4) COURSES TABLE
CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  thumbnail_url TEXT,
  price NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (price >= 0),
  grade_level TEXT NOT NULL DEFAULT '3' CHECK (grade_level IN ('prep_3', '1', '2', '3', 'all')),
  education_type TEXT NOT NULL DEFAULT 'general' CHECK (education_type IN ('general', 'azhar', 'languages', 'all')),
  is_bundle BOOLEAN NOT NULL DEFAULT false,
  is_free BOOLEAN NOT NULL DEFAULT false,
  is_suggested BOOLEAN NOT NULL DEFAULT false,
  validity_days INT NOT NULL DEFAULT 365 CHECK (validity_days > 0),
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

-- (5) MODULES TABLE
CREATE TABLE IF NOT EXISTS public.modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;

-- (6) COURSE MODULES MAP TABLE
CREATE TABLE IF NOT EXISTS public.course_modules_map (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  module_id UUID NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
  sort_order INT NOT NULL DEFAULT 1,
  UNIQUE(course_id, module_id)
);
ALTER TABLE public.course_modules_map ENABLE ROW LEVEL SECURITY;

-- (7) LESSONS TABLE
CREATE TABLE IF NOT EXISTS public.lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id UUID NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 1,
  required_pass_percentage INT NOT NULL DEFAULT 50 CHECK (required_pass_percentage BETWEEN 0 AND 100),
  publish_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;

-- (8) EXAMS TABLE
CREATE TABLE IF NOT EXISTS public.exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID REFERENCES public.lessons(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  exam_type public.exam_type NOT NULL DEFAULT 'quiz',
  target_grade_level TEXT DEFAULT NULL CHECK (target_grade_level IS NULL OR target_grade_level IN ('prep_3', '1', '2', '3', 'all')),
  target_education_type TEXT NOT NULL DEFAULT 'all' CHECK (target_education_type IN ('all', 'general', 'azhar', 'languages')),
  target_course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  is_published BOOLEAN NOT NULL DEFAULT true,
  show_on_landing BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ DEFAULT NULL,
  ends_at TIMESTAMPTZ DEFAULT NULL,
  reward_text TEXT DEFAULT NULL CHECK (reward_text IS NULL OR char_length(BTRIM(reward_text)) <= 240),
  hide_answers_until_end BOOLEAN NOT NULL DEFAULT true,
  hide_score_until_end BOOLEAN NOT NULL DEFAULT false,
  answers_released_manually BOOLEAN NOT NULL DEFAULT false,
  published_notified_at TIMESTAMPTZ DEFAULT NULL,
  duration_minutes INT NOT NULL DEFAULT 30 CHECK (duration_minutes > 0),
  pass_percentage INT NOT NULL DEFAULT 50 CHECK (pass_percentage BETWEEN 0 AND 100),
  max_attempts INT DEFAULT NULL CHECK (max_attempts IS NULL OR max_attempts > 0),
  retake_cooldown_seconds INT NOT NULL DEFAULT 0 CHECK (retake_cooldown_seconds >= 0),
  shuffle_questions BOOLEAN NOT NULL DEFAULT false,
  allow_review_before_pass BOOLEAN NOT NULL DEFAULT false,
  unlock_next_while_grading BOOLEAN NOT NULL DEFAULT true,
  min_score NUMERIC(7, 2) NOT NULL DEFAULT 0,
  avg_score NUMERIC(7, 2) NOT NULL DEFAULT 0,
  max_score NUMERIC(7, 2) NOT NULL DEFAULT 0,
  entries_count INT NOT NULL DEFAULT 0,
  completions_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT exams_scope_integrity_check CHECK (
    (exam_type IN ('quiz', 'homework') AND lesson_id IS NOT NULL)
    OR (exam_type = 'comprehensive' AND lesson_id IS NULL AND target_grade_level IS NOT NULL)
  ),
  CONSTRAINT exams_schedule_window_check CHECK (
    starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at
  )
);
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;

-- (9) LESSON ITEMS TABLE
CREATE TABLE IF NOT EXISTS public.lesson_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  item_type public.lecture_item_type NOT NULL,
  video_provider TEXT NOT NULL DEFAULT 'cloudflare_r2' CHECK (video_provider IN ('cloudflare_r2', 'youtube_unlisted')),
  solution_kind TEXT DEFAULT NULL CHECK (solution_kind IS NULL OR solution_kind IN ('quiz', 'homework')),
  section_title TEXT DEFAULT NULL CHECK (section_title IS NULL OR char_length(BTRIM(section_title)) <= 80),
  media_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  r2_path_or_url TEXT,
  exam_id UUID REFERENCES public.exams(id) ON DELETE SET NULL,
  unlock_after_exam_id UUID REFERENCES public.exams(id) ON DELETE SET NULL,
  duration_seconds INT NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  sort_order INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
ALTER TABLE public.lesson_items ENABLE ROW LEVEL SECURITY;

-- (10) EXAM QUESTIONS TABLE
CREATE TABLE IF NOT EXISTS public.exam_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL DEFAULT 'mcq' CHECK (question_type IN ('mcq', 'essay')),
  image_url TEXT,
  question_text TEXT,
  correct_option CHAR(1) CHECK (correct_option IS NULL OR correct_option IN ('a', 'b', 'c', 'd')),
  essay_input_mode TEXT NOT NULL DEFAULT 'both' CHECK (essay_input_mode IN ('text_only', 'image_only', 'both')),
  model_answer_text TEXT DEFAULT NULL CHECK (model_answer_text IS NULL OR char_length(model_answer_text) <= 5000),
  model_answer_image_r2_path TEXT DEFAULT NULL,
  points NUMERIC(7, 2) NOT NULL DEFAULT 1.00 CHECK (points > 0),
  sort_order INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT exam_questions_type_option_check CHECK (
    (question_type = 'mcq' AND correct_option IN ('a', 'b', 'c', 'd'))
    OR (question_type = 'essay' AND correct_option IS NULL)
  ),
  CONSTRAINT exam_questions_prompt_check CHECK (
    NULLIF(BTRIM(COALESCE(image_url, '')), '') IS NOT NULL
    OR NULLIF(BTRIM(COALESCE(question_text, '')), '') IS NOT NULL
  ),
  CONSTRAINT exam_questions_essay_model_answer_check CHECK (
    question_type = 'mcq'
    OR NULLIF(BTRIM(COALESCE(model_answer_text, '')), '') IS NOT NULL
    OR NULLIF(BTRIM(COALESCE(model_answer_image_r2_path, '')), '') IS NOT NULL
  )
);
ALTER TABLE public.exam_questions ENABLE ROW LEVEL SECURITY;

-- (11) EXAM ATTEMPTS TABLE
CREATE TABLE IF NOT EXISTS public.exam_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'expired_submitted')),
  grading_status TEXT NOT NULL DEFAULT 'graded' CHECK (grading_status IN ('graded', 'pending_review')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ,
  claimed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  claimed_at TIMESTAMPTZ,
  total_questions INT NOT NULL DEFAULT 0,
  solved_questions INT NOT NULL DEFAULT 0,
  correct_answers_count INT NOT NULL DEFAULT 0,
  score NUMERIC(7, 2) NOT NULL DEFAULT 0,
  score_percentage NUMERIC(7, 2) NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT false,
  assigned_question_ids UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.exam_attempts ENABLE ROW LEVEL SECURITY;

-- (12) EXAM ATTEMPT ANSWERS TABLE
CREATE TABLE IF NOT EXISTS public.exam_attempt_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.exam_questions(id) ON DELETE CASCADE,
  selected_option CHAR(1) CHECK (selected_option IS NULL OR selected_option IN ('a', 'b', 'c', 'd')),
  essay_text TEXT DEFAULT NULL CHECK (essay_text IS NULL OR char_length(essay_text) <= 5000),
  essay_image_r2_paths TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(essay_image_r2_paths) <= 2),
  awarded_points NUMERIC(7, 2) DEFAULT NULL CHECK (awarded_points IS NULL OR awarded_points >= 0),
  teacher_feedback TEXT DEFAULT NULL CHECK (teacher_feedback IS NULL OR char_length(teacher_feedback) <= 2000),
  teacher_voice_r2_path TEXT DEFAULT NULL,
  is_graded BOOLEAN NOT NULL DEFAULT true,
  graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ DEFAULT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT false,
  UNIQUE(attempt_id, question_id)
);
ALTER TABLE public.exam_attempt_answers ENABLE ROW LEVEL SECURITY;

-- (13) STUDENT MISTAKES BANK TABLE
CREATE TABLE IF NOT EXISTS public.student_mistakes_bank (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.exam_questions(id) ON DELETE CASCADE,
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  source_type public.exam_type NOT NULL DEFAULT 'quiz',
  wrong_option CHAR(1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(student_id, question_id)
);
ALTER TABLE public.student_mistakes_bank ENABLE ROW LEVEL SECURITY;

-- (14) LESSON COMPLETIONS TABLE
CREATE TABLE IF NOT EXISTS public.lesson_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  watched_duration_seconds INT NOT NULL DEFAULT 0 CHECK (watched_duration_seconds >= 0),
  is_completed BOOLEAN NOT NULL DEFAULT true,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(student_id, lesson_id)
);
ALTER TABLE public.lesson_completions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.daily_watch_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  activity_date DATE NOT NULL,
  watched_seconds INT NOT NULL DEFAULT 0 CHECK (watched_seconds >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(student_id, activity_date)
);
ALTER TABLE public.daily_watch_logs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.server_rate_limits (
  rate_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  hits INT NOT NULL DEFAULT 1 CHECK (hits >= 0)
);
ALTER TABLE public.server_rate_limits ENABLE ROW LEVEL SECURITY;

-- (15) ACTIVATION CODES TABLE
CREATE TABLE IF NOT EXISTS public.activation_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  price_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  is_used BOOLEAN NOT NULL DEFAULT false,
  used_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
ALTER TABLE public.activation_codes ENABLE ROW LEVEL SECURITY;

-- (16) CODE REDEMPTION ATTEMPTS TABLE
CREATE TABLE IF NOT EXISTS public.code_redemption_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempted_code TEXT NOT NULL,
  succeeded BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.code_redemption_attempts ENABLE ROW LEVEL SECURITY;

-- (17) PAYMENT RECEIPTS TABLE
CREATE TABLE IF NOT EXISTS public.payment_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (amount >= 0),
  payment_method public.payment_method NOT NULL DEFAULT 'vodafone_cash',
  sender_phone TEXT NOT NULL CHECK (sender_phone ~ '^01[0125][0-9]{8}$'),
  reference_number TEXT NOT NULL,
  receipt_image_r2_path TEXT NOT NULL,
  file_size_bytes INT NOT NULL DEFAULT 0 CHECK (file_size_bytes > 0 AND file_size_bytes <= 512000),
  grant_instant_access BOOLEAN NOT NULL DEFAULT true,
  status public.payment_status NOT NULL DEFAULT 'pending_review',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_payment_receipts_reference_number UNIQUE (reference_number)
);
ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;

-- (18) COURSE ENROLLMENTS TABLE
CREATE TABLE IF NOT EXISTS public.course_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  enrollment_method public.payment_method NOT NULL DEFAULT 'center_code',
  activation_code_id UUID REFERENCES public.activation_codes(id) ON DELETE SET NULL,
  payment_receipt_id UUID REFERENCES public.payment_receipts(id) ON DELETE SET NULL,
  status public.enrollment_status NOT NULL DEFAULT 'active',
  is_temporary_activation BOOLEAN NOT NULL DEFAULT false,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  UNIQUE(student_id, course_id)
);
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;

-- (19) STUDENT INVOICES TABLE
CREATE TABLE IF NOT EXISTS public.student_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  payment_method public.payment_method NOT NULL,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  reference_number TEXT,
  status public.payment_status NOT NULL DEFAULT 'approved',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.student_invoices ENABLE ROW LEVEL SECURITY;

-- (20) MANUAL LESSON UNLOCKS & FORUM QUESTIONS & NOTIFICATIONS & AUDIT LOGS
CREATE TABLE IF NOT EXISTS public.manual_lesson_unlocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  unlocked_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(student_id, lesson_id)
);
ALTER TABLE public.manual_lesson_unlocks ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.forum_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  grade_level TEXT NOT NULL DEFAULT '3' CHECK (grade_level IN ('prep_3', '1', '2', '3')),
  question_text TEXT NOT NULL CHECK (char_length(trim(question_text)) >= 3),
  question_image_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'answered')),
  is_public BOOLEAN NOT NULL DEFAULT false,
  reply_text TEXT,
  reply_image_url TEXT,
  reply_voice_url TEXT,
  replied_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.forum_questions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('all', 'grade', 'course', 'student')),
  target_grade_level TEXT,
  target_education_type TEXT DEFAULT NULL CHECK (target_education_type IS NULL OR target_education_type IN ('all', 'general', 'azhar', 'languages')),
  target_course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  target_student_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  target_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 3B. IDEMPOTENT MIGRATIONS
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'pending_review';
ALTER TABLE public.courses ADD COLUMN IF NOT EXISTS education_type TEXT NOT NULL DEFAULT 'general';
ALTER TABLE public.courses ADD COLUMN IF NOT EXISTS is_free BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.courses ADD COLUMN IF NOT EXISTS is_suggested BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS allow_review_before_pass BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS unlock_next_while_grading BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS max_attempts INT DEFAULT NULL;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS retake_cooldown_seconds INT NOT NULL DEFAULT 0;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS target_grade_level TEXT DEFAULT NULL;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS target_education_type TEXT NOT NULL DEFAULT 'all';
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS target_course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS show_on_landing BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS reward_text TEXT DEFAULT NULL;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS hide_answers_until_end BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS hide_score_until_end BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS answers_released_manually BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.exams ADD COLUMN IF NOT EXISTS published_notified_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS target_education_type TEXT DEFAULT NULL;
ALTER TABLE public.exam_questions ADD COLUMN IF NOT EXISTS question_type TEXT NOT NULL DEFAULT 'mcq';
ALTER TABLE public.exam_questions ADD COLUMN IF NOT EXISTS essay_input_mode TEXT NOT NULL DEFAULT 'both';
ALTER TABLE public.exam_questions ADD COLUMN IF NOT EXISTS model_answer_text TEXT DEFAULT NULL;
ALTER TABLE public.exam_questions ADD COLUMN IF NOT EXISTS model_answer_image_r2_path TEXT DEFAULT NULL;
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS grading_status TEXT NOT NULL DEFAULT 'graded';
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS graded_at TIMESTAMPTZ;
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS claimed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS passed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS total_questions INT NOT NULL DEFAULT 0;
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS solved_questions INT NOT NULL DEFAULT 0;
ALTER TABLE public.exam_attempts ADD COLUMN IF NOT EXISTS correct_answers_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.exam_attempt_answers ADD COLUMN IF NOT EXISTS essay_text TEXT DEFAULT NULL;
ALTER TABLE public.exam_attempt_answers ADD COLUMN IF NOT EXISTS essay_image_r2_paths TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.exam_attempt_answers ADD COLUMN IF NOT EXISTS awarded_points NUMERIC(7, 2) DEFAULT NULL;
ALTER TABLE public.exam_attempt_answers ADD COLUMN IF NOT EXISTS teacher_feedback TEXT DEFAULT NULL;
ALTER TABLE public.exam_attempt_answers ADD COLUMN IF NOT EXISTS teacher_voice_r2_path TEXT DEFAULT NULL;
ALTER TABLE public.exam_attempt_answers ADD COLUMN IF NOT EXISTS is_graded BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.exam_attempt_answers ADD COLUMN IF NOT EXISTS graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.exam_attempt_answers ADD COLUMN IF NOT EXISTS graded_at TIMESTAMPTZ DEFAULT NULL;

DO $$ BEGIN
  ALTER TABLE public.exams ALTER COLUMN lesson_id DROP NOT NULL;
  ALTER TABLE public.exams ALTER COLUMN min_score TYPE NUMERIC(7, 2);
  ALTER TABLE public.exams ALTER COLUMN avg_score TYPE NUMERIC(7, 2);
  ALTER TABLE public.exams ALTER COLUMN max_score TYPE NUMERIC(7, 2);
  ALTER TABLE public.exam_questions ALTER COLUMN points TYPE NUMERIC(7, 2);
  ALTER TABLE public.exam_questions ALTER COLUMN image_url DROP NOT NULL;
  ALTER TABLE public.exam_questions ALTER COLUMN correct_option DROP NOT NULL;
  ALTER TABLE public.exam_attempts ALTER COLUMN score TYPE NUMERIC(7, 2);
  ALTER TABLE public.exam_attempts ALTER COLUMN score_percentage TYPE NUMERIC(7, 2);
  ALTER TABLE public.exam_attempt_answers ALTER COLUMN awarded_points TYPE NUMERIC(7, 2);
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.exams DROP CONSTRAINT IF EXISTS exams_target_grade_level_check;
  ALTER TABLE public.exams ADD CONSTRAINT exams_target_grade_level_check CHECK (target_grade_level IS NULL OR target_grade_level IN ('prep_3', '1', '2', '3', 'all'));
  ALTER TABLE public.exams DROP CONSTRAINT IF EXISTS exams_target_education_type_check;
  ALTER TABLE public.exams ADD CONSTRAINT exams_target_education_type_check CHECK (target_education_type IN ('all', 'general', 'azhar', 'languages'));
  ALTER TABLE public.exams DROP CONSTRAINT IF EXISTS exams_reward_text_check;
  ALTER TABLE public.exams ADD CONSTRAINT exams_reward_text_check CHECK (reward_text IS NULL OR char_length(BTRIM(reward_text)) <= 240);
  ALTER TABLE public.exams DROP CONSTRAINT IF EXISTS exams_scope_integrity_check;
  ALTER TABLE public.exams ADD CONSTRAINT exams_scope_integrity_check CHECK (
    (exam_type IN ('quiz', 'homework') AND lesson_id IS NOT NULL)
    OR (exam_type = 'comprehensive' AND lesson_id IS NULL AND target_grade_level IS NOT NULL)
  );
  ALTER TABLE public.exams DROP CONSTRAINT IF EXISTS exams_schedule_window_check;
  ALTER TABLE public.exams ADD CONSTRAINT exams_schedule_window_check CHECK (
    starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at
  );
  ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_target_education_type_check;
  ALTER TABLE public.notifications ADD CONSTRAINT notifications_target_education_type_check CHECK (
    target_education_type IS NULL OR target_education_type IN ('all', 'general', 'azhar', 'languages')
  );
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.exam_questions DROP CONSTRAINT IF EXISTS exam_questions_correct_option_check;
  ALTER TABLE public.exam_questions ADD CONSTRAINT exam_questions_correct_option_check CHECK (correct_option IS NULL OR correct_option IN ('a', 'b', 'c', 'd'));
  ALTER TABLE public.exam_questions DROP CONSTRAINT IF EXISTS exam_questions_question_type_check;
  ALTER TABLE public.exam_questions ADD CONSTRAINT exam_questions_question_type_check CHECK (question_type IN ('mcq', 'essay'));
  ALTER TABLE public.exam_questions DROP CONSTRAINT IF EXISTS exam_questions_essay_input_mode_check;
  ALTER TABLE public.exam_questions ADD CONSTRAINT exam_questions_essay_input_mode_check CHECK (essay_input_mode IN ('text_only', 'image_only', 'both'));
  ALTER TABLE public.exam_questions DROP CONSTRAINT IF EXISTS exam_questions_model_answer_text_check;
  ALTER TABLE public.exam_questions ADD CONSTRAINT exam_questions_model_answer_text_check CHECK (model_answer_text IS NULL OR char_length(model_answer_text) <= 5000);
  ALTER TABLE public.exam_questions DROP CONSTRAINT IF EXISTS exam_questions_type_option_check;
  ALTER TABLE public.exam_questions ADD CONSTRAINT exam_questions_type_option_check CHECK (
    (question_type = 'mcq' AND correct_option IN ('a', 'b', 'c', 'd'))
    OR (question_type = 'essay' AND correct_option IS NULL)
  );
  ALTER TABLE public.exam_questions DROP CONSTRAINT IF EXISTS exam_questions_prompt_check;
  ALTER TABLE public.exam_questions ADD CONSTRAINT exam_questions_prompt_check CHECK (
    NULLIF(BTRIM(COALESCE(image_url, '')), '') IS NOT NULL
    OR NULLIF(BTRIM(COALESCE(question_text, '')), '') IS NOT NULL
  );
  ALTER TABLE public.exam_questions DROP CONSTRAINT IF EXISTS exam_questions_essay_model_answer_check;
  ALTER TABLE public.exam_questions ADD CONSTRAINT exam_questions_essay_model_answer_check CHECK (
    question_type = 'mcq'
    OR NULLIF(BTRIM(COALESCE(model_answer_text, '')), '') IS NOT NULL
    OR NULLIF(BTRIM(COALESCE(model_answer_image_r2_path, '')), '') IS NOT NULL
  );
  ALTER TABLE public.exam_attempts DROP CONSTRAINT IF EXISTS exam_attempts_grading_status_check;
  ALTER TABLE public.exam_attempts ADD CONSTRAINT exam_attempts_grading_status_check CHECK (grading_status IN ('graded', 'pending_review'));
  ALTER TABLE public.exam_attempt_answers DROP CONSTRAINT IF EXISTS exam_attempt_answers_essay_text_check;
  ALTER TABLE public.exam_attempt_answers ADD CONSTRAINT exam_attempt_answers_essay_text_check CHECK (essay_text IS NULL OR char_length(essay_text) <= 5000);
  ALTER TABLE public.exam_attempt_answers DROP CONSTRAINT IF EXISTS exam_attempt_answers_essay_images_check;
  ALTER TABLE public.exam_attempt_answers ADD CONSTRAINT exam_attempt_answers_essay_images_check CHECK (cardinality(essay_image_r2_paths) <= 2);
  ALTER TABLE public.exam_attempt_answers DROP CONSTRAINT IF EXISTS exam_attempt_answers_awarded_points_check;
  ALTER TABLE public.exam_attempt_answers ADD CONSTRAINT exam_attempt_answers_awarded_points_check CHECK (awarded_points IS NULL OR awarded_points >= 0);
  ALTER TABLE public.exam_attempt_answers DROP CONSTRAINT IF EXISTS exam_attempt_answers_teacher_feedback_check;
  ALTER TABLE public.exam_attempt_answers ADD CONSTRAINT exam_attempt_answers_teacher_feedback_check CHECK (teacher_feedback IS NULL OR char_length(teacher_feedback) <= 2000);
EXCEPTION WHEN OTHERS THEN NULL; END $$;
ALTER TABLE public.lesson_items ADD COLUMN IF NOT EXISTS video_provider TEXT NOT NULL DEFAULT 'cloudflare_r2';
ALTER TABLE public.lesson_items ADD COLUMN IF NOT EXISTS solution_kind TEXT DEFAULT NULL;
ALTER TABLE public.lesson_items ADD COLUMN IF NOT EXISTS section_title TEXT DEFAULT NULL;
ALTER TABLE public.lesson_items ADD COLUMN IF NOT EXISTS media_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.manual_lesson_unlocks ADD COLUMN IF NOT EXISTS reason TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS active_session_id UUID;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS active_session_started_at TIMESTAMPTZ;
ALTER TABLE public.login_sessions ADD COLUMN IF NOT EXISTS last_logout_at TIMESTAMPTZ;
ALTER TABLE public.login_sessions ADD COLUMN IF NOT EXISTS client_device_id TEXT;
ALTER TABLE public.login_sessions ADD COLUMN IF NOT EXISTS auth_session_id UUID;
ALTER TABLE public.login_sessions ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.login_sessions ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
ALTER TABLE public.login_sessions ADD COLUMN IF NOT EXISTS revoked_reason TEXT;
DO $$ BEGIN
  ALTER TABLE public.login_sessions DROP CONSTRAINT IF EXISTS login_sessions_revoked_reason_check;
  ALTER TABLE public.login_sessions ADD CONSTRAINT login_sessions_revoked_reason_check
    CHECK (revoked_reason IS NULL OR revoked_reason IN ('replaced_by_new_login', 'admin_kick', 'password_change', 'logout', 'suspended'));
EXCEPTION WHEN OTHERS THEN NULL; END $$;
ALTER TABLE public.lesson_completions ADD COLUMN IF NOT EXISTS is_completed BOOLEAN NOT NULL DEFAULT true;

DO $$ BEGIN
  ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_title_length_check;
  ALTER TABLE public.notifications ADD CONSTRAINT notifications_title_length_check CHECK (char_length(BTRIM(title)) BETWEEN 1 AND 200);
  ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_body_length_check;
  ALTER TABLE public.notifications ADD CONSTRAINT notifications_body_length_check CHECK (char_length(BTRIM(body)) BETWEEN 1 AND 2000);
  ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_target_consistency_check;
  ALTER TABLE public.notifications ADD CONSTRAINT notifications_target_consistency_check CHECK (
    (target_type = 'all')
    OR (target_type = 'grade' AND target_grade_level IN ('prep_3', '1', '2', '3'))
    OR (target_type = 'course' AND target_course_id IS NOT NULL)
    OR (target_type = 'student' AND target_student_id IS NOT NULL)
  );
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.lesson_items DROP CONSTRAINT IF EXISTS lesson_items_video_provider_check;
  ALTER TABLE public.lesson_items ADD CONSTRAINT lesson_items_video_provider_check CHECK (video_provider IN ('cloudflare_r2', 'youtube_unlisted'));
  ALTER TABLE public.lesson_items DROP CONSTRAINT IF EXISTS lesson_items_solution_kind_check;
  ALTER TABLE public.lesson_items ADD CONSTRAINT lesson_items_solution_kind_check CHECK (solution_kind IS NULL OR solution_kind IN ('quiz', 'homework'));
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.exam_attempts DROP CONSTRAINT IF EXISTS exam_attempts_status_check;
  ALTER TABLE public.exam_attempts ADD CONSTRAINT exam_attempts_status_check CHECK (status IN ('in_progress', 'submitted', 'expired_submitted'));
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_grade_level_check;
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_grade_level_check CHECK (grade_level IN ('prep_3', '1', '2', '3'));
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS area TEXT NOT NULL DEFAULT 'غير محدد';
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_area_length_check;
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_area_length_check CHECK (char_length(BTRIM(area)) >= 2 AND char_length(BTRIM(area)) <= 80);
  ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_grade_level_check;
  ALTER TABLE public.courses ADD CONSTRAINT courses_grade_level_check CHECK (grade_level IN ('prep_3', '1', '2', '3', 'all'));
  ALTER TABLE public.forum_questions DROP CONSTRAINT IF EXISTS forum_questions_grade_level_check;
  ALTER TABLE public.forum_questions ADD CONSTRAINT forum_questions_grade_level_check CHECK (grade_level IN ('prep_3', '1', '2', '3'));
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.payment_receipts DROP CONSTRAINT IF EXISTS payment_receipts_student_id_fkey;
  ALTER TABLE public.payment_receipts ADD CONSTRAINT payment_receipts_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;
  ALTER TABLE public.payment_receipts DROP CONSTRAINT IF EXISTS payment_receipts_course_id_fkey;
  ALTER TABLE public.payment_receipts ADD CONSTRAINT payment_receipts_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;
  ALTER TABLE public.course_enrollments DROP CONSTRAINT IF EXISTS course_enrollments_course_id_fkey;
  ALTER TABLE public.course_enrollments ADD CONSTRAINT course_enrollments_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;
  ALTER TABLE public.student_invoices DROP CONSTRAINT IF EXISTS student_invoices_student_id_fkey;
  ALTER TABLE public.student_invoices ADD CONSTRAINT student_invoices_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;
  ALTER TABLE public.student_invoices DROP CONSTRAINT IF EXISTS student_invoices_course_id_fkey;
  ALTER TABLE public.student_invoices ADD CONSTRAINT student_invoices_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- 4. INDEXES
CREATE INDEX IF NOT EXISTS idx_profiles_parent_phone ON public.profiles(parent_phone);
CREATE INDEX IF NOT EXISTS idx_login_sessions_user ON public.login_sessions(user_id, last_active_at DESC);
CREATE INDEX IF NOT EXISTS idx_course_modules_map_module ON public.course_modules_map(module_id);
CREATE INDEX IF NOT EXISTS idx_lessons_module ON public.lessons(module_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_exams_lesson ON public.exams(lesson_id);
CREATE INDEX IF NOT EXISTS idx_exams_target_course_id ON public.exams(target_course_id);
CREATE INDEX IF NOT EXISTS idx_exams_comprehensive_active ON public.exams(target_grade_level, is_published, starts_at, ends_at) WHERE exam_type = 'comprehensive' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_lesson_items_lesson ON public.lesson_items(lesson_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_lesson_items_unlock_exam ON public.lesson_items(unlock_after_exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_questions_exam ON public.exam_questions(exam_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_exam_attempts_student_exam ON public.exam_attempts(student_id, exam_id, status);
CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam_finished ON public.exam_attempts(exam_id) WHERE status IN ('submitted', 'expired_submitted');
CREATE INDEX IF NOT EXISTS idx_exam_attempts_pending_grading ON public.exam_attempts(exam_id, submitted_at ASC) WHERE grading_status = 'pending_review';
CREATE INDEX IF NOT EXISTS idx_exam_attempts_claimed_pending ON public.exam_attempts(claimed_by, claimed_at) WHERE grading_status = 'pending_review';
CREATE INDEX IF NOT EXISTS idx_exam_attempts_graded_by ON public.exam_attempts(graded_by);
CREATE INDEX IF NOT EXISTS idx_attempt_answers_question ON public.exam_attempt_answers(question_id);
CREATE INDEX IF NOT EXISTS idx_exam_attempt_answers_graded_by ON public.exam_attempt_answers(graded_by);
CREATE INDEX IF NOT EXISTS idx_student_mistakes_filter ON public.student_mistakes_bank(student_id, source_type);
CREATE INDEX IF NOT EXISTS idx_lesson_completions_student ON public.lesson_completions(student_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_activation_codes_course ON public.activation_codes(course_id);
CREATE INDEX IF NOT EXISTS idx_activation_codes_used_by ON public.activation_codes(used_by);
CREATE INDEX IF NOT EXISTS idx_code_attempts_student_hourly ON public.code_redemption_attempts(student_id, created_at DESC) WHERE succeeded = false;
CREATE INDEX IF NOT EXISTS idx_code_attempts_student_all ON public.code_redemption_attempts(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_receipts_student_hourly ON public.payment_receipts(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_enrollments_student_active ON public.course_enrollments(student_id, status);
CREATE INDEX IF NOT EXISTS idx_enrollments_course ON public.course_enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_receipt ON public.course_enrollments(payment_receipt_id);
CREATE INDEX IF NOT EXISTS idx_invoices_student ON public.student_invoices(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_forum_student_daily ON public.forum_questions(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_forum_public_grade ON public.forum_questions(grade_level, created_at DESC) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_notifications_targets ON public.notifications(target_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lesson_items_exam ON public.lesson_items(exam_id);
CREATE INDEX IF NOT EXISTS idx_mistakes_bank_exam ON public.student_mistakes_bank(exam_id);
CREATE INDEX IF NOT EXISTS idx_mistakes_bank_question ON public.student_mistakes_bank(question_id);
CREATE INDEX IF NOT EXISTS idx_lesson_completions_course ON public.lesson_completions(course_id);
CREATE INDEX IF NOT EXISTS idx_lesson_completions_lesson ON public.lesson_completions(lesson_id);
CREATE INDEX IF NOT EXISTS idx_activation_codes_created_by ON public.activation_codes(created_by);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_course ON public.payment_receipts(course_id);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_reviewed_by ON public.payment_receipts(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_course_enrollments_code ON public.course_enrollments(activation_code_id);
CREATE INDEX IF NOT EXISTS idx_student_invoices_course ON public.student_invoices(course_id);
CREATE INDEX IF NOT EXISTS idx_manual_unlocks_lesson ON public.manual_lesson_unlocks(lesson_id);
CREATE INDEX IF NOT EXISTS idx_manual_unlocks_by ON public.manual_lesson_unlocks(unlocked_by);
CREATE INDEX IF NOT EXISTS idx_forum_questions_course ON public.forum_questions(course_id);
CREATE INDEX IF NOT EXISTS idx_forum_questions_replied_by ON public.forum_questions(replied_by);
CREATE INDEX IF NOT EXISTS idx_notifications_course ON public.notifications(target_course_id);
CREATE INDEX IF NOT EXISTS idx_notifications_student ON public.notifications(target_student_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_status_created ON public.payment_receipts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_target_grade ON public.notifications(target_grade_level, created_at DESC) WHERE target_type = 'grade';
CREATE INDEX IF NOT EXISTS idx_profiles_role_created_active ON public.profiles(role, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_forum_questions_pending ON public.forum_questions(status, created_at DESC) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_courses_published_created ON public.courses(is_published, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_login_sessions_user_device ON public.login_sessions(user_id, device_name, browser_name, os_name);
CREATE INDEX IF NOT EXISTS idx_login_sessions_user_client_device ON public.login_sessions(user_id, client_device_id) WHERE client_device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_login_sessions_user_active ON public.login_sessions(user_id, is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_exam_attempts_student_submitted ON public.exam_attempts(student_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_daily_watch_logs_student_date ON public.daily_watch_logs(student_id, activity_date DESC);

DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  CREATE INDEX IF NOT EXISTS idx_profiles_full_name_trgm ON public.profiles USING gin (full_name gin_trgm_ops);
  CREATE INDEX IF NOT EXISTS idx_profiles_phone_trgm ON public.profiles USING gin (phone gin_trgm_ops);
EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- 5. SECURITY HELPERS & TRIGGERS
CREATE OR REPLACE FUNCTION public.has_admin_permission(p_permission TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.deleted_at IS NULL
      AND p.review_status <> 'suspended'
      AND (
        p.role IN ('super_admin', 'admin')
        OR (p.role = 'assistant' AND COALESCE((p.permissions ->> p_permission)::BOOLEAN, false) = true)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.deleted_at IS NULL
      AND p.review_status <> 'suspended'
      AND p.role = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_current_session_active(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role public.user_role;
  v_active_sid UUID;
  v_jwt_sid_raw TEXT;
  v_jwt_sid UUID;
BEGIN
  IF p_user_id IS NULL THEN RETURN false; END IF;
  IF auth.uid() IS NULL OR p_user_id <> auth.uid() OR current_setting('role', true) = 'service_role' THEN
    RETURN true;
  END IF;

  SELECT p.role, p.active_session_id
  INTO v_role, v_active_sid
  FROM public.profiles p
  WHERE p.id = p_user_id
    AND p.deleted_at IS NULL
    AND p.review_status <> 'suspended';

  IF NOT FOUND THEN RETURN false; END IF;
  IF v_role <> 'student' THEN RETURN true; END IF;

  v_jwt_sid_raw := NULLIF(BTRIM(COALESCE(auth.jwt()->>'session_id', '')), '');
  IF v_jwt_sid_raw IS NULL OR v_active_sid IS NULL THEN
    RETURN false;
  END IF;

  BEGIN
    v_jwt_sid := v_jwt_sid_raw::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN false;
  END;

  RETURN v_jwt_sid = v_active_sid;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_active_student_session()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role public.user_role;
  v_deleted_at TIMESTAMPTZ;
  v_review_status TEXT;
  v_active_sid UUID;
  v_jwt_sid_raw TEXT;
  v_jwt_sid UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT p.role, p.deleted_at, p.review_status, p.active_session_id
  INTO v_role, v_deleted_at, v_review_status, v_active_sid
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF v_deleted_at IS NOT NULL OR v_review_status = 'suspended' THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED: تم إيقاف هذا الحساب مؤقتاً';
  END IF;

  IF v_role <> 'student' THEN
    RETURN;
  END IF;

  v_jwt_sid_raw := NULLIF(BTRIM(COALESCE(auth.jwt()->>'session_id', '')), '');
  IF v_jwt_sid_raw IS NULL OR v_active_sid IS NULL THEN
    RAISE EXCEPTION 'SESSION_REVOKED: تم تسجيل الدخول إلى حسابك من جهاز آخر';
  END IF;

  BEGIN
    v_jwt_sid := v_jwt_sid_raw::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'SESSION_REVOKED: تم تسجيل الدخول إلى حسابك من جهاز آخر';
  END;

  IF v_jwt_sid <> v_active_sid THEN
    RAISE EXCEPTION 'SESSION_REVOKED: تم تسجيل الدخول إلى حسابك من جهاز آخر';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_my_session_active()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role public.user_role;
  v_deleted_at TIMESTAMPTZ;
  v_review_status TEXT;
  v_active_sid UUID;
  v_jwt_sid_raw TEXT;
  v_jwt_sid UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('active', false, 'reason', 'unauthorized');
  END IF;

  SELECT p.role, p.deleted_at, p.review_status, p.active_session_id
  INTO v_role, v_deleted_at, v_review_status, v_active_sid
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF NOT FOUND OR v_deleted_at IS NOT NULL OR v_review_status = 'suspended' THEN
    RETURN jsonb_build_object('active', false, 'reason', 'suspended');
  END IF;

  IF v_role <> 'student' THEN
    RETURN jsonb_build_object('active', true, 'reason', NULL);
  END IF;

  v_jwt_sid_raw := NULLIF(BTRIM(COALESCE(auth.jwt()->>'session_id', '')), '');
  IF v_jwt_sid_raw IS NULL OR v_active_sid IS NULL THEN
    RETURN jsonb_build_object('active', false, 'reason', 'session_revoked');
  END IF;

  BEGIN
    v_jwt_sid := v_jwt_sid_raw::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN jsonb_build_object('active', false, 'reason', 'session_revoked');
  END;

  IF v_jwt_sid <> v_active_sid THEN
    RETURN jsonb_build_object('active', false, 'reason', 'session_revoked');
  END IF;

  RETURN jsonb_build_object('active', true, 'reason', NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.is_active_user(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id
      AND (p_user_id = auth.uid() OR auth.uid() IS NULL OR public.has_admin_permission('manage_students'))
      AND p.deleted_at IS NULL
      AND p.review_status <> 'suspended'
  )
  AND (
    p_user_id IS DISTINCT FROM auth.uid()
    OR public.is_current_session_active(p_user_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_student_enrolled_in_course_or_bundle(p_student_id UUID, p_course_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.course_enrollments ce
    WHERE ce.student_id = p_student_id
      AND (p_student_id = auth.uid() OR auth.uid() IS NULL OR public.has_admin_permission('manage_students'))
      AND ce.status IN ('active', 'temp_active')
      AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
      AND (ce.payment_receipt_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.payment_receipts pr WHERE pr.id = ce.payment_receipt_id AND pr.status = 'rejected'
      ))
      AND (
        ce.course_id = p_course_id
        OR (
          EXISTS (SELECT 1 FROM public.courses cb WHERE cb.id = ce.course_id AND cb.is_bundle = true AND cb.is_published = true AND cb.deleted_at IS NULL)
          AND EXISTS (SELECT 1 FROM public.course_modules_map cmm_h WHERE cmm_h.course_id = p_course_id)
          AND NOT EXISTS (
            SELECT 1 FROM public.course_modules_map cmm_s
            WHERE cmm_s.course_id = p_course_id
              AND NOT EXISTS (
                SELECT 1 FROM public.course_modules_map cmm_b
                WHERE cmm_b.course_id = ce.course_id AND cmm_b.module_id = cmm_s.module_id
              )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.check_persistent_rate_limit(
  p_key TEXT,
  p_max INT,
  p_window_seconds INT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_row public.server_rate_limits;
  v_retry INT := 0;
BEGIN
  IF p_key IS NULL OR BTRIM(p_key) = '' OR p_max <= 0 OR p_window_seconds <= 0 THEN
    RETURN jsonb_build_object('allowed', true, 'retry_after_seconds', 0);
  END IF;

  INSERT INTO public.server_rate_limits (rate_key, window_started_at, hits)
  VALUES (p_key, v_now, 1)
  ON CONFLICT (rate_key) DO UPDATE
  SET window_started_at = CASE
        WHEN public.server_rate_limits.window_started_at + (p_window_seconds * INTERVAL '1 second') <= v_now THEN v_now
        ELSE public.server_rate_limits.window_started_at
      END,
      hits = CASE
        WHEN public.server_rate_limits.window_started_at + (p_window_seconds * INTERVAL '1 second') <= v_now THEN 1
        ELSE public.server_rate_limits.hits + 1
      END
  RETURNING * INTO v_row;

  IF v_row.hits > p_max THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_row.window_started_at + (p_window_seconds * INTERVAL '1 second')) - v_now)))::INT);
    RETURN jsonb_build_object('allowed', false, 'retry_after_seconds', v_retry);
  END IF;

  RETURN jsonb_build_object('allowed', true, 'retry_after_seconds', 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.can_student_view_exam_score(p_exam_id UUID, p_grading_status TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT CASE
      WHEN e.exam_type <> 'comprehensive' THEN true
      WHEN COALESCE(p_grading_status, 'graded') = 'pending_review' THEN false
      WHEN COALESCE(e.hide_score_until_end, false) = true
           AND COALESCE(e.answers_released_manually, false) = false
           AND (e.ends_at IS NULL OR NOW() < (e.ends_at + INTERVAL '60 seconds')) THEN false
      ELSE true
    END
    FROM public.exams e
    WHERE e.id = p_exam_id
  ), true);
$$;

CREATE OR REPLACE FUNCTION public.can_student_reveal_exam_answers(p_student_id UUID, p_exam_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (
    public.has_admin_permission('manage_exams')
    OR (
      p_student_id IS NOT NULL
      AND (p_student_id = auth.uid() OR auth.uid() IS NULL OR public.has_admin_permission('manage_students'))
      AND NOT EXISTS (
        SELECT 1 FROM public.exam_attempts ea_ip
        WHERE ea_ip.exam_id = p_exam_id
          AND ea_ip.student_id = p_student_id
          AND ea_ip.status = 'in_progress'
          AND (ea_ip.expires_at + INTERVAL '60 seconds') > NOW()
      )
      AND EXISTS (
        SELECT 1 FROM public.exams e
        WHERE e.id = p_exam_id
          AND (
            CASE
              WHEN e.exam_type = 'comprehensive' THEN (
                NOT EXISTS (
                  SELECT 1 FROM public.exam_attempts ea_cpr
                  WHERE ea_cpr.exam_id = p_exam_id
                    AND ea_cpr.student_id = p_student_id
                    AND ea_cpr.grading_status = 'pending_review'
                )
                AND EXISTS (
                  SELECT 1 FROM public.exam_attempts ea_cg
                  WHERE ea_cg.exam_id = p_exam_id
                    AND ea_cg.student_id = p_student_id
                    AND ea_cg.status IN ('submitted', 'expired_submitted')
                    AND ea_cg.grading_status = 'graded'
                )
                AND (
                  COALESCE(e.hide_answers_until_end, true) = false
                  OR COALESCE(e.answers_released_manually, false) = true
                  OR (e.ends_at IS NOT NULL AND NOW() >= (e.ends_at + INTERVAL '60 seconds'))
                )
              )
              ELSE (
                (
                  (COALESCE(e.allow_review_before_pass, false) = true OR e.exam_type = 'homework')
                  AND EXISTS (
                    SELECT 1 FROM public.exam_attempts ea_sub
                    WHERE ea_sub.exam_id = p_exam_id
                      AND ea_sub.student_id = p_student_id
                      AND ea_sub.status IN ('submitted', 'expired_submitted')
                  )
                )
                OR EXISTS (
                  SELECT 1 FROM public.exam_attempts ea_p
                  WHERE ea_p.exam_id = p_exam_id
                    AND ea_p.student_id = p_student_id
                    AND ea_p.status = 'submitted'
                    AND ea_p.grading_status = 'graded'
                    AND ea_p.passed = true
                )
                OR (
                  e.max_attempts IS NOT NULL
                  AND NOT EXISTS (
                    SELECT 1 FROM public.exam_attempts ea_pr
                    WHERE ea_pr.exam_id = p_exam_id
                      AND ea_pr.student_id = p_student_id
                      AND ea_pr.grading_status = 'pending_review'
                  )
                  AND (
                    SELECT COUNT(*)::INT FROM public.exam_attempts ea_c
                    WHERE ea_c.exam_id = p_exam_id
                      AND ea_c.student_id = p_student_id
                      AND ea_c.status IN ('submitted', 'expired_submitted')
                      AND ea_c.grading_status = 'graded'
                  ) >= e.max_attempts
                )
                OR (
                  EXISTS (
                    SELECT 1 FROM public.student_mistakes_bank smb
                    WHERE smb.student_id = p_student_id
                      AND smb.exam_id = p_exam_id
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM public.exam_attempts ea_any
                    WHERE ea_any.exam_id = p_exam_id
                      AND ea_any.student_id = p_student_id
                  )
                )
              )
            END
          )
      )
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.sync_profile_role_to_auth_metadata()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT') OR (NEW.role IS DISTINCT FROM OLD.role) OR (NEW.permissions IS DISTINCT FROM OLD.permissions) THEN
    UPDATE auth.users
    SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
      'role', NEW.role::text,
      'permissions', NEW.permissions
    )
    WHERE id = NEW.id;

    IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
      INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
      VALUES (
        auth.uid(),
        'STAFF_ROLE_OR_PERMS_UPDATE',
        NEW.id,
        jsonb_build_object('old_role', OLD.role, 'new_role', NEW.role, 'old_perms', OLD.permissions, 'new_perms', NEW.permissions)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_role_to_jwt ON public.profiles;
CREATE TRIGGER trg_sync_profile_role_to_jwt
AFTER INSERT OR UPDATE OF role, permissions ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.sync_profile_role_to_auth_metadata();

CREATE OR REPLACE FUNCTION public.write_profile_status_audit_log(
  p_actor_id UUID,
  p_target_id UUID,
  p_review_status TEXT,
  p_deleted_at TIMESTAMPTZ,
  p_instant_activation_banned BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() = 0 THEN
    RAISE EXCEPTION 'FORBIDDEN_DIRECT_CALL';
  END IF;
  INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
  VALUES (
    p_actor_id,
    'PROFILE_STATUS_UPDATED',
    p_target_id,
    jsonb_build_object(
      'review_status', p_review_status,
      'deleted_at', p_deleted_at,
      'instant_activation_banned', p_instant_activation_banned
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_caller_role public.user_role;
BEGIN
  -- 0. Never allow locking out, suspending, or demoting super_admin
  IF OLD.role = 'super_admin' THEN
    IF NEW.deleted_at IS NOT NULL OR NEW.review_status = 'suspended' THEN
      RAISE EXCEPTION 'FORBIDDEN_SUPER_ADMIN_LOCKOUT: لا يمكن إيقاف أو حذف حساب المدير العام للمنصة';
    END IF;
    NEW.role := 'super_admin';
  END IF;

  IF current_user = 'authenticated' THEN
    -- 0b. Active session pointers are exclusively managed by SECURITY DEFINER RPCs / service_role
    NEW.active_session_id := OLD.active_session_id;
    NEW.active_session_started_at := OLD.active_session_started_at;

    v_caller_role := CASE WHEN public.is_super_admin() THEN 'super_admin'::public.user_role ELSE 'student'::public.user_role END;

    -- 1. Non-super_admin can NEVER modify another staff member's profile (assistant/admin/super_admin)
    IF OLD.role <> 'student' AND NEW.id <> auth.uid() AND COALESCE(v_caller_role, 'student') <> 'super_admin' THEN
      RAISE EXCEPTION 'FORBIDDEN_STAFF_MODIFICATION: لا يملك المساعد صلاحية تعديل أو إيقاف حسابات الكادر الإداري';
    END IF;

    -- 2. Role & permissions can ONLY be changed by a super_admin on ANOTHER user's row
    IF NEW.id = auth.uid() OR COALESCE(v_caller_role, 'student') <> 'super_admin' THEN
      NEW.role := OLD.role;
      NEW.permissions := OLD.permissions;
    END IF;

    -- 3. Prevent promoting someone else to super_admin via client API
    IF NEW.role = 'super_admin' AND OLD.role <> 'super_admin' THEN
      NEW.role := OLD.role;
    END IF;

    -- 4. Student management fields can only be modified by staff with manage_students permission
    IF NOT public.has_admin_permission('manage_students') THEN
      NEW.is_verified_by_admin := OLD.is_verified_by_admin;
      NEW.review_status := OLD.review_status;
      NEW.instant_activation_banned := OLD.instant_activation_banned;
      NEW.phone := OLD.phone;
      NEW.parent_phone := OLD.parent_phone;
      NEW.grade_level := OLD.grade_level;
      NEW.education_type := OLD.education_type;
      NEW.created_at := OLD.created_at;
      NEW.deleted_at := OLD.deleted_at;
      IF NEW.last_notifications_read_at IS NOT NULL AND NEW.last_notifications_read_at > (NOW() + INTERVAL '1 minute') THEN
        NEW.last_notifications_read_at := NOW();
      END IF;
    END IF;

    IF char_length(BTRIM(COALESCE(NEW.full_name, ''))) < 3 OR char_length(BTRIM(COALESCE(NEW.full_name, ''))) > 80 THEN
      RAISE EXCEPTION 'INVALID_FULL_NAME: الاسم يجب أن يتراوح بين 3 و 80 حرفاً';
    END IF;
    NEW.full_name := BTRIM(NEW.full_name);

    IF char_length(BTRIM(COALESCE(NEW.governorate, ''))) < 2 OR char_length(BTRIM(COALESCE(NEW.governorate, ''))) > 50 THEN
      RAISE EXCEPTION 'INVALID_GOVERNORATE: يرجى اختيار محافظة صحيحة';
    END IF;
    NEW.governorate := BTRIM(NEW.governorate);

    IF char_length(BTRIM(COALESCE(NEW.area, ''))) < 2 OR char_length(BTRIM(COALESCE(NEW.area, ''))) > 80 THEN
      RAISE EXCEPTION 'INVALID_AREA: يرجى كتابة المنطقة بشكل صحيح';
    END IF;
    NEW.area := BTRIM(NEW.area);

    IF NEW.gender NOT IN ('male', 'female') THEN
      RAISE EXCEPTION 'INVALID_GENDER: النوع يجب أن يكون ذكر أو أنثى';
    END IF;

    IF (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at) OR (NEW.review_status IS DISTINCT FROM OLD.review_status) OR (NEW.instant_activation_banned IS DISTINCT FROM OLD.instant_activation_banned) THEN
      PERFORM public.write_profile_status_audit_log(
        auth.uid(),
        NEW.id,
        NEW.review_status,
        NEW.deleted_at,
        NEW.instant_activation_banned
      );
    END IF;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_sensitive_columns();

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_domain TEXT;
  v_email_phone TEXT;
  v_parent_phone TEXT;
  v_staff_role public.user_role := 'student';
  v_staff_perms JSONB := '{}'::jsonb;
BEGIN
  v_domain := LOWER(SPLIT_PART(COALESCE(NEW.email, ''), '@', 2));
  v_email_phone := SPLIT_PART(COALESCE(NEW.email, ''), '@', 1);

  -- Staff roles are ONLY granted when explicitly set in raw_app_meta_data (service_role only), NEVER from email domain alone
  IF (NEW.raw_app_meta_data ->> 'role') IN ('super_admin', 'admin', 'assistant') THEN
    v_staff_role := (NEW.raw_app_meta_data ->> 'role')::public.user_role;
    v_staff_perms := CASE
      WHEN v_staff_role IN ('super_admin', 'admin') THEN '{"manage_students":true,"manage_courses":true,"manage_exams":true,"manage_payments":true,"manage_forum":true,"manage_settings":true}'::jsonb
      ELSE COALESCE(NEW.raw_app_meta_data -> 'permissions', '{}'::jsonb)
    END;
    IF v_email_phone !~ '^01[0125][0-9]{8}$' THEN
      v_email_phone := COALESCE(NEW.raw_app_meta_data ->> 'phone', NEW.raw_user_meta_data ->> 'phone');
    END IF;
    IF v_email_phone IS NULL OR v_email_phone !~ '^01[0125][0-9]{8}$' THEN
      v_email_phone := '010' || LPAD((MOD(ABS(HASHTEXT(NEW.id::text)), 100000000))::text, 8, '0');
    END IF;
    v_parent_phone := COALESCE(NEW.raw_user_meta_data ->> 'parent_phone', '01500000000');
    IF v_parent_phone = v_email_phone THEN
      v_parent_phone := '015' || LPAD((MOD(ABS(HASHTEXT(NEW.id::text || '_parent')), 100000000))::text, 8, '0');
    END IF;
  ELSE
    IF v_domain <> 'student.platform.local' OR v_email_phone !~ '^01[0125][0-9]{8}$' THEN
      RAISE EXCEPTION 'INVALID_REGISTRATION_EMAIL_DOMAIN: التسجيل متاح فقط عبر رقم الهاتف المصري المكون من 11 رقماً';
    END IF;

    IF (NEW.raw_user_meta_data ->> 'phone') IS NOT NULL AND (NEW.raw_user_meta_data ->> 'phone') <> v_email_phone THEN
      RAISE EXCEPTION 'PHONE_METADATA_MISMATCH: رقم الهاتف في البيانات يجب أن يتطابق تماماً مع رقم الحساب المسجل';
    END IF;

    v_parent_phone := REGEXP_REPLACE(COALESCE(NEW.raw_user_meta_data ->> 'parent_phone', ''), '\D', '', 'g');
    IF v_parent_phone !~ '^01[0125][0-9]{8}$' OR v_parent_phone = v_email_phone THEN
      RAISE EXCEPTION 'INVALID_PARENT_PHONE: يجب إدخال رقم هاتف ولي أمر صحيح ومختلف عن رقم الطالب';
    END IF;
  END IF;

  INSERT INTO public.profiles (
    id, full_name, phone, parent_phone, grade_level, education_type, governorate, area, gender, role, permissions
  )
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), 'طالب جديد'),
    v_email_phone,
    v_parent_phone,
    CASE WHEN (NEW.raw_user_meta_data ->> 'grade_level') IN ('prep_3', '1', '2', '3') THEN (NEW.raw_user_meta_data ->> 'grade_level') ELSE '3' END,
    CASE WHEN (NEW.raw_user_meta_data ->> 'education_type') IN ('general', 'azhar', 'languages') THEN (NEW.raw_user_meta_data ->> 'education_type') ELSE 'general' END,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'governorate'), ''), 'الإسكندرية'),
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'area'), ''), 'غير محدد'),
    CASE WHEN (NEW.raw_user_meta_data ->> 'gender') IN ('male', 'female') THEN (NEW.raw_user_meta_data ->> 'gender') ELSE 'male' END,
    v_staff_role,
    v_staff_perms
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

CREATE OR REPLACE FUNCTION public.enforce_payment_receipt_limits()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_hourly_count INT;
  v_is_banned BOOLEAN;
  v_course RECORD;
  v_clean_phone TEXT;
  v_clean_ref TEXT;
  v_clean_path TEXT;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF NOT public.is_active_user(v_actor_id) THEN RAISE EXCEPTION 'ACCOUNT_SUSPENDED: تم إيقاف هذا الحساب مؤقتاً'; END IF;
  NEW.student_id := v_actor_id;
  NEW.status := 'pending_review';
  NEW.reviewed_by := NULL;
  NEW.reviewed_at := NULL;

  IF NEW.payment_method IS NULL OR NEW.payment_method NOT IN ('vodafone_cash', 'instapay') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_METHOD: وسيلة الدفع غير صالحة لرفع الإيصالات';
  END IF;

  v_clean_phone := REGEXP_REPLACE(TRANSLATE(COALESCE(NEW.sender_phone, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\s+', '', 'g');
  IF v_clean_phone !~ '^01[0125][0-9]{8}$' THEN
    RAISE EXCEPTION 'INVALID_SENDER_PHONE: رقم المحول يجب أن يكون رقم هاتف مصري صحيح مكون من 11 رقماً';
  END IF;
  NEW.sender_phone := v_clean_phone;

  v_clean_ref := UPPER(REGEXP_REPLACE(TRANSLATE(COALESCE(NEW.reference_number, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\s+', '', 'g'));
  IF char_length(v_clean_ref) < 3 OR char_length(v_clean_ref) > 60 THEN
    RAISE EXCEPTION 'INVALID_REFERENCE_NUMBER: الرقم المرجعي للتحويل غير صالح';
  END IF;
  NEW.reference_number := v_clean_ref;

  v_clean_path := BTRIM(COALESCE(NEW.receipt_image_r2_path, ''));
  IF v_clean_path = ''
     OR v_clean_path ~* '^(https?:|//)'
     OR v_clean_path LIKE '%..%'
     OR NOT (
       v_clean_path ~ '^(r2://)?receipts/[A-Za-z0-9._/-]+$'
       OR v_clean_path ~* '^r2://[A-Za-z0-9._-]+\.(webp|jpe?g|png)$'
     ) THEN
    RAISE EXCEPTION 'INVALID_RECEIPT_PATH: مسار صورة الإيصال غير صالح';
  END IF;
  NEW.receipt_image_r2_path := v_clean_path;

  PERFORM pg_advisory_xact_lock(hashtext('receipt_rate_limit_' || v_actor_id::text));

  IF NEW.file_size_bytes <= 0 OR NEW.file_size_bytes > 512000 THEN
    RAISE EXCEPTION 'IMAGE_TOO_LARGE: حجم صورة الإيصال يجب ألا يتجاوز 500 كيلوبايت';
  END IF;

  SELECT price, is_published, is_free INTO v_course
  FROM public.courses
  WHERE id = NEW.course_id AND deleted_at IS NULL;
  IF NOT FOUND OR COALESCE(v_course.is_published, false) = false THEN
    RAISE EXCEPTION 'COURSE_NOT_FOUND';
  END IF;
  IF COALESCE(v_course.is_free, false) = true OR COALESCE(v_course.price, 0) <= 0 THEN
    RAISE EXCEPTION 'COURSE_IS_FREE: هذا الكورس مجاني ولا يتطلب رفع إيصال دفع';
  END IF;
  NEW.amount := v_course.price;

  IF EXISTS (
    SELECT 1 FROM public.course_enrollments
    WHERE student_id = v_actor_id AND course_id = NEW.course_id
      AND status = 'active' AND (expires_at IS NULL OR expires_at > NOW())
  ) THEN
    RAISE EXCEPTION 'ALREADY_ACTIVE_ENROLLED: أنت مشترك بالفعل باشتراك مفعل في هذا الكورس';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payment_receipts
    WHERE student_id = v_actor_id AND course_id = NEW.course_id AND status = 'pending_review'
  ) THEN
    RAISE EXCEPTION 'PENDING_RECEIPT_EXISTS: لديك إيصال دفع قيد المراجعة بالفعل لهذا الكورس، يرجى انتظار مراجعته قبل رفع إيصال آخر';
  END IF;

  SELECT COUNT(*) INTO v_hourly_count
  FROM public.payment_receipts
  WHERE student_id = v_actor_id AND created_at > (NOW() - INTERVAL '1 hour');

  IF v_hourly_count >= 3 THEN
    RAISE EXCEPTION 'RECEIPT_RATE_LIMIT: لقد تجاوزت الحد المسموح (3 إيصالات في الساعة)';
  END IF;

  SELECT COALESCE(instant_activation_banned, false) INTO v_is_banned
  FROM public.profiles WHERE id = v_actor_id;

  NEW.grant_instant_access := NOT v_is_banned;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_payment_receipt_limits ON public.payment_receipts;
CREATE TRIGGER trg_enforce_payment_receipt_limits
BEFORE INSERT ON public.payment_receipts
FOR EACH ROW EXECUTE FUNCTION public.enforce_payment_receipt_limits();

CREATE OR REPLACE FUNCTION public.grant_temp_enrollment_on_receipt()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.grant_instant_access = true THEN
    INSERT INTO public.course_enrollments (
      student_id, course_id, enrollment_method, payment_receipt_id, status, is_temporary_activation, enrolled_at, expires_at
    )
    VALUES (
      NEW.student_id, NEW.course_id, NEW.payment_method, NEW.id, 'temp_active', true, NOW(), NOW() + INTERVAL '24 hours'
    )
    ON CONFLICT (student_id, course_id) DO UPDATE
    SET status = 'temp_active',
        enrollment_method = EXCLUDED.enrollment_method,
        payment_receipt_id = NEW.id,
        is_temporary_activation = true,
        enrolled_at = NOW(),
        expires_at = NOW() + INTERVAL '24 hours'
    WHERE public.course_enrollments.status <> 'active'
       OR (public.course_enrollments.expires_at IS NOT NULL AND public.course_enrollments.expires_at <= NOW());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grant_temp_enrollment ON public.payment_receipts;
CREATE TRIGGER trg_grant_temp_enrollment
AFTER INSERT ON public.payment_receipts
FOR EACH ROW EXECUTE FUNCTION public.grant_temp_enrollment_on_receipt();

CREATE OR REPLACE FUNCTION public.handle_payment_receipt_review()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_validity_days INT;
BEGIN
  -- Freeze all immutable financial and ownership columns against tampering during review
  NEW.id := OLD.id;
  NEW.student_id := OLD.student_id;
  NEW.course_id := OLD.course_id;
  NEW.amount := OLD.amount;
  NEW.payment_method := OLD.payment_method;
  NEW.sender_phone := OLD.sender_phone;
  NEW.reference_number := OLD.reference_number;
  NEW.receipt_image_r2_path := OLD.receipt_image_r2_path;
  NEW.file_size_bytes := OLD.file_size_bytes;
  NEW.grant_instant_access := OLD.grant_instant_access;
  NEW.created_at := OLD.created_at;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status <> 'pending_review' THEN
      RAISE EXCEPTION 'RECEIPT_ALREADY_REVIEWED: تم حسم ومراجعة هذا الإيصال مسبقاً ولا يمكن تعديل حالته';
    END IF;

    IF NEW.status = 'cancelled' THEN
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
    ELSE
      NEW.reviewed_by := auth.uid();
      NEW.reviewed_at := NOW();
    END IF;

    SELECT COALESCE(validity_days, 365) INTO v_validity_days
    FROM public.courses WHERE id = NEW.course_id;

    IF NEW.status = 'approved' THEN
      INSERT INTO public.course_enrollments (
        student_id, course_id, enrollment_method, payment_receipt_id, status, is_temporary_activation, enrolled_at, expires_at
      )
      VALUES (
        NEW.student_id, NEW.course_id, NEW.payment_method, NEW.id, 'active', false, NOW(), NOW() + (v_validity_days * INTERVAL '1 day')
      )
      ON CONFLICT (student_id, course_id) DO UPDATE
      SET status = 'active',
          enrollment_method = EXCLUDED.enrollment_method,
          payment_receipt_id = NEW.id,
          is_temporary_activation = false,
          enrolled_at = NOW(),
          expires_at = NOW() + (v_validity_days * INTERVAL '1 day');

      INSERT INTO public.student_invoices (student_id, course_id, payment_method, amount, reference_number, status)
      VALUES (NEW.student_id, NEW.course_id, NEW.payment_method, NEW.amount, NEW.reference_number, 'approved');

      INSERT INTO public.notifications (title, body, target_type, target_student_id)
      VALUES ('تم تفعيل اشتراكك بنجاح 🎉', 'تم مراجعة وقبول إيصال الدفع الخاص بك وتفعيل الكورس نهائياً.', 'student', NEW.student_id);

    ELSIF NEW.status = 'rejected' THEN
      UPDATE public.course_enrollments
      SET status = 'revoked'
      WHERE payment_receipt_id = NEW.id AND is_temporary_activation = true AND status <> 'active';

      UPDATE public.profiles
      SET instant_activation_banned = true
      WHERE id = NEW.student_id;

      INSERT INTO public.student_invoices (student_id, course_id, payment_method, amount, reference_number, status)
      VALUES (NEW.student_id, NEW.course_id, NEW.payment_method, NEW.amount, NEW.reference_number, 'rejected');

      INSERT INTO public.notifications (title, body, target_type, target_student_id)
      VALUES ('تم رفض إيصال التحويل ⚠️', 'تم إيقاف التفعيل المؤقت للكورس لعدم صحة بيانات الإيصال المرفوع.', 'student', NEW.student_id);
    ELSIF NEW.status = 'cancelled' THEN
      NULL;
    END IF;

    IF NEW.status IN ('approved', 'rejected') THEN
      INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
      VALUES (auth.uid(), 'PAYMENT_RECEIPT_' || UPPER(NEW.status::text), NEW.id, jsonb_build_object('student_id', NEW.student_id, 'course_id', NEW.course_id, 'amount', NEW.amount));
    END IF;
  ELSE
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_payment_receipt_review ON public.payment_receipts;
CREATE TRIGGER trg_handle_payment_receipt_review
BEFORE UPDATE ON public.payment_receipts
FOR EACH ROW EXECUTE FUNCTION public.handle_payment_receipt_review();

CREATE OR REPLACE FUNCTION public.enforce_forum_question_limits()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_daily_count INT;
  v_clean_img TEXT;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF NOT public.is_active_user(v_actor_id) THEN RAISE EXCEPTION 'ACCOUNT_SUSPENDED: تم إيقاف هذا الحساب مؤقتاً'; END IF;
  NEW.student_id := v_actor_id;
  NEW.is_public := false;
  NEW.status := 'pending';
  NEW.reply_text := NULL;
  NEW.reply_image_url := NULL;
  NEW.reply_voice_url := NULL;
  NEW.replied_by := NULL;
  NEW.replied_at := NULL;

  NEW.question_text := BTRIM(COALESCE(NEW.question_text, ''));
  IF char_length(NEW.question_text) < 3 OR char_length(NEW.question_text) > 2000 THEN
    RAISE EXCEPTION 'INVALID_QUESTION_TEXT: نص السؤال يجب أن يتراوح بين 3 و 2000 حرف';
  END IF;

  IF NEW.question_image_url IS NOT NULL THEN
    v_clean_img := BTRIM(NEW.question_image_url);
    IF v_clean_img = '' THEN
      NEW.question_image_url := NULL;
    ELSIF v_clean_img ~* '^(https?:|//)'
       OR v_clean_img LIKE '%..%'
       OR v_clean_img !~ ('^(r2://)?forum/' || v_actor_id::text || '/[A-Za-z0-9._-]+$') THEN
      RAISE EXCEPTION 'INVALID_FORUM_IMAGE_PATH: مسار صورة السؤال غير صالح';
    ELSE
      NEW.question_image_url := v_clean_img;
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('forum_rate_limit_' || v_actor_id::text));

  SELECT COUNT(*) INTO v_daily_count
  FROM public.forum_questions
  WHERE student_id = v_actor_id AND created_at > (NOW() - INTERVAL '24 hours');

  IF v_daily_count >= 5 THEN
    RAISE EXCEPTION 'FORUM_RATE_LIMIT: لا يمكنك إرسال أكثر من 5 أسئلة خلال 24 ساعة';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_forum_question_limits ON public.forum_questions;
CREATE TRIGGER trg_enforce_forum_question_limits
BEFORE INSERT ON public.forum_questions
FOR EACH ROW EXECUTE FUNCTION public.enforce_forum_question_limits();

CREATE OR REPLACE FUNCTION public.notify_student_on_forum_reply()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_has_reply BOOLEAN;
  v_is_first_answer BOOLEAN;
  v_reply_changed BOOLEAN;
  v_snippet TEXT;
  v_title TEXT;
  v_body TEXT;
  v_media_suffix TEXT := '';
BEGIN
  IF NEW.student_id IS NULL OR NEW.status <> 'answered' THEN
    RETURN NEW;
  END IF;

  v_has_reply :=
    NULLIF(BTRIM(COALESCE(NEW.reply_text, '')), '') IS NOT NULL
    OR NULLIF(BTRIM(COALESCE(NEW.reply_image_url, '')), '') IS NOT NULL
    OR NULLIF(BTRIM(COALESCE(NEW.reply_voice_url, '')), '') IS NOT NULL;

  IF NOT v_has_reply THEN
    RETURN NEW;
  END IF;

  v_is_first_answer := (OLD.status IS DISTINCT FROM 'answered');
  v_reply_changed := (
    NEW.reply_text IS DISTINCT FROM OLD.reply_text
    OR NEW.reply_image_url IS DISTINCT FROM OLD.reply_image_url
    OR NEW.reply_voice_url IS DISTINCT FROM OLD.reply_voice_url
  );

  IF NOT (v_is_first_answer OR v_reply_changed) THEN
    RETURN NEW;
  END IF;

  v_snippet := LEFT(BTRIM(COALESCE(NEW.question_text, '')), 70);
  IF char_length(BTRIM(COALESCE(NEW.question_text, ''))) > 70 THEN
    v_snippet := v_snippet || '...';
  END IF;

  IF NULLIF(BTRIM(COALESCE(NEW.reply_voice_url, '')), '') IS NOT NULL THEN
    v_media_suffix := ' والاستماع للرد الصوتي 🎙️';
  ELSIF NULLIF(BTRIM(COALESCE(NEW.reply_image_url, '')), '') IS NOT NULL THEN
    v_media_suffix := ' ومشاهدة الصورة التوضيحية 🖼️';
  END IF;

  IF v_is_first_answer THEN
    v_title := 'تم الرد على سؤالك في المنتدى 💬';
    v_body := 'قام مستر عمار رزق بالرد على سؤالك: "' || v_snippet || '" — افتح المنتدى لمشاهدة الإجابة' || v_media_suffix || '.';
  ELSE
    v_title := 'تم تحديث الرد على سؤالك في المنتدى 💬';
    v_body := 'تم تحديث إجابة مستر عمار رزق على سؤالك: "' || v_snippet || '" — افتح المنتدى للاطلاع على التحديث' || v_media_suffix || '.';
  END IF;

  INSERT INTO public.notifications (title, body, target_type, target_student_id)
  VALUES (v_title, v_body, 'student', NEW.student_id);

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_student_on_forum_reply() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_student_on_forum_reply ON public.forum_questions;
CREATE TRIGGER trg_notify_student_on_forum_reply
AFTER UPDATE ON public.forum_questions
FOR EACH ROW EXECUTE FUNCTION public.notify_student_on_forum_reply();

CREATE OR REPLACE FUNCTION public.regrade_question_after_key_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_exam_type public.exam_type;
  v_pass_pct INT;
BEGIN
  IF (NEW.correct_option IS DISTINCT FROM OLD.correct_option)
     OR (NEW.points IS DISTINCT FROM OLD.points)
     OR (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at) THEN

    SELECT exam_type, COALESCE(pass_percentage, 50) INTO v_exam_type, v_pass_pct
    FROM public.exams WHERE id = NEW.exam_id;

    IF NEW.question_type = 'mcq' AND (NEW.correct_option IS DISTINCT FROM OLD.correct_option OR NEW.points IS DISTINCT FROM OLD.points) THEN
      UPDATE public.exam_attempt_answers eaa
      SET is_correct = COALESCE(eaa.selected_option = NEW.correct_option, false),
          awarded_points = CASE WHEN COALESCE(eaa.selected_option = NEW.correct_option, false) THEN NEW.points ELSE 0 END
      FROM public.exam_attempts ea
      WHERE eaa.attempt_id = ea.id
        AND eaa.question_id = NEW.id
        AND ea.exam_id = NEW.exam_id
        AND ea.status IN ('submitted', 'expired_submitted');
    ELSIF NEW.question_type = 'essay' AND NEW.points IS DISTINCT FROM OLD.points THEN
      UPDATE public.exam_attempt_answers eaa
      SET awarded_points = LEAST(eaa.awarded_points, NEW.points),
          is_correct = (LEAST(eaa.awarded_points, NEW.points) >= NEW.points)
      FROM public.exam_attempts ea
      WHERE eaa.attempt_id = ea.id
        AND eaa.question_id = NEW.id
        AND ea.exam_id = NEW.exam_id
        AND ea.status IN ('submitted', 'expired_submitted')
        AND eaa.awarded_points IS NOT NULL;
    END IF;

    WITH recalculated AS (
      SELECT
        ea.id AS attempt_id,
        ea.status AS attempt_status,
        ea.grading_status AS attempt_grading_status,
        COALESCE(SUM(
          CASE
            WHEN eq.question_type = 'essay' THEN COALESCE(eaa.awarded_points, 0)
            WHEN eaa.is_correct THEN eq.points
            ELSE 0
          END
        ), 0)::NUMERIC(7, 2) AS new_score,
        COUNT(*) FILTER (
          WHERE (eq.question_type = 'mcq' AND eaa.is_correct = true)
             OR (eq.question_type = 'essay' AND eaa.is_graded = true AND COALESCE(eaa.awarded_points, 0) >= eq.points)
        )::INT AS new_correct_count,
        GREATEST(1, COALESCE(SUM(eq.points), 1))::NUMERIC(7, 2) AS total_points
      FROM public.exam_attempts ea
      JOIN public.exam_questions eq
        ON eq.exam_id = ea.exam_id
       AND eq.deleted_at IS NULL
       AND (cardinality(ea.assigned_question_ids) = 0 OR eq.id = ANY(ea.assigned_question_ids))
      LEFT JOIN public.exam_attempt_answers eaa
        ON eaa.attempt_id = ea.id AND eaa.question_id = eq.id
      WHERE ea.exam_id = NEW.exam_id AND ea.status IN ('submitted', 'expired_submitted')
      GROUP BY ea.id, ea.status, ea.grading_status
    )
    UPDATE public.exam_attempts ea
    SET score = r.new_score,
        correct_answers_count = r.new_correct_count,
        score_percentage = ROUND((r.new_score::NUMERIC / r.total_points::NUMERIC) * 100, 2),
        passed = (
          r.attempt_status = 'submitted'
          AND r.attempt_grading_status = 'graded'
          AND (r.new_score::NUMERIC * 100) >= (r.total_points::NUMERIC * v_pass_pct::NUMERIC)
        )
    FROM recalculated r WHERE ea.id = r.attempt_id;

    UPDATE public.exams e
    SET min_score = stats.min_s, avg_score = stats.avg_s, max_score = stats.max_s, completions_count = stats.comp_c
    FROM (
      SELECT
        COALESCE(MIN(score), 0)::NUMERIC(7, 2) AS min_s,
        COALESCE(ROUND(AVG(score), 2), 0)::NUMERIC(7, 2) AS avg_s,
        COALESCE(MAX(score), 0)::NUMERIC(7, 2) AS max_s,
        COUNT(*)::INT AS comp_c
      FROM public.exam_attempts
      WHERE exam_id = NEW.exam_id
        AND status IN ('submitted', 'expired_submitted')
        AND grading_status = 'graded'
    ) stats
    WHERE e.id = NEW.exam_id;

    IF NEW.deleted_at IS NOT NULL OR NEW.question_type = 'essay' THEN
      DELETE FROM public.student_mistakes_bank WHERE question_id = NEW.id;
    ELSE
      DELETE FROM public.student_mistakes_bank smb
      WHERE smb.question_id = NEW.id
        AND EXISTS (
          SELECT 1 FROM (
            SELECT DISTINCT ON (ea.student_id) ea.student_id, eaa.selected_option
            FROM public.exam_attempts ea
            JOIN public.exam_attempt_answers eaa ON eaa.attempt_id = ea.id AND eaa.question_id = NEW.id
            WHERE ea.exam_id = NEW.exam_id AND ea.status IN ('submitted', 'expired_submitted')
            ORDER BY ea.student_id, ea.submitted_at DESC NULLS LAST
          ) latest
          WHERE latest.student_id = smb.student_id AND latest.selected_option = NEW.correct_option
        );

      INSERT INTO public.student_mistakes_bank (student_id, question_id, exam_id, source_type, wrong_option, updated_at)
      SELECT latest.student_id, NEW.id, NEW.exam_id, v_exam_type, latest.selected_option, NOW()
      FROM (
        SELECT DISTINCT ON (ea.student_id) ea.student_id, eaa.selected_option
        FROM public.exam_attempts ea
        LEFT JOIN public.exam_attempt_answers eaa ON eaa.attempt_id = ea.id AND eaa.question_id = NEW.id
        WHERE ea.exam_id = NEW.exam_id
          AND ea.status IN ('submitted', 'expired_submitted')
          AND (cardinality(ea.assigned_question_ids) = 0 OR NEW.id = ANY(ea.assigned_question_ids))
        ORDER BY ea.student_id, ea.submitted_at DESC NULLS LAST
      ) latest
      WHERE latest.selected_option IS NULL OR latest.selected_option <> NEW.correct_option
      ON CONFLICT (student_id, question_id)
      DO UPDATE SET wrong_option = EXCLUDED.wrong_option, source_type = EXCLUDED.source_type, updated_at = NOW();
    END IF;

    INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
    VALUES (auth.uid(), 'REGRADE_QUESTION_CHANGE', NEW.id, jsonb_build_object('question_type', NEW.question_type, 'old_key', OLD.correct_option, 'new_key', NEW.correct_option, 'points', NEW.points, 'deleted_at', NEW.deleted_at));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_regrade_question ON public.exam_questions;
CREATE TRIGGER trg_regrade_question
AFTER UPDATE ON public.exam_questions
FOR EACH ROW EXECUTE FUNCTION public.regrade_question_after_key_change();

CREATE OR REPLACE FUNCTION public.log_manual_lesson_unlock_audit()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.unlocked_by := COALESCE(auth.uid(), NEW.unlocked_by);
    INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
    VALUES (
      COALESCE(auth.uid(), NEW.unlocked_by),
      'MANUAL_LESSON_UNLOCK_GRANTED',
      NEW.lesson_id,
      jsonb_build_object('student_id', NEW.student_id, 'lesson_id', NEW.lesson_id, 'reason', NEW.reason)
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
    VALUES (
      auth.uid(),
      'MANUAL_LESSON_UNLOCK_REVOKED',
      OLD.lesson_id,
      jsonb_build_object('student_id', OLD.student_id, 'lesson_id', OLD.lesson_id)
    );
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_manual_lesson_unlocks ON public.manual_lesson_unlocks;
CREATE TRIGGER trg_audit_manual_lesson_unlocks
BEFORE INSERT OR DELETE ON public.manual_lesson_unlocks
FOR EACH ROW EXECUTE FUNCTION public.log_manual_lesson_unlock_audit();

CREATE OR REPLACE FUNCTION public.log_course_audit()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
    VALUES (auth.uid(), 'COURSE_CREATED', NEW.id, jsonb_build_object('title', NEW.title, 'price', NEW.price, 'is_bundle', NEW.is_bundle));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW.title IS DISTINCT FROM OLD.title) OR (NEW.price IS DISTINCT FROM OLD.price) OR (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at) OR (NEW.is_published IS DISTINCT FROM OLD.is_published) THEN
      INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
      VALUES (auth.uid(), 'COURSE_UPDATED', NEW.id, jsonb_build_object('title', NEW.title, 'price', NEW.price, 'deleted_at', NEW.deleted_at, 'is_published', NEW.is_published));
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
    VALUES (auth.uid(), 'COURSE_DELETED', OLD.id, jsonb_build_object('title', OLD.title));
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_courses ON public.courses;
CREATE TRIGGER trg_audit_courses
AFTER INSERT OR UPDATE OR DELETE ON public.courses
FOR EACH ROW EXECUTE FUNCTION public.log_course_audit();

CREATE OR REPLACE FUNCTION public.protect_activation_codes()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_course_price NUMERIC(10, 2);
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.code := UPPER(BTRIM(NEW.code));
    NEW.created_by := COALESCE(NEW.created_by, auth.uid());
    IF current_user IN ('anon', 'authenticated') THEN
      NEW.is_used := false;
      NEW.used_by := NULL;
      NEW.used_at := NULL;
      SELECT price INTO v_course_price FROM public.courses WHERE id = NEW.course_id AND deleted_at IS NULL;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'COURSE_NOT_FOUND';
      END IF;
      NEW.price_amount := v_course_price;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id;
    NEW.code := OLD.code;
    NEW.course_id := OLD.course_id;
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
    IF current_user IN ('anon', 'authenticated') THEN
      IF OLD.is_used = true AND NEW.is_used = false THEN
        RAISE EXCEPTION 'ACTIVATION_CODE_IMMUTABLE: لا يمكن إعادة تفعيل كود مستخدم مسبقاً';
      END IF;
      NEW.is_used := OLD.is_used;
      NEW.used_by := OLD.used_by;
      NEW.used_at := OLD.used_at;
      NEW.price_amount := OLD.price_amount;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sanitize_lesson_item_media_meta()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF COALESCE(NEW.video_provider, 'cloudflare_r2') = 'youtube_unlisted' AND NEW.media_meta IS NOT NULL THEN
    NEW.media_meta := NEW.media_meta - 'thumbnailUrl' - 'thumbnail_url';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sanitize_lesson_item_media_meta ON public.lesson_items;
CREATE TRIGGER trg_sanitize_lesson_item_media_meta
BEFORE INSERT OR UPDATE ON public.lesson_items
FOR EACH ROW EXECUTE FUNCTION public.sanitize_lesson_item_media_meta();

DROP TRIGGER IF EXISTS trg_protect_activation_codes ON public.activation_codes;
CREATE TRIGGER trg_protect_activation_codes
BEFORE INSERT OR UPDATE ON public.activation_codes
FOR EACH ROW EXECUTE FUNCTION public.protect_activation_codes();

CREATE OR REPLACE FUNCTION public.log_admin_entity_audit()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_target_id UUID := NULL;
  v_actor_id UUID := NULL;
  v_actor_role public.user_role := NULL;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  -- Skip student stats-only updates on exams and student code redemptions on activation_codes
  IF TG_TABLE_NAME = 'exams' AND TG_OP = 'UPDATE' THEN
    IF NEW.title IS NOT DISTINCT FROM OLD.title
       AND NEW.description IS NOT DISTINCT FROM OLD.description
       AND NEW.exam_type IS NOT DISTINCT FROM OLD.exam_type
       AND NEW.target_grade_level IS NOT DISTINCT FROM OLD.target_grade_level
       AND NEW.target_education_type IS NOT DISTINCT FROM OLD.target_education_type
       AND NEW.target_course_id IS NOT DISTINCT FROM OLD.target_course_id
       AND NEW.is_published IS NOT DISTINCT FROM OLD.is_published
       AND NEW.show_on_landing IS NOT DISTINCT FROM OLD.show_on_landing
       AND NEW.starts_at IS NOT DISTINCT FROM OLD.starts_at
       AND NEW.ends_at IS NOT DISTINCT FROM OLD.ends_at
       AND NEW.reward_text IS NOT DISTINCT FROM OLD.reward_text
       AND NEW.hide_answers_until_end IS NOT DISTINCT FROM OLD.hide_answers_until_end
       AND NEW.hide_score_until_end IS NOT DISTINCT FROM OLD.hide_score_until_end
       AND NEW.answers_released_manually IS NOT DISTINCT FROM OLD.answers_released_manually
       AND NEW.duration_minutes IS NOT DISTINCT FROM OLD.duration_minutes
       AND NEW.pass_percentage IS NOT DISTINCT FROM OLD.pass_percentage
       AND NEW.max_attempts IS NOT DISTINCT FROM OLD.max_attempts
       AND NEW.retake_cooldown_seconds IS NOT DISTINCT FROM OLD.retake_cooldown_seconds
       AND NEW.shuffle_questions IS NOT DISTINCT FROM OLD.shuffle_questions
       AND NEW.allow_review_before_pass IS NOT DISTINCT FROM OLD.allow_review_before_pass
       AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN
      RETURN NEW;
    END IF;
  ELSIF TG_TABLE_NAME = 'activation_codes' AND TG_OP = 'UPDATE' THEN
    IF OLD.is_used = false AND NEW.is_used = true AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT id, role INTO v_actor_id, v_actor_role FROM public.profiles WHERE id = auth.uid();
  IF v_actor_id IS NULL OR v_actor_role NOT IN ('super_admin', 'admin', 'assistant') THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  BEGIN
    v_target_id := CASE WHEN TG_OP = 'DELETE' THEN (to_jsonb(OLD) ->> 'id')::UUID ELSE (to_jsonb(NEW) ->> 'id')::UUID END;
  EXCEPTION WHEN OTHERS THEN
    v_target_id := NULL;
  END;
  INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
  VALUES (
    v_actor_id,
    UPPER(TG_TABLE_NAME) || '_' || TG_OP,
    v_target_id,
    CASE
      WHEN TG_OP = 'INSERT' THEN jsonb_build_object('table', TG_TABLE_NAME)
      WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('table', TG_TABLE_NAME, 'deleted_at', to_jsonb(NEW) -> 'deleted_at')
      ELSE jsonb_build_object('table', TG_TABLE_NAME)
    END
  );
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_notifications ON public.notifications;
CREATE TRIGGER trg_audit_notifications AFTER INSERT OR UPDATE OR DELETE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.log_admin_entity_audit();

DROP TRIGGER IF EXISTS trg_audit_exams ON public.exams;
CREATE TRIGGER trg_audit_exams AFTER INSERT OR UPDATE ON public.exams FOR EACH ROW EXECUTE FUNCTION public.log_admin_entity_audit();

DROP TRIGGER IF EXISTS trg_audit_lessons ON public.lessons;
CREATE TRIGGER trg_audit_lessons AFTER INSERT OR UPDATE ON public.lessons FOR EACH ROW EXECUTE FUNCTION public.log_admin_entity_audit();

DROP TRIGGER IF EXISTS trg_audit_modules ON public.modules;
CREATE TRIGGER trg_audit_modules AFTER INSERT OR UPDATE ON public.modules FOR EACH ROW EXECUTE FUNCTION public.log_admin_entity_audit();

DROP TRIGGER IF EXISTS trg_audit_lesson_items ON public.lesson_items;
CREATE TRIGGER trg_audit_lesson_items AFTER INSERT OR UPDATE ON public.lesson_items FOR EACH ROW EXECUTE FUNCTION public.log_admin_entity_audit();

CREATE OR REPLACE FUNCTION public.log_activation_codes_batch_insert_audit()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor_id UUID;
  v_actor_role public.user_role;
  v_batch_count INT := 0;
  v_course_id UUID;
  v_price NUMERIC;
BEGIN
  SELECT id, role INTO v_actor_id, v_actor_role FROM public.profiles WHERE id = auth.uid();
  IF v_actor_id IS NULL OR v_actor_role NOT IN ('super_admin', 'admin', 'assistant') THEN
    RETURN NULL;
  END IF;
  SELECT COUNT(*)::INT, MIN(course_id::text)::uuid, MAX(price_amount)
  INTO v_batch_count, v_course_id, v_price
  FROM new_rows;
  IF v_batch_count > 0 THEN
    INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
    VALUES (
      v_actor_id,
      'ACTIVATION_CODES_BATCH_CREATED',
      v_course_id,
      jsonb_build_object('table', 'activation_codes', 'count', v_batch_count, 'course_id', v_course_id, 'price_amount', v_price)
    );
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_activation_codes_update_audit()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor_id UUID;
  v_actor_role public.user_role;
BEGIN
  IF OLD.deleted_at IS NOT DISTINCT FROM NEW.deleted_at THEN RETURN NEW; END IF;
  SELECT id, role INTO v_actor_id, v_actor_role FROM public.profiles WHERE id = auth.uid();
  IF v_actor_id IS NULL OR v_actor_role NOT IN ('super_admin', 'admin', 'assistant') THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
  VALUES (v_actor_id, 'ACTIVATION_CODES_UPDATE', NEW.id, jsonb_build_object('table', 'activation_codes', 'deleted_at', NEW.deleted_at));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_activation_codes ON public.activation_codes;
DROP TRIGGER IF EXISTS trg_audit_activation_codes_insert_batch ON public.activation_codes;
CREATE TRIGGER trg_audit_activation_codes_insert_batch
AFTER INSERT ON public.activation_codes
REFERENCING NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION public.log_activation_codes_batch_insert_audit();

DROP TRIGGER IF EXISTS trg_audit_activation_codes_update ON public.activation_codes;
CREATE TRIGGER trg_audit_activation_codes_update
AFTER UPDATE ON public.activation_codes
FOR EACH ROW EXECUTE FUNCTION public.log_activation_codes_update_audit();

DROP TRIGGER IF EXISTS trg_audit_settings ON public.platform_settings;
CREATE TRIGGER trg_audit_settings AFTER UPDATE ON public.platform_settings FOR EACH ROW EXECUTE FUNCTION public.log_admin_entity_audit();

-- 6. RLS POLICIES
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()) OR (SELECT public.has_admin_permission('manage_students')));

DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
CREATE POLICY "profiles_update" ON public.profiles FOR UPDATE TO authenticated
USING (
  (id = (SELECT auth.uid()) AND (SELECT public.is_active_user((SELECT auth.uid()))))
  OR (role = 'student' AND (SELECT public.has_admin_permission('manage_students')))
  OR (SELECT public.is_super_admin())
)
WITH CHECK (
  (id = (SELECT auth.uid()) AND (SELECT public.is_active_user((SELECT auth.uid()))))
  OR (role = 'student' AND (SELECT public.has_admin_permission('manage_students')))
  OR (SELECT public.is_super_admin())
);

DROP POLICY IF EXISTS "sessions_select" ON public.login_sessions;
CREATE POLICY "sessions_select" ON public.login_sessions FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_admin_permission('manage_students')));

DROP POLICY IF EXISTS "sessions_insert" ON public.login_sessions;
DROP POLICY IF EXISTS "sessions_update" ON public.login_sessions;

DROP POLICY IF EXISTS "settings_select" ON public.platform_settings;
CREATE POLICY "settings_select" ON public.platform_settings FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "settings_admin" ON public.platform_settings;
DROP POLICY IF EXISTS "settings_admin_insert" ON public.platform_settings;
CREATE POLICY "settings_admin_insert" ON public.platform_settings FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_settings')));

DROP POLICY IF EXISTS "settings_admin_update" ON public.platform_settings;
CREATE POLICY "settings_admin_update" ON public.platform_settings FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_settings')))
WITH CHECK ((SELECT public.has_admin_permission('manage_settings')));

DROP POLICY IF EXISTS "courses_select" ON public.courses;
CREATE POLICY "courses_select" ON public.courses FOR SELECT TO anon, authenticated
USING ((deleted_at IS NULL AND is_published = true) OR (SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "courses_admin" ON public.courses;
DROP POLICY IF EXISTS "courses_admin_insert" ON public.courses;
CREATE POLICY "courses_admin_insert" ON public.courses FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "courses_admin_update" ON public.courses;
CREATE POLICY "courses_admin_update" ON public.courses FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_courses')))
WITH CHECK ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "modules_select" ON public.modules;
CREATE POLICY "modules_select" ON public.modules FOR SELECT TO anon, authenticated
USING (
  (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.course_modules_map cmm
      JOIN public.courses c ON c.id = cmm.course_id
      WHERE cmm.module_id = modules.id AND c.deleted_at IS NULL AND c.is_published = true
    )
  )
  OR (SELECT public.has_admin_permission('manage_courses'))
);

DROP POLICY IF EXISTS "modules_admin" ON public.modules;
DROP POLICY IF EXISTS "modules_admin_insert" ON public.modules;
CREATE POLICY "modules_admin_insert" ON public.modules FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "modules_admin_update" ON public.modules;
CREATE POLICY "modules_admin_update" ON public.modules FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_courses')))
WITH CHECK ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "map_select" ON public.course_modules_map;
CREATE POLICY "map_select" ON public.course_modules_map FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.courses c
    WHERE c.id = course_modules_map.course_id AND c.deleted_at IS NULL AND c.is_published = true
  )
  OR (SELECT public.has_admin_permission('manage_courses'))
);

DROP POLICY IF EXISTS "map_admin" ON public.course_modules_map;
DROP POLICY IF EXISTS "map_admin_insert" ON public.course_modules_map;
CREATE POLICY "map_admin_insert" ON public.course_modules_map FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "map_admin_update" ON public.course_modules_map;
CREATE POLICY "map_admin_update" ON public.course_modules_map FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_courses')))
WITH CHECK ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "map_admin_delete" ON public.course_modules_map;
CREATE POLICY "map_admin_delete" ON public.course_modules_map FOR DELETE TO authenticated
USING ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "lessons_select" ON public.lessons;
CREATE POLICY "lessons_select" ON public.lessons FOR SELECT TO anon, authenticated
USING (
  (
    deleted_at IS NULL
    AND (publish_at IS NULL OR publish_at <= NOW())
    AND EXISTS (
      SELECT 1 FROM public.modules m
      JOIN public.course_modules_map cmm ON cmm.module_id = m.id
      JOIN public.courses c ON c.id = cmm.course_id
      WHERE m.id = lessons.module_id AND m.deleted_at IS NULL AND c.deleted_at IS NULL AND c.is_published = true
    )
  )
  OR (SELECT public.has_admin_permission('manage_courses'))
);

DROP POLICY IF EXISTS "lessons_admin" ON public.lessons;
DROP POLICY IF EXISTS "lessons_admin_insert" ON public.lessons;
CREATE POLICY "lessons_admin_insert" ON public.lessons FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "lessons_admin_update" ON public.lessons;
CREATE POLICY "lessons_admin_update" ON public.lessons FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_courses')))
WITH CHECK ((SELECT public.has_admin_permission('manage_courses')));

DROP POLICY IF EXISTS "exams_select" ON public.exams;
CREATE POLICY "exams_select" ON public.exams FOR SELECT TO authenticated
USING (
  (
    deleted_at IS NULL
    AND (SELECT public.is_active_user((SELECT auth.uid())))
    AND (
      EXISTS (
        SELECT 1 FROM public.lessons l
        JOIN public.modules m ON m.id = l.module_id
        JOIN public.course_modules_map cmm ON cmm.module_id = m.id
        JOIN public.courses c ON c.id = cmm.course_id
        WHERE l.id = exams.lesson_id
          AND l.deleted_at IS NULL
          AND (l.publish_at IS NULL OR l.publish_at <= NOW())
          AND m.deleted_at IS NULL
          AND c.deleted_at IS NULL
          AND c.is_published = true
      )
      OR (
        exam_type = 'comprehensive'
        AND COALESCE(is_published, false) = true
        AND (
          target_course_id IS NULL
          OR (SELECT public.is_student_enrolled_in_course_or_bundle((SELECT auth.uid()), target_course_id))
        )
      )
    )
  )
  OR (SELECT public.has_admin_permission('manage_exams'))
);

DROP POLICY IF EXISTS "exams_admin" ON public.exams;
DROP POLICY IF EXISTS "exams_admin_insert" ON public.exams;
CREATE POLICY "exams_admin_insert" ON public.exams FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_exams')));

DROP POLICY IF EXISTS "exams_admin_update" ON public.exams;
CREATE POLICY "exams_admin_update" ON public.exams FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_exams')))
WITH CHECK ((SELECT public.has_admin_permission('manage_exams')));

DROP POLICY IF EXISTS "lesson_items_select" ON public.lesson_items;
CREATE POLICY "lesson_items_select" ON public.lesson_items FOR SELECT TO authenticated
USING (
  (
    deleted_at IS NULL
    AND (SELECT public.is_active_user((SELECT auth.uid())))
    AND EXISTS (
      SELECT 1 FROM public.lessons l
      JOIN public.modules m ON m.id = l.module_id
      JOIN public.course_modules_map cmm ON cmm.module_id = m.id
      JOIN public.courses c ON c.id = cmm.course_id
      WHERE l.id = lesson_items.lesson_id
        AND l.deleted_at IS NULL
        AND (l.publish_at IS NULL OR l.publish_at <= NOW())
        AND m.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND c.is_published = true
    )
  )
  OR (SELECT public.has_admin_permission('manage_courses'))
  OR (SELECT public.has_admin_permission('manage_exams'))
);

DROP POLICY IF EXISTS "lesson_items_admin" ON public.lesson_items;
DROP POLICY IF EXISTS "lesson_items_admin_insert" ON public.lesson_items;
CREATE POLICY "lesson_items_admin_insert" ON public.lesson_items FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.has_admin_permission('manage_courses'))
  OR ((SELECT public.has_admin_permission('manage_exams')) AND item_type IN ('quiz', 'homework', 'solution_video', 'solution_pdf'))
);

DROP POLICY IF EXISTS "lesson_items_admin_update" ON public.lesson_items;
CREATE POLICY "lesson_items_admin_update" ON public.lesson_items FOR UPDATE TO authenticated
USING (
  (SELECT public.has_admin_permission('manage_courses'))
  OR ((SELECT public.has_admin_permission('manage_exams')) AND item_type IN ('quiz', 'homework', 'solution_video', 'solution_pdf'))
)
WITH CHECK (
  (SELECT public.has_admin_permission('manage_courses'))
  OR ((SELECT public.has_admin_permission('manage_exams')) AND item_type IN ('quiz', 'homework', 'solution_video', 'solution_pdf'))
);

DROP POLICY IF EXISTS "questions_admin_only" ON public.exam_questions;
CREATE POLICY "questions_admin_only" ON public.exam_questions FOR ALL TO authenticated
USING ((SELECT public.has_admin_permission('manage_exams')))
WITH CHECK ((SELECT public.has_admin_permission('manage_exams')));

DROP POLICY IF EXISTS "attempts_select" ON public.exam_attempts;
CREATE POLICY "attempts_select" ON public.exam_attempts FOR SELECT TO authenticated
USING (
  (SELECT public.has_admin_permission('manage_exams'))
  OR (
    student_id = (SELECT auth.uid())
    AND (
      status = 'in_progress'
      OR (SELECT public.can_student_view_exam_score(exam_id, grading_status))
    )
  )
);

DROP POLICY IF EXISTS "answers_select" ON public.exam_attempt_answers;
CREATE POLICY "answers_select" ON public.exam_attempt_answers FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.exam_attempts ea
    JOIN public.exams e ON e.id = ea.exam_id
    WHERE ea.id = attempt_id
      AND (
        (SELECT public.has_admin_permission('manage_exams'))
        OR (
          ea.student_id = (SELECT auth.uid())
          AND (
            e.exam_type <> 'comprehensive'
            OR (SELECT public.can_student_reveal_exam_answers(ea.student_id, ea.exam_id))
          )
        )
      )
  )
);

DROP POLICY IF EXISTS "mistakes_select" ON public.student_mistakes_bank;
CREATE POLICY "mistakes_select" ON public.student_mistakes_bank FOR SELECT TO authenticated
USING (
  (student_id = (SELECT auth.uid()) AND (SELECT public.can_student_reveal_exam_answers((SELECT auth.uid()), exam_id)))
  OR (SELECT public.has_admin_permission('manage_students'))
);

DROP POLICY IF EXISTS "completions_select" ON public.lesson_completions;
CREATE POLICY "completions_select" ON public.lesson_completions FOR SELECT TO authenticated
USING (student_id = (SELECT auth.uid()) OR (SELECT public.has_admin_permission('manage_students')));

DROP POLICY IF EXISTS "daily_watch_logs_select" ON public.daily_watch_logs;
CREATE POLICY "daily_watch_logs_select" ON public.daily_watch_logs FOR SELECT TO authenticated
USING (student_id = (SELECT auth.uid()) OR (SELECT public.has_admin_permission('manage_students')));

DROP POLICY IF EXISTS "codes_admin_only" ON public.activation_codes;
CREATE POLICY "codes_admin_only" ON public.activation_codes FOR ALL TO authenticated
USING ((SELECT public.has_admin_permission('manage_payments')))
WITH CHECK ((SELECT public.has_admin_permission('manage_payments')));

DROP POLICY IF EXISTS "code_attempts_admin_only" ON public.code_redemption_attempts;
CREATE POLICY "code_attempts_admin_only" ON public.code_redemption_attempts FOR SELECT TO authenticated
USING ((SELECT public.has_admin_permission('manage_payments')));

DROP POLICY IF EXISTS "receipts_select" ON public.payment_receipts;
CREATE POLICY "receipts_select" ON public.payment_receipts FOR SELECT TO authenticated
USING (student_id = (SELECT auth.uid()) OR (SELECT public.has_admin_permission('manage_payments')));

DROP POLICY IF EXISTS "receipts_insert" ON public.payment_receipts;
CREATE POLICY "receipts_insert" ON public.payment_receipts FOR INSERT TO authenticated
WITH CHECK (student_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "receipts_update" ON public.payment_receipts;
CREATE POLICY "receipts_update" ON public.payment_receipts FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_payments')))
WITH CHECK ((SELECT public.has_admin_permission('manage_payments')));

DROP POLICY IF EXISTS "enrollments_select" ON public.course_enrollments;
CREATE POLICY "enrollments_select" ON public.course_enrollments FOR SELECT TO authenticated
USING (student_id = (SELECT auth.uid()) OR (SELECT public.has_admin_permission('manage_students')) OR (SELECT public.has_admin_permission('manage_payments')));

DROP POLICY IF EXISTS "enrollments_admin" ON public.course_enrollments;
DROP POLICY IF EXISTS "enrollments_admin_insert" ON public.course_enrollments;
CREATE POLICY "enrollments_admin_insert" ON public.course_enrollments FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_payments')));

DROP POLICY IF EXISTS "enrollments_admin_update" ON public.course_enrollments;
CREATE POLICY "enrollments_admin_update" ON public.course_enrollments FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_payments')))
WITH CHECK ((SELECT public.has_admin_permission('manage_payments')));

DROP POLICY IF EXISTS "invoices_select" ON public.student_invoices;
CREATE POLICY "invoices_select" ON public.student_invoices FOR SELECT TO authenticated
USING (student_id = (SELECT auth.uid()) OR (SELECT public.has_admin_permission('manage_payments')));

DROP POLICY IF EXISTS "unlocks_select" ON public.manual_lesson_unlocks;
CREATE POLICY "unlocks_select" ON public.manual_lesson_unlocks FOR SELECT TO authenticated
USING (student_id = (SELECT auth.uid()) OR (SELECT public.has_admin_permission('manage_students')));

DROP POLICY IF EXISTS "unlocks_admin" ON public.manual_lesson_unlocks;
DROP POLICY IF EXISTS "unlocks_admin_insert" ON public.manual_lesson_unlocks;
CREATE POLICY "unlocks_admin_insert" ON public.manual_lesson_unlocks FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_students')));

DROP POLICY IF EXISTS "unlocks_admin_update" ON public.manual_lesson_unlocks;
CREATE POLICY "unlocks_admin_update" ON public.manual_lesson_unlocks FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_students')))
WITH CHECK ((SELECT public.has_admin_permission('manage_students')));

DROP POLICY IF EXISTS "unlocks_admin_delete" ON public.manual_lesson_unlocks;
CREATE POLICY "unlocks_admin_delete" ON public.manual_lesson_unlocks FOR DELETE TO authenticated
USING ((SELECT public.has_admin_permission('manage_students')));

DROP POLICY IF EXISTS "forum_select" ON public.forum_questions;
CREATE POLICY "forum_select" ON public.forum_questions FOR SELECT TO authenticated
USING (
  ((SELECT public.is_active_user((SELECT auth.uid()))) AND (student_id = (SELECT auth.uid()) OR is_public = true))
  OR (SELECT public.has_admin_permission('manage_forum'))
  OR (SELECT public.has_admin_permission('manage_students'))
);

DROP POLICY IF EXISTS "forum_insert" ON public.forum_questions;
CREATE POLICY "forum_insert" ON public.forum_questions FOR INSERT TO authenticated
WITH CHECK (student_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "forum_update" ON public.forum_questions;
CREATE POLICY "forum_update" ON public.forum_questions FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_forum')))
WITH CHECK ((SELECT public.has_admin_permission('manage_forum')));

DROP POLICY IF EXISTS "notifications_select" ON public.notifications;
CREATE POLICY "notifications_select" ON public.notifications FOR SELECT TO authenticated
USING (
  (
    (SELECT public.is_active_user((SELECT auth.uid())))
    AND (
      target_type = 'all'
      OR target_student_id = (SELECT auth.uid())
      OR (
        target_type = 'grade'
        AND target_grade_level = (SELECT grade_level FROM public.profiles WHERE id = (SELECT auth.uid()))
        AND (
          target_education_type IS NULL
          OR target_education_type = 'all'
          OR target_education_type = (SELECT education_type FROM public.profiles WHERE id = (SELECT auth.uid()))
        )
      )
      OR (target_type = 'course' AND (SELECT public.is_student_enrolled_in_course_or_bundle((SELECT auth.uid()), target_course_id)))
    )
  )
  OR (SELECT public.has_admin_permission('manage_students'))
  OR (SELECT public.has_admin_permission('manage_settings'))
);

DROP POLICY IF EXISTS "notifications_admin" ON public.notifications;
DROP POLICY IF EXISTS "notifications_admin_insert" ON public.notifications;
CREATE POLICY "notifications_admin_insert" ON public.notifications FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_admin_permission('manage_settings')));

DROP POLICY IF EXISTS "notifications_admin_update" ON public.notifications;
CREATE POLICY "notifications_admin_update" ON public.notifications FOR UPDATE TO authenticated
USING ((SELECT public.has_admin_permission('manage_settings')))
WITH CHECK ((SELECT public.has_admin_permission('manage_settings')));

DROP POLICY IF EXISTS "notifications_admin_delete" ON public.notifications;
CREATE POLICY "notifications_admin_delete" ON public.notifications FOR DELETE TO authenticated
USING ((SELECT public.has_admin_permission('manage_settings')));

DROP POLICY IF EXISTS "audit_admins_only" ON public.audit_logs;
CREATE POLICY "audit_admins_only" ON public.audit_logs FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid()) AND p.deleted_at IS NULL AND p.review_status <> 'suspended' AND p.role IN ('super_admin', 'admin')
  )
);

-- 7. RPC FUNCTIONS
CREATE OR REPLACE FUNCTION public.is_lesson_unlocked_for_student(p_student_id UUID, p_lesson_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_course_id UUID;
  v_is_unlocked BOOLEAN := false;
BEGIN
  IF public.has_admin_permission('manage_courses') OR public.has_admin_permission('manage_exams') THEN
    RETURN true;
  END IF;

  IF NOT public.is_active_user(p_student_id) THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.manual_lesson_unlocks mlu
    JOIN public.lessons l_m ON l_m.id = mlu.lesson_id AND l_m.deleted_at IS NULL
    WHERE mlu.student_id = p_student_id AND mlu.lesson_id = p_lesson_id
  ) THEN
    RETURN true;
  END IF;

  FOR v_course_id IN
    SELECT DISTINCT cmm.course_id
    FROM public.lessons l
    JOIN public.course_modules_map cmm ON cmm.module_id = l.module_id
    JOIN public.courses c ON c.id = cmm.course_id AND c.deleted_at IS NULL AND c.is_published = true
    WHERE l.id = p_lesson_id AND l.deleted_at IS NULL
      AND (
        c.is_free = true OR COALESCE(c.price, 0) <= 0
        OR EXISTS (
          SELECT 1 FROM public.course_enrollments ce
          WHERE ce.student_id = p_student_id
            AND ce.status IN ('active', 'temp_active')
            AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
            AND (ce.payment_receipt_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.payment_receipts pr WHERE pr.id = ce.payment_receipt_id AND pr.status = 'rejected'))
            AND (
              ce.course_id = c.id
              OR (
                EXISTS (SELECT 1 FROM public.courses cb WHERE cb.id = ce.course_id AND cb.is_bundle = true AND cb.is_published = true AND cb.deleted_at IS NULL)
                AND NOT EXISTS (
                  SELECT 1 FROM public.course_modules_map cmm_s
                  WHERE cmm_s.course_id = c.id
                    AND NOT EXISTS (SELECT 1 FROM public.course_modules_map cmm_b WHERE cmm_b.course_id = ce.course_id AND cmm_b.module_id = cmm_s.module_id)
                )
              )
            )
        )
      )
  LOOP
    WITH RECURSIVE ordered_lessons AS (
      SELECT
        l2.id AS lesson_id,
        l2.publish_at,
        COALESCE(l2.required_pass_percentage, 50) AS required_pass_percentage,
        EXISTS (
          SELECT 1 FROM public.manual_lesson_unlocks mlu
          WHERE mlu.student_id = p_student_id AND mlu.lesson_id = l2.id
        ) AS has_manual_unlock,
        ROW_NUMBER() OVER (ORDER BY cmm2.sort_order ASC, cmm2.module_id ASC, l2.sort_order ASC, l2.id ASC) AS global_seq
      FROM public.course_modules_map cmm2
      JOIN public.modules m2 ON m2.id = cmm2.module_id AND m2.deleted_at IS NULL
      JOIN public.lessons l2 ON l2.module_id = m2.id AND l2.deleted_at IS NULL
      WHERE cmm2.course_id = v_course_id
    ),
    lesson_chain AS (
      SELECT
        ol.lesson_id,
        ol.global_seq,
        ol.required_pass_percentage,
        (ol.has_manual_unlock OR ol.publish_at IS NULL OR ol.publish_at <= NOW()) AS is_unlocked
      FROM ordered_lessons ol
      WHERE ol.global_seq = 1
      UNION ALL
      SELECT
        ol.lesson_id,
        ol.global_seq,
        ol.required_pass_percentage,
        (
          ol.has_manual_unlock
          OR (
            (ol.publish_at IS NULL OR ol.publish_at <= NOW())
            AND lc.is_unlocked
            AND NOT EXISTS (
              SELECT 1 FROM public.exams req_exam
              WHERE req_exam.lesson_id = lc.lesson_id
                AND req_exam.exam_type IN ('quiz', 'homework')
                AND req_exam.deleted_at IS NULL
                AND NOT EXISTS (
                  SELECT 1 FROM public.exam_attempts ea
                  WHERE ea.exam_id = req_exam.id
                    AND ea.student_id = p_student_id
                    AND (
                      (req_exam.exam_type = 'homework' AND ea.status IN ('submitted', 'expired_submitted'))
                      OR (
                        COALESCE(lc.required_pass_percentage, 50) = 0
                        AND ea.status IN ('submitted', 'expired_submitted')
                      )
                      OR (
                        req_exam.exam_type <> 'homework'
                        AND COALESCE(req_exam.unlock_next_while_grading, true) = true
                        AND ea.status = 'submitted'
                        AND ea.grading_status = 'pending_review'
                      )
                      OR (
                        req_exam.exam_type <> 'homework'
                        AND ea.status = 'submitted'
                        AND ea.grading_status = 'graded'
                        AND ea.passed = true
                        AND ea.score_percentage >= GREATEST(COALESCE(lc.required_pass_percentage, 50), COALESCE(req_exam.pass_percentage, 50))
                      )
                    )
                )
            )
          )
        ) AS is_unlocked
      FROM lesson_chain lc
      JOIN ordered_lessons ol ON ol.global_seq = lc.global_seq + 1
    )
    SELECT lc.is_unlocked
    INTO v_is_unlocked
    FROM lesson_chain lc
    WHERE lc.lesson_id = p_lesson_id;

    IF v_is_unlocked THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_student_dashboard_data()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_profile RECORD;
  v_result JSONB;
BEGIN
  PERFORM public.assert_active_student_session();

  SELECT id, full_name, phone, parent_phone, grade_level, education_type, governorate, area, gender, review_status, last_notifications_read_at, created_at
  INTO v_profile FROM public.profiles WHERE id = v_student_id AND deleted_at IS NULL;

  IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  IF v_profile.review_status = 'suspended' THEN RAISE EXCEPTION 'ACCOUNT_SUSPENDED: تم إيقاف هذا الحساب مؤقتاً'; END IF;

  SELECT jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_profile.id, 'full_name', v_profile.full_name, 'phone', v_profile.phone,
      'parent_phone', v_profile.parent_phone, 'grade_level', v_profile.grade_level,
      'education_type', v_profile.education_type, 'governorate', v_profile.governorate,
      'area', v_profile.area,
      'gender', v_profile.gender, 'review_status', v_profile.review_status, 'created_at', v_profile.created_at
    ),
    'enrolled_courses', COALESCE((
      SELECT jsonb_agg(course_item ORDER BY course_item.enrolled_at DESC)
      FROM (
        SELECT
          c.id, c.title, c.grade_level, c.thumbnail_url, c.is_bundle, ce.status AS enrollment_status, ce.enrolled_at, ce.expires_at, ce.is_temporary_activation,
          (
            SELECT COUNT(DISTINCT l_c.id)::INT
            FROM public.course_modules_map cmm_c
            JOIN public.modules m_c ON m_c.id = cmm_c.module_id AND m_c.deleted_at IS NULL
            JOIN public.lessons l_c ON l_c.module_id = m_c.id AND l_c.deleted_at IS NULL
            WHERE cmm_c.course_id = c.id
          ) AS total_lessons_count,
          (
            SELECT COUNT(DISTINCT l_c.id)::INT
            FROM public.course_modules_map cmm_c
            JOIN public.modules m_c ON m_c.id = cmm_c.module_id AND m_c.deleted_at IS NULL
            JOIN public.lessons l_c ON l_c.module_id = m_c.id AND l_c.deleted_at IS NULL
            JOIN public.lesson_completions lc_c ON lc_c.lesson_id = l_c.id AND lc_c.student_id = v_student_id AND lc_c.is_completed = true
            WHERE cmm_c.course_id = c.id
          ) AS completed_lessons_count
        FROM public.course_enrollments ce
        JOIN public.courses c ON c.id = ce.course_id
        WHERE ce.student_id = v_student_id
          AND ce.status IN ('active', 'temp_active')
          AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
          AND (ce.payment_receipt_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.payment_receipts pr WHERE pr.id = ce.payment_receipt_id AND pr.status = 'rejected'))
          AND c.is_published = true
          AND c.deleted_at IS NULL
          AND NOT (
            c.is_bundle = false
            AND EXISTS (SELECT 1 FROM public.course_modules_map cmm_has WHERE cmm_has.course_id = c.id)
            AND EXISTS (
              SELECT 1 FROM public.course_enrollments ce_b
              JOIN public.courses cb ON cb.id = ce_b.course_id AND cb.is_bundle = true AND cb.is_published = true AND cb.deleted_at IS NULL
              WHERE ce_b.student_id = v_student_id AND ce_b.status IN ('active', 'temp_active')
                AND (ce_b.expires_at IS NULL OR ce_b.expires_at > NOW())
                AND NOT EXISTS (
                  SELECT 1 FROM public.course_modules_map cmm_s
                  WHERE cmm_s.course_id = c.id
                    AND NOT EXISTS (SELECT 1 FROM public.course_modules_map cmm_b WHERE cmm_b.course_id = cb.id AND cmm_b.module_id = cmm_s.module_id)
                )
            )
          )
      ) course_item
    ), '[]'::jsonb),
    'recent_video_progress', COALESCE((
      SELECT jsonb_agg(vp_row) FROM (
        SELECT l.id AS lesson_id, l.title AS lesson_title, lc.watched_duration_seconds, lc.completed_at
        FROM public.lesson_completions lc
        JOIN public.lessons l ON l.id = lc.lesson_id AND l.deleted_at IS NULL
        WHERE lc.student_id = v_student_id AND lc.completed_at >= (NOW() - INTERVAL '14 days')
        ORDER BY lc.completed_at DESC LIMIT 100
      ) vp_row
    ), '[]'::jsonb),
    'daily_watch_activity', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('activity_date', dwl.activity_date, 'watched_seconds', dwl.watched_seconds) ORDER BY dwl.activity_date ASC)
      FROM public.daily_watch_logs dwl
      WHERE dwl.student_id = v_student_id
        AND dwl.activity_date >= ((NOW() AT TIME ZONE 'Africa/Cairo')::date - 14)
    ), '[]'::jsonb),
    'recent_exam_attempts', COALESCE((
      SELECT jsonb_agg(ea_row) FROM (
        SELECT
          ea.id AS attempt_id,
          e.title AS exam_title,
          e.exam_type,
          CASE WHEN public.can_student_view_exam_score(ea.exam_id, ea.grading_status) THEN ea.score ELSE NULL END AS score,
          CASE WHEN public.can_student_view_exam_score(ea.exam_id, ea.grading_status) THEN ea.score_percentage ELSE NULL END AS score_percentage,
          CASE WHEN public.can_student_view_exam_score(ea.exam_id, ea.grading_status) THEN ea.passed ELSE NULL END AS passed,
          NOT public.can_student_view_exam_score(ea.exam_id, ea.grading_status) AS score_hidden,
          ea.grading_status,
          ea.submitted_at
        FROM public.exam_attempts ea
        JOIN public.exams e ON e.id = ea.exam_id AND e.deleted_at IS NULL
        WHERE ea.student_id = v_student_id AND ea.status IN ('submitted', 'expired_submitted')
          AND ea.submitted_at >= (NOW() - INTERVAL '14 days')
        ORDER BY ea.submitted_at DESC LIMIT 100
      ) ea_row
    ), '[]'::jsonb),
    'comprehensive_exams', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ce_row.id,
          'title', ce_row.title,
          'description', ce_row.description,
          'reward_text', ce_row.reward_text,
          'target_grade_level', ce_row.target_grade_level,
          'target_education_type', ce_row.target_education_type,
          'target_course_id', ce_row.target_course_id,
          'target_course_title', ce_row.target_course_title,
          'duration_minutes', ce_row.duration_minutes,
          'pass_percentage', ce_row.pass_percentage,
          'max_attempts', ce_row.max_attempts,
          'starts_at', ce_row.starts_at,
          'ends_at', ce_row.ends_at,
          'questions_count', ce_row.questions_count,
          'total_points', ce_row.total_points,
          'window_status', ce_row.window_status,
          'has_in_progress', ce_row.has_in_progress,
          'attempts_used', ce_row.attempts_used,
          'latest_attempt_id', ce_row.latest_attempt_id,
          'latest_grading_status', ce_row.latest_grading_status,
          'latest_score', CASE WHEN ce_row.latest_attempt_id IS NOT NULL AND ce_row.can_view_score THEN ce_row.latest_score ELSE NULL END,
          'latest_score_percentage', CASE WHEN ce_row.latest_attempt_id IS NOT NULL AND ce_row.can_view_score THEN ce_row.latest_score_percentage ELSE NULL END,
          'latest_passed', CASE WHEN ce_row.latest_attempt_id IS NOT NULL AND ce_row.can_view_score THEN ce_row.latest_passed ELSE NULL END,
          'score_hidden', (ce_row.latest_attempt_id IS NOT NULL AND NOT ce_row.can_view_score),
          'can_reveal_answers', ce_row.can_reveal_answers,
          'can_start', (
            ce_row.window_status = 'active'
            AND ce_row.questions_count > 0
            AND NOT ce_row.has_pending_review
            AND (ce_row.has_in_progress OR ce_row.max_attempts IS NULL OR ce_row.attempts_used < ce_row.max_attempts)
          )
        ) ORDER BY
          CASE ce_row.window_status WHEN 'active' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END ASC,
          COALESCE(ce_row.starts_at, ce_row.created_at) DESC
      )
      FROM (
        SELECT
          e.id, e.title, e.description, e.reward_text, e.target_grade_level, e.target_education_type,
          e.target_course_id, c_req.title AS target_course_title, e.duration_minutes, e.pass_percentage,
          e.max_attempts, e.starts_at, e.ends_at, e.created_at,
          (SELECT COUNT(*)::INT FROM public.exam_questions eq WHERE eq.exam_id = e.id AND eq.deleted_at IS NULL) AS questions_count,
          COALESCE((SELECT SUM(eq.points) FROM public.exam_questions eq WHERE eq.exam_id = e.id AND eq.deleted_at IS NULL), 0)::NUMERIC(7, 2) AS total_points,
          CASE
            WHEN e.starts_at IS NOT NULL AND NOW() < e.starts_at THEN 'upcoming'
            WHEN e.ends_at IS NOT NULL AND NOW() >= e.ends_at THEN 'ended'
            ELSE 'active'
          END AS window_status,
          EXISTS (
            SELECT 1 FROM public.exam_attempts ea_ip
            WHERE ea_ip.exam_id = e.id AND ea_ip.student_id = v_student_id
              AND ea_ip.status = 'in_progress' AND (ea_ip.expires_at + INTERVAL '60 seconds') > NOW()
          ) AS has_in_progress,
          EXISTS (
            SELECT 1 FROM public.exam_attempts ea_pr
            WHERE ea_pr.exam_id = e.id AND ea_pr.student_id = v_student_id
              AND ea_pr.grading_status = 'pending_review'
          ) AS has_pending_review,
          (
            SELECT COUNT(*)::INT FROM public.exam_attempts ea_cnt
            WHERE ea_cnt.exam_id = e.id AND ea_cnt.student_id = v_student_id
              AND ea_cnt.status IN ('submitted', 'expired_submitted')
          ) AS attempts_used,
          lat.id AS latest_attempt_id,
          lat.grading_status AS latest_grading_status,
          lat.score AS latest_score,
          lat.score_percentage AS latest_score_percentage,
          lat.passed AS latest_passed,
          CASE
            WHEN lat.id IS NULL THEN true
            ELSE public.can_student_view_exam_score(e.id, lat.grading_status)
          END AS can_view_score,
          public.can_student_reveal_exam_answers(v_student_id, e.id) AS can_reveal_answers
        FROM public.exams e
        LEFT JOIN public.courses c_req ON c_req.id = e.target_course_id AND c_req.deleted_at IS NULL
        LEFT JOIN LATERAL (
          SELECT ea_l.id, ea_l.grading_status, ea_l.score, ea_l.score_percentage, ea_l.passed
          FROM public.exam_attempts ea_l
          WHERE ea_l.exam_id = e.id AND ea_l.student_id = v_student_id
            AND ea_l.status IN ('submitted', 'expired_submitted')
          ORDER BY ea_l.submitted_at DESC NULLS LAST
          LIMIT 1
        ) lat ON true
        WHERE e.exam_type = 'comprehensive'
          AND e.deleted_at IS NULL
          AND COALESCE(e.is_published, false) = true
          AND (e.target_grade_level = 'all' OR e.target_grade_level = v_profile.grade_level)
          AND (COALESCE(e.target_education_type, 'all') = 'all' OR e.target_education_type = v_profile.education_type)
          AND (e.target_course_id IS NULL OR public.is_student_enrolled_in_course_or_bundle(v_student_id, e.target_course_id))
          AND (
            e.ends_at IS NULL
            OR e.ends_at > NOW()
            OR (lat.id IS NOT NULL AND e.ends_at >= (NOW() - INTERVAL '7 days'))
          )
      ) ce_row
    ), '[]'::jsonb),
    'notifications_summary', (
      SELECT jsonb_build_object(
        'unread_count', COUNT(*) FILTER (WHERE n.created_at > COALESCE(v_profile.last_notifications_read_at, v_profile.created_at))::INT,
        'last_read_at', COALESCE(v_profile.last_notifications_read_at, v_profile.created_at),
        'latest_notification', (
          SELECT jsonb_build_object(
            'id', n2.id, 'title', n2.title, 'body', n2.body, 'created_at', n2.created_at,
            'is_read', (n2.created_at <= COALESCE(v_profile.last_notifications_read_at, v_profile.created_at))
          )
          FROM public.notifications n2
          WHERE (
            n2.target_type = 'all'
            OR (
              n2.target_type = 'grade'
              AND n2.target_grade_level = v_profile.grade_level
              AND (n2.target_education_type IS NULL OR n2.target_education_type = 'all' OR n2.target_education_type = v_profile.education_type)
            )
            OR (n2.target_type = 'student' AND n2.target_student_id = v_student_id)
            OR (n2.target_type = 'course' AND public.is_student_enrolled_in_course_or_bundle(v_student_id, n2.target_course_id))
          )
          ORDER BY n2.created_at DESC LIMIT 1
        )
      )
      FROM public.notifications n
      WHERE (
        n.target_type = 'all'
        OR (
          n.target_type = 'grade'
          AND n.target_grade_level = v_profile.grade_level
          AND (n.target_education_type IS NULL OR n.target_education_type = 'all' OR n.target_education_type = v_profile.education_type)
        )
        OR (n.target_type = 'student' AND n.target_student_id = v_student_id)
        OR (n.target_type = 'course' AND public.is_student_enrolled_in_course_or_bundle(v_student_id, n.target_course_id))
      )
    ),
    'student_stats', (
      SELECT jsonb_build_object(
        'completed_lessons_count', (
          SELECT COUNT(DISTINCT lc_all.lesson_id)::INT
          FROM public.lesson_completions lc_all
          JOIN public.lessons l_all ON l_all.id = lc_all.lesson_id AND l_all.deleted_at IS NULL
          WHERE lc_all.student_id = v_student_id AND lc_all.is_completed = true
        ),
        'mistakes_count', (SELECT COUNT(*)::INT FROM public.student_mistakes_bank WHERE student_id = v_student_id AND public.can_student_reveal_exam_answers(v_student_id, exam_id)),
        'total_enrolled_lessons_count', enrolled_totals.total_l,
        'completed_enrolled_lessons_count', enrolled_totals.done_l,
        'total_enrolled_quizzes_count', enrolled_totals.total_q,
        'overall_progress_percentage', CASE
          WHEN enrolled_totals.total_l > 0 THEN LEAST(100, ROUND((enrolled_totals.done_l::NUMERIC / enrolled_totals.total_l) * 100)::INT)
          ELSE 0
        END
      )
      FROM (
        SELECT
          COUNT(DISTINCT l_e.id)::INT AS total_l,
          COUNT(DISTINCT lc_e.lesson_id)::INT AS done_l,
          COUNT(DISTINCT e_q.id)::INT AS total_q
        FROM public.course_enrollments ce_e
        JOIN public.courses c_e ON c_e.id = ce_e.course_id AND c_e.deleted_at IS NULL AND c_e.is_published = true
        JOIN public.course_modules_map cmm_e ON cmm_e.course_id = c_e.id
        JOIN public.modules m_e ON m_e.id = cmm_e.module_id AND m_e.deleted_at IS NULL
        JOIN public.lessons l_e ON l_e.module_id = m_e.id AND l_e.deleted_at IS NULL
        LEFT JOIN public.lesson_completions lc_e ON lc_e.lesson_id = l_e.id AND lc_e.student_id = v_student_id AND lc_e.is_completed = true
        LEFT JOIN public.exams e_q ON e_q.lesson_id = l_e.id AND e_q.exam_type = 'quiz' AND e_q.deleted_at IS NULL
        WHERE ce_e.student_id = v_student_id
          AND ce_e.status IN ('active', 'temp_active')
          AND (ce_e.expires_at IS NULL OR ce_e.expires_at > NOW())
          AND (ce_e.payment_receipt_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.payment_receipts pr WHERE pr.id = ce_e.payment_receipt_id AND pr.status = 'rejected'))
      ) enrolled_totals
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_course_tree_with_locks(p_course_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_is_enrolled BOOLEAN := false;
  v_result JSONB;
BEGIN
  IF v_student_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF NOT public.has_admin_permission('manage_courses') THEN
    PERFORM public.assert_active_student_session();
  END IF;

  IF NOT public.has_admin_permission('manage_courses') AND NOT EXISTS (
    SELECT 1 FROM public.courses c_chk
    WHERE c_chk.id = p_course_id AND c_chk.is_published = true AND c_chk.deleted_at IS NULL
  ) THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT (
    EXISTS (
      SELECT 1 FROM public.courses c_pub
      WHERE c_pub.id = p_course_id AND c_pub.is_published = true AND c_pub.deleted_at IS NULL
    )
    AND (
      EXISTS (
        SELECT 1 FROM public.course_enrollments ce
        WHERE ce.student_id = v_student_id
          AND ce.status IN ('active', 'temp_active')
          AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
          AND (ce.payment_receipt_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.payment_receipts pr WHERE pr.id = ce.payment_receipt_id AND pr.status = 'rejected'))
          AND (
            ce.course_id = p_course_id
            OR (
              EXISTS (SELECT 1 FROM public.courses cb WHERE cb.id = ce.course_id AND cb.is_bundle = true AND cb.is_published = true AND cb.deleted_at IS NULL)
              AND EXISTS (SELECT 1 FROM public.course_modules_map cmm_has WHERE cmm_has.course_id = p_course_id)
              AND NOT EXISTS (
                SELECT 1 FROM public.course_modules_map cmm_s
                WHERE cmm_s.course_id = p_course_id
                  AND NOT EXISTS (SELECT 1 FROM public.course_modules_map cmm_b WHERE cmm_b.course_id = ce.course_id AND cmm_b.module_id = cmm_s.module_id)
              )
            )
          )
      )
      OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = p_course_id AND (c.is_free = true OR COALESCE(c.price, 0) <= 0) AND c.is_published = true AND c.deleted_at IS NULL)
    )
  ) OR public.has_admin_permission('manage_courses')
  INTO v_is_enrolled;

  WITH RECURSIVE ordered_lessons AS (
    SELECT
      cmm.module_id, m.title AS module_title, cmm.sort_order AS module_order,
      l.id AS lesson_id, l.title AS lesson_title, l.sort_order AS lesson_order, l.publish_at,
      COALESCE(l.required_pass_percentage, 50) AS required_pass_percentage,
      EXISTS (
        SELECT 1 FROM public.manual_lesson_unlocks mlu
        WHERE mlu.student_id = v_student_id AND mlu.lesson_id = l.id
      ) AS has_manual_unlock,
      ROW_NUMBER() OVER (ORDER BY cmm.sort_order ASC, cmm.module_id ASC, l.sort_order ASC, l.id ASC) AS global_seq
    FROM public.course_modules_map cmm
    JOIN public.modules m ON m.id = cmm.module_id AND m.deleted_at IS NULL
    JOIN public.lessons l ON l.module_id = m.id AND l.deleted_at IS NULL
    WHERE cmm.course_id = p_course_id
  ),
  evaluated_lessons AS (
    SELECT
      ol.module_id, ol.module_title, ol.module_order,
      ol.lesson_id, ol.lesson_title, ol.lesson_order, ol.publish_at,
      ol.required_pass_percentage, ol.has_manual_unlock, ol.global_seq,
      CASE
        WHEN public.has_admin_permission('manage_courses') THEN true
        WHEN ol.has_manual_unlock THEN true
        WHEN NOT v_is_enrolled THEN false
        WHEN ol.publish_at IS NOT NULL AND ol.publish_at > NOW() THEN false
        ELSE true
      END AS is_lesson_unlocked
    FROM ordered_lessons ol
    WHERE ol.global_seq = 1
    UNION ALL
    SELECT
      ol.module_id, ol.module_title, ol.module_order,
      ol.lesson_id, ol.lesson_title, ol.lesson_order, ol.publish_at,
      ol.required_pass_percentage, ol.has_manual_unlock, ol.global_seq,
      CASE
        WHEN public.has_admin_permission('manage_courses') THEN true
        WHEN ol.has_manual_unlock THEN true
        WHEN NOT v_is_enrolled THEN false
        WHEN ol.publish_at IS NOT NULL AND ol.publish_at > NOW() THEN false
        WHEN el_prev.is_lesson_unlocked AND NOT EXISTS (
          SELECT 1 FROM public.exams req_exam
          WHERE req_exam.lesson_id = el_prev.lesson_id AND req_exam.exam_type IN ('quiz', 'homework') AND req_exam.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM public.exam_attempts ea
              WHERE ea.exam_id = req_exam.id AND ea.student_id = v_student_id
                AND (
                  (req_exam.exam_type = 'homework' AND ea.status IN ('submitted', 'expired_submitted'))
                  OR (
                    COALESCE(el_prev.required_pass_percentage, 50) = 0
                    AND ea.status IN ('submitted', 'expired_submitted')
                  )
                  OR (
                    req_exam.exam_type <> 'homework'
                    AND COALESCE(req_exam.unlock_next_while_grading, true) = true
                    AND ea.status = 'submitted'
                    AND ea.grading_status = 'pending_review'
                  )
                  OR (
                    req_exam.exam_type <> 'homework'
                    AND ea.status = 'submitted'
                    AND ea.grading_status = 'graded'
                    AND ea.passed = true
                    AND ea.score_percentage >= GREATEST(COALESCE(el_prev.required_pass_percentage, 50), COALESCE(req_exam.pass_percentage, 50))
                  )
                )
            )
        ) THEN true
        ELSE false
      END AS is_lesson_unlocked
    FROM evaluated_lessons el_prev
    JOIN ordered_lessons ol ON ol.global_seq = el_prev.global_seq + 1
  ),
  modules_grouped AS (
    SELECT el.module_id, el.module_title, el.module_order,
      jsonb_agg(
        jsonb_build_object(
          'lesson_id', el.lesson_id, 'title', el.lesson_title, 'is_unlocked', el.is_lesson_unlocked,
          'publish_at', el.publish_at, 'required_pass_percentage', el.required_pass_percentage,
          'items', (
            SELECT COALESCE(jsonb_agg(
              jsonb_build_object(
                'item_id', item_row.item_id, 'item_type', item_row.item_type, 'title', item_row.title,
                'video_provider', item_row.video_provider, 'solution_kind', item_row.solution_kind, 'section_title', item_row.section_title,
                'media_meta', CASE
                  WHEN item_row.video_provider = 'youtube_unlisted' THEN item_row.media_meta - 'thumbnailUrl' - 'thumbnail_url'
                  ELSE item_row.media_meta
                END,
                'exam_id', item_row.resolved_exam_id, 'unlock_after_exam_id', item_row.effective_unlock_exam_id, 'duration_seconds', item_row.duration_seconds,
                'is_item_unlocked', (
                  (public.has_admin_permission('manage_courses') OR el.is_lesson_unlocked) AND (
                    public.has_admin_permission('manage_courses')
                    OR item_row.effective_unlock_exam_id IS NULL
                    OR (
                      item_row.effective_unlock_exam_id IS NOT NULL
                      AND EXISTS (
                        SELECT 1 FROM public.exam_attempts ea
                        LEFT JOIN public.exams req_ex ON req_ex.id = item_row.effective_unlock_exam_id
                        WHERE ea.exam_id = item_row.effective_unlock_exam_id AND ea.student_id = v_student_id
                          AND (
                            (req_ex.exam_type = 'homework' AND ea.status IN ('submitted', 'expired_submitted'))
                            OR (COALESCE(req_ex.exam_type::text, 'quiz') <> 'homework' AND ea.status = 'submitted' AND ea.grading_status = 'graded' AND ea.passed = true)
                          )
                      )
                    )
                  )
                ),
                'exam_meta', CASE WHEN item_row.resolved_exam_id IS NOT NULL THEN (
                  SELECT jsonb_build_object(
                    'description', COALESCE(NULLIF(BTRIM(e.description), ''), CASE WHEN e.exam_type = 'homework' THEN 'تطبيق عملي وأسئلة مستويات عليا' ELSE 'كويز سريع لقياس فهم المحاضرة' END),
                    'min_score', e.min_score,
                    'avg_score', e.avg_score,
                    'max_score', e.max_score,
                    'entries_count', e.entries_count,
                    'completions_count', e.completions_count,
                    'duration_minutes', e.duration_minutes,
                    'pass_percentage', COALESCE(e.pass_percentage, 50),
                    'unlock_next_while_grading', COALESCE(e.unlock_next_while_grading, true),
                    'questions_count', (SELECT COUNT(*)::INT FROM public.exam_questions eq WHERE eq.exam_id = e.id AND eq.deleted_at IS NULL),
                    'total_points', COALESCE((SELECT SUM(eq.points) FROM public.exam_questions eq WHERE eq.exam_id = e.id AND eq.deleted_at IS NULL), 0),
                    'has_essay_questions', EXISTS (SELECT 1 FROM public.exam_questions eq WHERE eq.exam_id = e.id AND eq.deleted_at IS NULL AND eq.question_type = 'essay'),
                    'has_pending_review', EXISTS (
                      SELECT 1 FROM public.exam_attempts ea
                      WHERE ea.exam_id = e.id AND ea.student_id = v_student_id AND ea.grading_status = 'pending_review'
                    ),
                    'pending_attempt_id', (
                      SELECT ea.id FROM public.exam_attempts ea
                      WHERE ea.exam_id = e.id AND ea.student_id = v_student_id AND ea.grading_status = 'pending_review'
                      ORDER BY ea.submitted_at DESC NULLS LAST LIMIT 1
                    ),
                    'student_passed', EXISTS (
                      SELECT 1 FROM public.exam_attempts ea
                      WHERE ea.exam_id = e.id AND ea.student_id = v_student_id AND ea.status = 'submitted' AND ea.grading_status = 'graded' AND ea.passed = true
                    ),
                    'student_submitted', EXISTS (
                      SELECT 1 FROM public.exam_attempts ea
                      WHERE ea.exam_id = e.id AND ea.student_id = v_student_id AND ea.status IN ('submitted', 'expired_submitted')
                    ),
                    'student_score', (
                      SELECT ea.score FROM public.exam_attempts ea
                      WHERE ea.exam_id = e.id AND ea.student_id = v_student_id AND ea.status IN ('submitted', 'expired_submitted')
                      ORDER BY (ea.grading_status = 'graded') DESC, ea.passed DESC, ea.score DESC NULLS LAST, ea.submitted_at DESC LIMIT 1
                    ),
                    'best_percentage', (
                      SELECT MAX(ea.score_percentage) FROM public.exam_attempts ea
                      WHERE ea.exam_id = e.id AND ea.student_id = v_student_id AND ea.status = 'submitted' AND ea.grading_status = 'graded' AND ea.passed = true
                    ),
                    'max_attempts', e.max_attempts,
                    'student_attempts_count', (
                      SELECT COUNT(*)::INT FROM public.exam_attempts ea
                      WHERE ea.exam_id = e.id AND ea.student_id = v_student_id AND ea.status IN ('submitted', 'expired_submitted')
                    ),
                    'best_attempt_id', (
                      SELECT ea.id FROM public.exam_attempts ea
                      WHERE ea.exam_id = e.id AND ea.student_id = v_student_id AND ea.status IN ('submitted', 'expired_submitted')
                      ORDER BY (ea.grading_status = 'graded') DESC, ea.passed DESC, ea.score_percentage DESC NULLS LAST, ea.submitted_at DESC LIMIT 1
                    )
                  )
                  FROM public.exams e
                  WHERE e.id = item_row.resolved_exam_id AND e.deleted_at IS NULL
                ) ELSE NULL END
              ) ORDER BY item_row.sort_order ASC, item_row.created_at ASC
            ), '[]'::jsonb)
            FROM (
              SELECT
                li.id AS item_id,
                li.item_type::text AS item_type,
                li.title,
                COALESCE(
                  (SELECT e_dir.id FROM public.exams e_dir WHERE e_dir.id = li.exam_id AND e_dir.deleted_at IS NULL),
                  CASE WHEN li.item_type IN ('quiz', 'homework') THEN (
                    SELECT e_fb.id FROM public.exams e_fb
                    WHERE e_fb.lesson_id = el.lesson_id AND e_fb.exam_type::text = li.item_type::text AND e_fb.deleted_at IS NULL
                    ORDER BY e_fb.created_at DESC LIMIT 1
                  ) END
                ) AS resolved_exam_id,
                li.duration_seconds,
                COALESCE(
                  li.unlock_after_exam_id,
                  CASE WHEN li.item_type IN ('solution_video', 'solution_pdf') THEN (
                    SELECT e_sol.id FROM public.exams e_sol
                    WHERE e_sol.lesson_id = el.lesson_id
                      AND e_sol.deleted_at IS NULL
                      AND e_sol.exam_type::text = CASE WHEN li.solution_kind = 'homework' THEN 'homework' ELSE 'quiz' END
                    ORDER BY e_sol.created_at DESC LIMIT 1
                  ) END
                ) AS effective_unlock_exam_id,
                COALESCE(li.video_provider, 'cloudflare_r2') AS video_provider,
                li.solution_kind,
                li.section_title,
                COALESCE(li.media_meta, '{}'::jsonb) AS media_meta,
                li.sort_order,
                li.created_at
              FROM public.lesson_items li
              WHERE li.lesson_id = el.lesson_id AND li.deleted_at IS NULL
              UNION ALL
              SELECT
                e.id AS item_id,
                e.exam_type::text AS item_type,
                e.title,
                e.id AS resolved_exam_id,
                NULL::INT AS duration_seconds,
                NULL::UUID AS effective_unlock_exam_id,
                'cloudflare_r2'::TEXT AS video_provider,
                NULL::TEXT AS solution_kind,
                NULL::TEXT AS section_title,
                '{}'::JSONB AS media_meta,
                900 AS sort_order,
                e.created_at
              FROM public.exams e
              WHERE e.lesson_id = el.lesson_id
                AND e.deleted_at IS NULL
                AND NOT EXISTS (
                  SELECT 1 FROM public.lesson_items li2
                  WHERE li2.lesson_id = el.lesson_id
                    AND li2.deleted_at IS NULL
                    AND (
                      li2.exam_id = e.id
                      OR (li2.exam_id IS NULL AND li2.item_type::text = e.exam_type::text)
                    )
                )
            ) item_row
          )
        ) ORDER BY el.lesson_order ASC, el.lesson_id ASC
      ) AS lessons
    FROM evaluated_lessons el GROUP BY el.module_id, el.module_title, el.module_order
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('module_id', mg.module_id, 'module_title', mg.module_title, 'lessons', mg.lessons) ORDER BY mg.module_order ASC, mg.module_id ASC), '[]'::jsonb)
  INTO v_result FROM modules_grouped mg;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_authorized_lesson_item_content(p_item_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_item RECORD;
  v_required_exam_id UUID;
BEGIN
  IF v_student_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF NOT (public.has_admin_permission('manage_courses') OR public.has_admin_permission('manage_exams')) THEN
    PERFORM public.assert_active_student_session();
  END IF;

  SELECT id, lesson_id, title, item_type, video_provider, solution_kind, section_title, media_meta, r2_path_or_url, unlock_after_exam_id, duration_seconds
  INTO v_item
  FROM public.lesson_items
  WHERE id = p_item_id AND deleted_at IS NULL;

  IF NOT FOUND THEN RAISE EXCEPTION 'ITEM_NOT_FOUND'; END IF;

  IF NOT public.is_lesson_unlocked_for_student(v_student_id, v_item.lesson_id) THEN
    RAISE EXCEPTION 'LESSON_LOCKED: هذه المحاضرة مقفولة، يجب الاشتراك واجتياز متطلبات المحاضرة السابقة أولاً';
  END IF;

  v_required_exam_id := v_item.unlock_after_exam_id;
  IF v_required_exam_id IS NULL AND v_item.item_type IN ('solution_video', 'solution_pdf') THEN
    SELECT e_sol.id INTO v_required_exam_id
    FROM public.exams e_sol
    WHERE e_sol.lesson_id = v_item.lesson_id
      AND e_sol.deleted_at IS NULL
      AND e_sol.exam_type::text = CASE WHEN v_item.solution_kind = 'homework' THEN 'homework' ELSE 'quiz' END
    ORDER BY e_sol.created_at DESC LIMIT 1;
  END IF;

  IF v_required_exam_id IS NOT NULL
     AND NOT (public.has_admin_permission('manage_courses') OR public.has_admin_permission('manage_exams')) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.exam_attempts ea
      LEFT JOIN public.exams req_ex ON req_ex.id = v_required_exam_id
      WHERE ea.exam_id = v_required_exam_id
        AND ea.student_id = v_student_id
        AND (
          (req_ex.exam_type = 'homework' AND ea.status IN ('submitted', 'expired_submitted'))
          OR (COALESCE(req_ex.exam_type::text, 'quiz') <> 'homework' AND ea.status = 'submitted' AND ea.grading_status = 'graded' AND ea.passed = true)
        )
    ) THEN
      RAISE EXCEPTION 'SOLUTION_LOCKED: فيديو/ملف الحل يفتح فقط بعد تسليم واجتياز الكويز أو الواجب المرتبط به';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'item_id', v_item.id,
    'title', v_item.title,
    'item_type', v_item.item_type,
    'video_provider', COALESCE(v_item.video_provider, 'cloudflare_r2'),
    'solution_kind', v_item.solution_kind,
    'section_title', v_item.section_title,
    'media_meta', COALESCE(v_item.media_meta, '{}'::jsonb),
    'r2_path_or_url', v_item.r2_path_or_url,
    'duration_seconds', v_item.duration_seconds
  );
END;
$$;

DROP FUNCTION IF EXISTS public.admin_upsert_lesson_item(UUID, UUID, TEXT, public.lecture_item_type, TEXT, TEXT, UUID, UUID, INT, INT, TEXT, JSONB);
CREATE OR REPLACE FUNCTION public.admin_upsert_lesson_item(
  p_item_id UUID,
  p_lesson_id UUID,
  p_title TEXT,
  p_item_type public.lecture_item_type,
  p_video_provider TEXT DEFAULT 'cloudflare_r2',
  p_r2_path_or_url TEXT DEFAULT NULL,
  p_exam_id UUID DEFAULT NULL,
  p_unlock_after_exam_id UUID DEFAULT NULL,
  p_duration_seconds INT DEFAULT 0,
  p_sort_order INT DEFAULT 1,
  p_solution_kind TEXT DEFAULT NULL,
  p_media_meta JSONB DEFAULT '{}'::jsonb,
  p_section_title TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_provider TEXT := COALESCE(NULLIF(BTRIM(p_video_provider), ''), 'cloudflare_r2');
  v_sol_kind TEXT := NULLIF(BTRIM(COALESCE(p_solution_kind, '')), '');
  v_section_title TEXT := NULLIF(LEFT(BTRIM(COALESCE(p_section_title, '')), 80), '');
  v_row public.lesson_items;
BEGIN
  IF NOT public.has_admin_permission('manage_courses') THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  IF v_provider NOT IN ('cloudflare_r2', 'youtube_unlisted') THEN
    RAISE EXCEPTION 'INVALID_VIDEO_PROVIDER';
  END IF;

  IF v_sol_kind IS NOT NULL AND v_sol_kind NOT IN ('quiz', 'homework') THEN
    RAISE EXCEPTION 'INVALID_SOLUTION_KIND';
  END IF;

  IF p_item_id IS NULL THEN
    INSERT INTO public.lesson_items (
      lesson_id, title, item_type, video_provider, solution_kind, section_title, media_meta,
      r2_path_or_url, exam_id, unlock_after_exam_id, duration_seconds, sort_order
    )
    VALUES (
      p_lesson_id, BTRIM(p_title), p_item_type, v_provider, v_sol_kind, v_section_title, COALESCE(p_media_meta, '{}'::jsonb),
      NULLIF(BTRIM(COALESCE(p_r2_path_or_url, '')), ''), p_exam_id, p_unlock_after_exam_id,
      GREATEST(COALESCE(p_duration_seconds, 0), 0), GREATEST(COALESCE(p_sort_order, 1), 1)
    )
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.lesson_items
    SET title = BTRIM(p_title),
        item_type = p_item_type,
        video_provider = v_provider,
        solution_kind = v_sol_kind,
        section_title = v_section_title,
        media_meta = COALESCE(p_media_meta, '{}'::jsonb),
        r2_path_or_url = NULLIF(BTRIM(COALESCE(p_r2_path_or_url, '')), ''),
        exam_id = p_exam_id,
        unlock_after_exam_id = p_unlock_after_exam_id,
        duration_seconds = GREATEST(COALESCE(p_duration_seconds, 0), 0),
        sort_order = GREATEST(COALESCE(p_sort_order, 1), 1)
    WHERE id = p_item_id AND deleted_at IS NULL
    RETURNING * INTO v_row;

    IF NOT FOUND THEN RAISE EXCEPTION 'ITEM_NOT_FOUND'; END IF;
  END IF;

  RETURN row_to_json(v_row)::jsonb;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_course_detail_bundle(p_course_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_course RECORD;
  v_direct_active BOOLEAN := false;
  v_direct_perm BOOLEAN := false;
  v_bundle_active BOOLEAN := false;
  v_bundle_perm BOOLEAN := false;
  v_is_enrolled BOOLEAN := false;
  v_is_temp BOOLEAN := false;
  v_tree JSONB := '[]'::jsonb;
  v_completed JSONB := '[]'::jsonb;
BEGIN
  SELECT c.*
  INTO v_course
  FROM public.courses c
  WHERE c.id = p_course_id
    AND c.deleted_at IS NULL
    AND (c.is_published = true OR public.has_admin_permission('manage_courses'));

  IF NOT FOUND THEN
    RETURN jsonb_build_object('kind', 'bundle_v2', 'course', NULL, 'is_authenticated', (v_student_id IS NOT NULL));
  END IF;

  IF v_student_id IS NULL THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'module_id', m.id,
        'module_title', m.title,
        'lessons', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object('lesson_id', l.id, 'title', l.title, 'is_unlocked', false, 'items', '[]'::jsonb)
            ORDER BY l.sort_order ASC, l.id ASC
          )
          FROM public.lessons l WHERE l.module_id = m.id AND l.deleted_at IS NULL AND (l.publish_at IS NULL OR l.publish_at <= NOW())
        ), '[]'::jsonb)
      ) ORDER BY cmm.sort_order ASC, cmm.module_id ASC
    ), '[]'::jsonb)
    INTO v_tree
    FROM public.course_modules_map cmm
    JOIN public.modules m ON m.id = cmm.module_id AND m.deleted_at IS NULL
    WHERE cmm.course_id = p_course_id;

    RETURN jsonb_build_object(
      'kind', 'bundle_v2',
      'is_authenticated', false,
      'course', row_to_json(v_course)::jsonb,
      'access', jsonb_build_object(
        'is_enrolled', false,
        'is_free', (COALESCE(v_course.is_free, false) OR COALESCE(v_course.price, 0) <= 0),
        'is_temporary', false,
        'has_content_access', false,
        'hidden_in_my_courses', false
      ),
      'tree', v_tree,
      'completed_lesson_ids', '[]'::jsonb
    );
  END IF;

  SELECT
    COUNT(*) > 0,
    COUNT(*) FILTER (WHERE ce.status = 'active' AND COALESCE(ce.is_temporary_activation, false) = false) > 0
  INTO v_direct_active, v_direct_perm
  FROM public.course_enrollments ce
  WHERE ce.student_id = v_student_id
    AND ce.course_id = p_course_id
    AND ce.status IN ('active', 'temp_active')
    AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
    AND (ce.payment_receipt_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.payment_receipts pr WHERE pr.id = ce.payment_receipt_id AND pr.status = 'rejected'));

  IF NOT COALESCE(v_course.is_bundle, false) AND EXISTS (SELECT 1 FROM public.course_modules_map cmm0 WHERE cmm0.course_id = p_course_id) THEN
    SELECT
      COUNT(*) > 0,
      COUNT(*) FILTER (WHERE ce.status = 'active' AND COALESCE(ce.is_temporary_activation, false) = false) > 0
    INTO v_bundle_active, v_bundle_perm
    FROM public.course_enrollments ce
    JOIN public.courses cb ON cb.id = ce.course_id AND cb.is_bundle = true AND cb.is_published = true AND cb.deleted_at IS NULL
    WHERE ce.student_id = v_student_id
      AND ce.status IN ('active', 'temp_active')
      AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
      AND (ce.payment_receipt_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.payment_receipts pr WHERE pr.id = ce.payment_receipt_id AND pr.status = 'rejected'))
      AND NOT EXISTS (
        SELECT 1 FROM public.course_modules_map cmm_s
        WHERE cmm_s.course_id = p_course_id
          AND NOT EXISTS (SELECT 1 FROM public.course_modules_map cmm_b WHERE cmm_b.course_id = cb.id AND cmm_b.module_id = cmm_s.module_id)
      );
  END IF;

  v_is_enrolled := COALESCE(v_direct_active, false) OR COALESCE(v_bundle_active, false);
  v_is_temp := v_is_enrolled AND NOT (COALESCE(v_direct_perm, false) OR COALESCE(v_bundle_perm, false));
  v_tree := public.get_course_tree_with_locks(p_course_id);

  SELECT COALESCE(jsonb_agg(DISTINCT lc.lesson_id), '[]'::jsonb)
  INTO v_completed
  FROM public.lesson_completions lc
  JOIN public.lessons l ON l.id = lc.lesson_id AND l.deleted_at IS NULL
  JOIN public.course_modules_map cmm ON cmm.module_id = l.module_id AND cmm.course_id = p_course_id
  WHERE lc.student_id = v_student_id
    AND lc.is_completed = true;

  RETURN jsonb_build_object(
    'kind', 'bundle_v2',
    'is_authenticated', true,
    'course', row_to_json(v_course)::jsonb,
    'access', jsonb_build_object(
      'is_enrolled', v_is_enrolled,
      'is_free', (COALESCE(v_course.is_free, false) OR COALESCE(v_course.price, 0) <= 0),
      'is_temporary', v_is_temp,
      'has_content_access', (v_is_enrolled OR COALESCE(v_course.is_free, false) OR COALESCE(v_course.price, 0) <= 0 OR public.has_admin_permission('manage_courses')),
      'hidden_in_my_courses', ((NOT COALESCE(v_course.is_bundle, false)) AND COALESCE(v_bundle_active, false))
    ),
    'tree', v_tree,
    'completed_lesson_ids', v_completed
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_lesson_items_with_paths(p_lesson_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_admin_permission('manage_courses') OR public.has_admin_permission('manage_exams')) THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(li) ORDER BY li.sort_order ASC)
    FROM public.lesson_items li
    WHERE li.lesson_id = p_lesson_id AND li.deleted_at IS NULL
  ), '[]'::jsonb);
END;
$$;

DROP FUNCTION IF EXISTS public.record_lesson_watch_completion(UUID, UUID, INT);
CREATE OR REPLACE FUNCTION public.record_lesson_watch_completion(
  p_lesson_id UUID,
  p_course_id UUID,
  p_watched_seconds INT,
  p_is_completed BOOLEAN DEFAULT true
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_max_duration INT;
  v_safe_seconds INT;
  v_prev_seconds INT := 0;
  v_delta_seconds INT := 0;
  v_completed_flag BOOLEAN := COALESCE(p_is_completed, true);
  v_stored_seconds INT := 0;
  v_stored_completed BOOLEAN := false;
  v_cairo_today DATE := (NOW() AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
  PERFORM public.assert_active_student_session();

  IF NOT public.is_lesson_unlocked_for_student(v_student_id, p_lesson_id) THEN
    RAISE EXCEPTION 'LESSON_LOCKED';
  END IF;

  IF p_course_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.lessons l
    JOIN public.modules m ON m.id = l.module_id AND m.deleted_at IS NULL
    JOIN public.course_modules_map cmm ON cmm.module_id = m.id
    WHERE l.id = p_lesson_id AND l.deleted_at IS NULL AND cmm.course_id = p_course_id
  ) THEN
    RAISE EXCEPTION 'LESSON_NOT_IN_COURSE';
  END IF;

  SELECT COALESCE(NULLIF(MAX(duration_seconds), 0), 21600) INTO v_max_duration
  FROM public.lesson_items
  WHERE lesson_id = p_lesson_id AND item_type = 'video' AND deleted_at IS NULL;

  v_safe_seconds := LEAST(GREATEST(COALESCE(p_watched_seconds, 0), 0), GREATEST(v_max_duration, 1));

  SELECT COALESCE(watched_duration_seconds, 0) INTO v_prev_seconds
  FROM public.lesson_completions
  WHERE student_id = v_student_id AND lesson_id = p_lesson_id;

  v_delta_seconds := GREATEST(0, v_safe_seconds - COALESCE(v_prev_seconds, 0));

  INSERT INTO public.lesson_completions (student_id, lesson_id, course_id, watched_duration_seconds, is_completed, completed_at)
  VALUES (v_student_id, p_lesson_id, p_course_id, v_safe_seconds, v_completed_flag, NOW())
  ON CONFLICT (student_id, lesson_id) DO UPDATE
  SET watched_duration_seconds = GREATEST(public.lesson_completions.watched_duration_seconds, EXCLUDED.watched_duration_seconds),
      course_id = COALESCE(EXCLUDED.course_id, public.lesson_completions.course_id),
      is_completed = (public.lesson_completions.is_completed OR EXCLUDED.is_completed),
      completed_at = CASE
        WHEN (NOT public.lesson_completions.is_completed AND EXCLUDED.is_completed) THEN NOW()
        ELSE public.lesson_completions.completed_at
      END
  RETURNING watched_duration_seconds, is_completed INTO v_stored_seconds, v_stored_completed;

  IF v_delta_seconds > 0 THEN
    INSERT INTO public.daily_watch_logs (student_id, activity_date, watched_seconds, updated_at)
    VALUES (v_student_id, v_cairo_today, v_delta_seconds, NOW())
    ON CONFLICT (student_id, activity_date) DO UPDATE
    SET watched_seconds = LEAST(86400, public.daily_watch_logs.watched_seconds + EXCLUDED.watched_seconds),
        updated_at = NOW();
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'watched_duration_seconds', v_stored_seconds,
    'is_completed', v_stored_completed
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.save_essay_draft_answer(
  p_attempt_id UUID,
  p_question_id UUID,
  p_essay_text TEXT DEFAULT NULL,
  p_add_image_path TEXT DEFAULT NULL,
  p_replace_image_path TEXT DEFAULT NULL,
  p_remove_image_path TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_attempt RECORD;
  v_question RECORD;
  v_existing RECORD;
  v_prefix TEXT;
  v_paths TEXT[];
  v_clean_text TEXT;
  v_clean_add TEXT;
  v_clean_replace TEXT;
  v_clean_remove TEXT;
BEGIN
  PERFORM public.assert_active_student_session();

  SELECT * INTO v_attempt
  FROM public.exam_attempts
  WHERE id = p_attempt_id AND student_id = v_student_id
  FOR UPDATE;

  IF NOT FOUND OR v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'INVALID_OR_ALREADY_SUBMITTED_ATTEMPT';
  END IF;

  IF NOW() > (v_attempt.expires_at + INTERVAL '60 seconds') THEN
    RAISE EXCEPTION 'ATTEMPT_EXPIRED: انتهى وقت المحاولة';
  END IF;

  IF NOT (p_question_id = ANY(v_attempt.assigned_question_ids)) THEN
    RAISE EXCEPTION 'QUESTION_NOT_IN_ATTEMPT';
  END IF;

  SELECT id, question_type, essay_input_mode
  INTO v_question
  FROM public.exam_questions
  WHERE id = p_question_id AND exam_id = v_attempt.exam_id AND deleted_at IS NULL;

  IF NOT FOUND OR v_question.question_type <> 'essay' THEN
    RAISE EXCEPTION 'NOT_AN_ESSAY_QUESTION';
  END IF;

  SELECT essay_text, COALESCE(essay_image_r2_paths, '{}'::text[]) AS essay_image_r2_paths
  INTO v_existing
  FROM public.exam_attempt_answers
  WHERE attempt_id = p_attempt_id AND question_id = p_question_id;

  v_paths := COALESCE(v_existing.essay_image_r2_paths, '{}'::text[]);
  v_prefix := 'exam-essays/' || v_student_id::text || '/' || p_attempt_id::text || '/' || p_question_id::text || '/';

  v_clean_remove := NULLIF(BTRIM(COALESCE(p_remove_image_path, '')), '');
  IF v_clean_remove IS NOT NULL THEN
    v_paths := ARRAY(SELECT x FROM UNNEST(v_paths) AS x WHERE x <> v_clean_remove);
  END IF;

  v_clean_replace := NULLIF(BTRIM(COALESCE(p_replace_image_path, '')), '');
  v_clean_add := NULLIF(BTRIM(COALESCE(p_add_image_path, '')), '');

  IF v_clean_add IS NOT NULL THEN
    IF v_question.essay_input_mode = 'text_only' THEN
      RAISE EXCEPTION 'ESSAY_IMAGES_DISABLED: هذا السؤال يسمح بالإجابة النصية فقط';
    END IF;
    IF LEFT(v_clean_add, char_length(v_prefix)) <> v_prefix
       OR v_clean_add LIKE '%..%'
       OR v_clean_add LIKE '%\%'
       OR v_clean_add LIKE '%?%'
       OR v_clean_add LIKE '%#%'
       OR v_clean_add ~ '[\x00-\x1f\x7f]' THEN
      RAISE EXCEPTION 'INVALID_ESSAY_IMAGE_PATH';
    END IF;
    IF v_clean_replace IS NOT NULL THEN
      v_paths := ARRAY(SELECT x FROM UNNEST(v_paths) AS x WHERE x <> v_clean_replace);
    END IF;
    IF NOT (v_clean_add = ANY(v_paths)) THEN
      IF cardinality(v_paths) >= 2 THEN
        RAISE EXCEPTION 'MAX_ESSAY_IMAGES_REACHED: الحد الأقصى صورتان لكل سؤال مقالي';
      END IF;
      v_paths := array_append(v_paths, v_clean_add);
    END IF;
  END IF;

  IF p_essay_text IS NOT NULL THEN
    IF v_question.essay_input_mode = 'image_only' AND NULLIF(BTRIM(p_essay_text), '') IS NOT NULL THEN
      RAISE EXCEPTION 'ESSAY_TEXT_DISABLED: هذا السؤال يسمح برفع صورة فقط';
    END IF;
    v_clean_text := NULLIF(LEFT(BTRIM(p_essay_text), 5000), '');
  ELSE
    v_clean_text := v_existing.essay_text;
  END IF;

  INSERT INTO public.exam_attempt_answers (
    attempt_id, question_id, selected_option, essay_text, essay_image_r2_paths, is_correct, is_graded
  )
  VALUES (
    p_attempt_id, p_question_id, NULL, v_clean_text, COALESCE(v_paths, '{}'::text[]), false, false
  )
  ON CONFLICT (attempt_id, question_id) DO UPDATE SET
    essay_text = EXCLUDED.essay_text,
    essay_image_r2_paths = EXCLUDED.essay_image_r2_paths,
    is_graded = false;

  RETURN jsonb_build_object(
    'success', true,
    'essay_text', v_clean_text,
    'essay_image_r2_paths', to_jsonb(COALESCE(v_paths, '{}'::text[]))
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_comprehensive_exams()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', row_data.id,
      'title', row_data.title,
      'description', row_data.description,
      'reward_text', row_data.reward_text,
      'target_grade_level', row_data.target_grade_level,
      'target_education_type', row_data.target_education_type,
      'duration_minutes', row_data.duration_minutes,
      'starts_at', row_data.starts_at,
      'ends_at', row_data.ends_at,
      'questions_count', row_data.questions_count,
      'window_status', row_data.window_status
    ) ORDER BY
      CASE row_data.window_status WHEN 'active' THEN 0 ELSE 1 END ASC,
      COALESCE(row_data.starts_at, row_data.created_at) DESC
  ), '[]'::jsonb)
  FROM (
    SELECT
      e.id, e.title, e.description, e.reward_text, e.target_grade_level, e.target_education_type,
      e.duration_minutes, e.starts_at, e.ends_at, e.created_at,
      (SELECT COUNT(*)::INT FROM public.exam_questions eq WHERE eq.exam_id = e.id AND eq.deleted_at IS NULL) AS questions_count,
      CASE
        WHEN e.starts_at IS NOT NULL AND NOW() < e.starts_at THEN 'upcoming'
        ELSE 'active'
      END AS window_status
    FROM public.exams e
    WHERE e.exam_type = 'comprehensive'
      AND e.deleted_at IS NULL
      AND COALESCE(e.is_published, false) = true
      AND COALESCE(e.show_on_landing, true) = true
      AND e.target_course_id IS NULL
      AND (e.ends_at IS NULL OR e.ends_at > NOW())
      AND (e.starts_at IS NULL OR e.starts_at <= (NOW() + INTERVAL '14 days'))
    LIMIT 6
  ) row_data
  WHERE row_data.questions_count > 0;
$$;

CREATE OR REPLACE FUNCTION public.get_comprehensive_exam_entry(p_exam_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_exam RECORD;
  v_profile RECORD;
  v_questions_count INT := 0;
  v_total_points NUMERIC(7, 2) := 0;
  v_has_essay BOOLEAN := false;
  v_window_status TEXT := 'active';
  v_auth_state TEXT := 'guest';
  v_active_attempt_id UUID := NULL;
  v_latest RECORD;
  v_latest_json JSONB := NULL;
  v_has_latest BOOLEAN := false;
  v_attempts_used INT := 0;
  v_has_pending_review BOOLEAN := false;
  v_can_view_score BOOLEAN := true;
  v_can_reveal BOOLEAN := false;
  v_remaining_window_seconds INT := NULL;
BEGIN
  SELECT
    e.id, e.title, e.description, e.reward_text, e.exam_type,
    e.target_grade_level, e.target_education_type, e.target_course_id,
    c.title AS target_course_title,
    e.is_published, e.starts_at, e.ends_at, e.duration_minutes,
    e.pass_percentage, e.max_attempts, e.hide_answers_until_end,
    e.hide_score_until_end, e.answers_released_manually
  INTO v_exam
  FROM public.exams e
  LEFT JOIN public.courses c ON c.id = e.target_course_id AND c.deleted_at IS NULL
  WHERE e.id = p_exam_id
    AND e.exam_type = 'comprehensive'
    AND e.deleted_at IS NULL;

  IF NOT FOUND OR (COALESCE(v_exam.is_published, false) = false AND NOT public.has_admin_permission('manage_exams')) THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    COUNT(*)::INT,
    COALESCE(SUM(eq.points), 0)::NUMERIC(7, 2),
    COALESCE(BOOL_OR(eq.question_type = 'essay'), false)
  INTO v_questions_count, v_total_points, v_has_essay
  FROM public.exam_questions eq
  WHERE eq.exam_id = p_exam_id AND eq.deleted_at IS NULL;

  IF v_exam.starts_at IS NOT NULL AND NOW() < v_exam.starts_at THEN
    v_window_status := 'upcoming';
  ELSIF v_exam.ends_at IS NOT NULL AND NOW() >= v_exam.ends_at THEN
    v_window_status := 'ended';
  ELSE
    v_window_status := 'active';
  END IF;

  IF v_exam.ends_at IS NOT NULL AND v_exam.ends_at > NOW() THEN
    v_remaining_window_seconds := GREATEST(0, EXTRACT(EPOCH FROM (v_exam.ends_at - NOW()))::INT);
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT id, grade_level, education_type, review_status, deleted_at
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid;

    IF NOT FOUND OR v_profile.deleted_at IS NOT NULL OR v_profile.review_status = 'suspended' THEN
      v_auth_state := 'suspended';
    ELSE
      SELECT ea.id INTO v_active_attempt_id
      FROM public.exam_attempts ea
      WHERE ea.exam_id = p_exam_id AND ea.student_id = v_uid
        AND ea.status = 'in_progress' AND (ea.expires_at + INTERVAL '60 seconds') > NOW()
      ORDER BY ea.started_at DESC LIMIT 1;

      SELECT COUNT(*)::INT, COALESCE(BOOL_OR(ea.grading_status = 'pending_review'), false)
      INTO v_attempts_used, v_has_pending_review
      FROM public.exam_attempts ea
      WHERE ea.exam_id = p_exam_id AND ea.student_id = v_uid
        AND ea.status IN ('submitted', 'expired_submitted');

      SELECT ea.id, ea.status, ea.grading_status, ea.score, ea.score_percentage, ea.passed,
             ea.total_questions, ea.solved_questions, ea.correct_answers_count, ea.submitted_at
      INTO v_latest
      FROM public.exam_attempts ea
      WHERE ea.exam_id = p_exam_id AND ea.student_id = v_uid
        AND ea.status IN ('submitted', 'expired_submitted')
      ORDER BY ea.submitted_at DESC NULLS LAST LIMIT 1;
      v_has_latest := FOUND;

      IF v_has_latest THEN
        v_can_view_score := public.can_student_view_exam_score(p_exam_id, v_latest.grading_status);
        v_latest_json := jsonb_build_object(
          'id', v_latest.id,
          'status', v_latest.status,
          'grading_status', v_latest.grading_status,
          'score_hidden', NOT v_can_view_score,
          'score', CASE WHEN v_can_view_score THEN v_latest.score ELSE NULL END,
          'score_percentage', CASE WHEN v_can_view_score THEN v_latest.score_percentage ELSE NULL END,
          'passed', CASE WHEN v_can_view_score THEN v_latest.passed ELSE NULL END,
          'total_questions', v_latest.total_questions,
          'solved_questions', v_latest.solved_questions,
          'correct_answers_count', CASE WHEN v_can_view_score THEN v_latest.correct_answers_count ELSE NULL END,
          'submitted_at', v_latest.submitted_at
        );
      END IF;
      v_can_reveal := public.can_student_reveal_exam_answers(v_uid, p_exam_id);

      IF v_active_attempt_id IS NOT NULL THEN
        v_auth_state := 'in_progress';
      ELSIF v_has_pending_review THEN
        v_auth_state := 'submitted';
      ELSIF v_exam.max_attempts IS NOT NULL AND v_attempts_used >= v_exam.max_attempts THEN
        v_auth_state := 'submitted';
      ELSIF v_exam.target_grade_level <> 'all' AND v_profile.grade_level <> v_exam.target_grade_level THEN
        v_auth_state := 'ineligible_grade';
      ELSIF COALESCE(v_exam.target_education_type, 'all') <> 'all' AND v_profile.education_type <> v_exam.target_education_type THEN
        v_auth_state := 'ineligible_education';
      ELSIF v_exam.target_course_id IS NOT NULL AND NOT public.is_student_enrolled_in_course_or_bundle(v_uid, v_exam.target_course_id) THEN
        v_auth_state := 'ineligible_course';
      ELSIF v_window_status = 'upcoming' THEN
        v_auth_state := 'not_started';
      ELSIF v_window_status = 'ended' THEN
        v_auth_state := CASE WHEN v_has_latest THEN 'submitted' ELSE 'ended' END;
      ELSIF v_questions_count = 0 THEN
        v_auth_state := 'no_questions';
      ELSE
        v_auth_state := 'eligible';
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'title', v_exam.title,
      'description', v_exam.description,
      'reward_text', v_exam.reward_text,
      'target_grade_level', v_exam.target_grade_level,
      'target_education_type', v_exam.target_education_type,
      'target_course_id', v_exam.target_course_id,
      'target_course_title', v_exam.target_course_title,
      'duration_minutes', v_exam.duration_minutes,
      'pass_percentage', v_exam.pass_percentage,
      'max_attempts', v_exam.max_attempts,
      'starts_at', v_exam.starts_at,
      'ends_at', v_exam.ends_at,
      'questions_count', v_questions_count,
      'total_points', v_total_points,
      'has_essay', v_has_essay,
      'hide_answers_until_end', COALESCE(v_exam.hide_answers_until_end, true),
      'hide_score_until_end', COALESCE(v_exam.hide_score_until_end, false),
      'window_status', v_window_status,
      'remaining_window_seconds', v_remaining_window_seconds
    ),
    'auth_state', v_auth_state,
    'active_attempt_id', v_active_attempt_id,
    'attempts_used', v_attempts_used,
    'can_reveal_answers', v_can_reveal,
    'latest_attempt', v_latest_json
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.start_or_resume_exam(p_exam_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_exam RECORD;
  v_profile RECORD;
  v_attempt RECORD;
  v_question_ids UUID[];
  v_questions JSONB;
  v_draft_answers JSONB := '{}'::jsonb;
  v_Closed_count INT := 0;
  v_previous_attempts INT := 0;
  v_last_submitted_at TIMESTAMPTZ;
  v_expired_rec RECORD;
  v_exp_pending INT := 0;
  v_expires_at TIMESTAMPTZ;
BEGIN
  PERFORM public.assert_active_student_session();

  PERFORM pg_advisory_xact_lock(hashtext('start_exam_' || v_student_id::text || '_' || p_exam_id::text));

  SELECT id, lesson_id, title, exam_type, target_grade_level, target_education_type, target_course_id,
         is_published, starts_at, ends_at, duration_minutes, pass_percentage, max_attempts,
         retake_cooldown_seconds, shuffle_questions, unlock_next_while_grading,
         min_score, avg_score, max_score, entries_count, completions_count
  INTO v_exam FROM public.exams WHERE id = p_exam_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXAM_NOT_FOUND'; END IF;

  IF v_exam.exam_type = 'comprehensive' THEN
    IF COALESCE(v_exam.is_published, false) = false THEN
      RAISE EXCEPTION 'EXAM_NOT_PUBLISHED: هذا الامتحان الشامل غير منشور حالياً';
    END IF;
    SELECT grade_level, education_type INTO v_profile
    FROM public.profiles WHERE id = v_student_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
    IF v_exam.target_grade_level IS NOT NULL AND v_exam.target_grade_level <> 'all' AND v_profile.grade_level <> v_exam.target_grade_level THEN
      RAISE EXCEPTION 'EXAM_GRADE_MISMATCH: هذا الامتحان الشامل مخصص لصف دراسي آخر';
    END IF;
    IF COALESCE(v_exam.target_education_type, 'all') <> 'all' AND v_profile.education_type <> v_exam.target_education_type THEN
      RAISE EXCEPTION 'EXAM_EDUCATION_MISMATCH: هذا الامتحان الشامل مخصص لشعبة تعليمية أخرى';
    END IF;
    IF v_exam.target_course_id IS NOT NULL AND NOT public.is_student_enrolled_in_course_or_bundle(v_student_id, v_exam.target_course_id) THEN
      RAISE EXCEPTION 'EXAM_COURSE_LOCKED: هذا الامتحان الشامل مخصص لمشتركي الكورس المرتبط به فقط';
    END IF;
  ELSE
    IF v_exam.lesson_id IS NULL OR NOT public.is_lesson_unlocked_for_student(v_student_id, v_exam.lesson_id) THEN
      RAISE EXCEPTION 'EXAM_LESSON_LOCKED: لا يمكنك دخول هذا الامتحان قبل فتح المحاضرة الخاصة به';
    END IF;
  END IF;

  SELECT * INTO v_attempt FROM public.exam_attempts
  WHERE exam_id = p_exam_id AND student_id = v_student_id AND status = 'in_progress' AND (expires_at + INTERVAL '60 seconds') > NOW()
  ORDER BY started_at DESC LIMIT 1;

  IF NOT FOUND THEN
    IF v_exam.exam_type = 'comprehensive' THEN
      IF v_exam.starts_at IS NOT NULL AND NOW() < v_exam.starts_at THEN
        RAISE EXCEPTION 'EXAM_NOT_STARTED: لم يبدأ موعد هذا الامتحان الشامل بعد';
      END IF;
      IF v_exam.ends_at IS NOT NULL AND NOW() >= v_exam.ends_at THEN
        RAISE EXCEPTION 'EXAM_ENDED: انتهى موعد هذا الامتحان الشامل';
      END IF;
    END IF;
    FOR v_expired_rec IN
      SELECT id, expires_at, assigned_question_ids
      FROM public.exam_attempts
      WHERE exam_id = p_exam_id AND student_id = v_student_id AND status = 'in_progress' AND (expires_at + INTERVAL '60 seconds') <= NOW()
      FOR UPDATE
    LOOP
      SELECT COUNT(*)::INT INTO v_exp_pending
      FROM public.exam_attempt_answers eaa
      JOIN public.exam_questions eq ON eq.id = eaa.question_id AND eq.deleted_at IS NULL
      WHERE eaa.attempt_id = v_expired_rec.id
        AND eq.question_type = 'essay'
        AND (
          NULLIF(BTRIM(COALESCE(eaa.essay_text, '')), '') IS NOT NULL
          OR cardinality(COALESCE(eaa.essay_image_r2_paths, '{}'::text[])) > 0
        );

      UPDATE public.exam_attempt_answers eaa
      SET awarded_points = 0, is_graded = true, is_correct = false
      FROM public.exam_questions eq
      WHERE eaa.attempt_id = v_expired_rec.id
        AND eaa.question_id = eq.id
        AND eq.question_type = 'essay'
        AND NULLIF(BTRIM(COALESCE(eaa.essay_text, '')), '') IS NULL
        AND cardinality(COALESCE(eaa.essay_image_r2_paths, '{}'::text[])) = 0;

      UPDATE public.exam_attempts
      SET status = 'expired_submitted',
          submitted_at = expires_at,
          passed = false,
          grading_status = CASE WHEN v_exp_pending > 0 THEN 'pending_review' ELSE 'graded' END,
          graded_at = CASE WHEN v_exp_pending > 0 THEN NULL ELSE NOW() END
      WHERE id = v_expired_rec.id;

      v_Closed_count := v_Closed_count + 1;
    END LOOP;

    IF v_Closed_count > 0 THEN
      UPDATE public.exams e
      SET min_score = stats.min_s, avg_score = stats.avg_s, max_score = stats.max_s, completions_count = stats.comp_c
      FROM (
        SELECT
          COALESCE(MIN(score), 0)::NUMERIC(7, 2) AS min_s,
          COALESCE(ROUND(AVG(score), 2), 0)::NUMERIC(7, 2) AS avg_s,
          COALESCE(MAX(score), 0)::NUMERIC(7, 2) AS max_s,
          COUNT(*)::INT AS comp_c
        FROM public.exam_attempts
        WHERE exam_id = p_exam_id
          AND status IN ('submitted', 'expired_submitted')
          AND grading_status = 'graded'
      ) stats
      WHERE e.id = p_exam_id;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.exam_attempts
      WHERE exam_id = p_exam_id AND student_id = v_student_id AND grading_status = 'pending_review'
    ) THEN
      RAISE EXCEPTION 'ATTEMPT_PENDING_GRADING: محاولتك السابقة قيد التصحيح اليدوي حالياً، سيصلك إشعار فور ظهور النتيجة ولا يمكن إعادة الامتحان قبل انتهاء التصحيح';
    END IF;

    SELECT COUNT(*)::INT, MAX(submitted_at)
    INTO v_previous_attempts, v_last_submitted_at
    FROM public.exam_attempts
    WHERE exam_id = p_exam_id AND student_id = v_student_id AND status IN ('submitted', 'expired_submitted');

    IF v_exam.max_attempts IS NOT NULL AND v_previous_attempts >= v_exam.max_attempts THEN
      RAISE EXCEPTION 'MAX_ATTEMPTS_REACHED: لقد استنفدت الحد الأقصى لمحاولات هذا الامتحان';
    END IF;

    IF v_exam.retake_cooldown_seconds > 0 AND v_last_submitted_at IS NOT NULL AND NOW() < (v_last_submitted_at + (v_exam.retake_cooldown_seconds * INTERVAL '1 second')) THEN
      RAISE EXCEPTION 'RETAKE_COOLDOWN_ACTIVE: يرجى الانتظار قليلاً قبل إعادة محاولة الامتحان';
    END IF;

    SELECT ARRAY_AGG(q.id ORDER BY CASE WHEN v_exam.shuffle_questions THEN RANDOM() ELSE q.sort_order::FLOAT END)
    INTO v_question_ids FROM public.exam_questions q WHERE q.exam_id = p_exam_id AND q.deleted_at IS NULL;

    IF v_question_ids IS NULL OR cardinality(v_question_ids) = 0 THEN
      RAISE EXCEPTION 'EXAM_HAS_NO_QUESTIONS: لم يتم إضافة أسئلة لهذا الامتحان بعد';
    END IF;

    v_expires_at := NOW() + make_interval(mins => v_exam.duration_minutes);
    IF v_exam.exam_type = 'comprehensive' AND v_exam.ends_at IS NOT NULL THEN
      v_expires_at := LEAST(v_expires_at, v_exam.ends_at);
      IF v_expires_at <= NOW() THEN
        RAISE EXCEPTION 'EXAM_ENDED: انتهى موعد هذا الامتحان الشامل';
      END IF;
    END IF;

    INSERT INTO public.exam_attempts (exam_id, student_id, started_at, expires_at, total_questions, assigned_question_ids, status, grading_status)
    VALUES (p_exam_id, v_student_id, NOW(), v_expires_at, cardinality(v_question_ids), v_question_ids, 'in_progress', 'graded')
    RETURNING * INTO v_attempt;

    UPDATE public.exams SET entries_count = entries_count + 1 WHERE id = p_exam_id RETURNING entries_count INTO v_exam.entries_count;
  ELSE
    SELECT COUNT(*)::INT
    INTO v_previous_attempts
    FROM public.exam_attempts
    WHERE exam_id = p_exam_id AND student_id = v_student_id AND status IN ('submitted', 'expired_submitted');

    SELECT COALESCE(jsonb_object_agg(
      eaa.question_id::text,
      jsonb_build_object(
        'essay_text', eaa.essay_text,
        'essay_image_r2_paths', to_jsonb(COALESCE(eaa.essay_image_r2_paths, '{}'::text[]))
      )
    ), '{}'::jsonb)
    INTO v_draft_answers
    FROM public.exam_attempt_answers eaa
    JOIN public.exam_questions eq ON eq.id = eaa.question_id AND eq.deleted_at IS NULL
    WHERE eaa.attempt_id = v_attempt.id
      AND eq.question_type = 'essay'
      AND (
        NULLIF(BTRIM(COALESCE(eaa.essay_text, '')), '') IS NOT NULL
        OR cardinality(COALESCE(eaa.essay_image_r2_paths, '{}'::text[])) > 0
      );
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', q.id,
      'question_type', COALESCE(q.question_type, 'mcq'),
      'essay_input_mode', COALESCE(q.essay_input_mode, 'both'),
      'image_url', q.image_url,
      'question_text', q.question_text,
      'points', q.points
    ) ORDER BY u.ord ASC
  )
  INTO v_questions
  FROM UNNEST(v_attempt.assigned_question_ids) WITH ORDINALITY AS u(q_id, ord)
  JOIN public.exam_questions q ON q.id = u.q_id AND q.deleted_at IS NULL;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt.id,
    'exam_title', v_exam.title,
    'exam_type', v_exam.exam_type,
    'unlock_next_while_grading', COALESCE(v_exam.unlock_next_while_grading, true),
    'remaining_seconds', GREATEST(0, EXTRACT(EPOCH FROM (v_attempt.expires_at - NOW()))::INT),
    'pass_percentage', COALESCE(v_exam.pass_percentage, 50),
    'max_attempts', v_exam.max_attempts,
    'previous_attempts_count', v_previous_attempts,
    'total_points', COALESCE((
      SELECT SUM(q.points)
      FROM UNNEST(v_attempt.assigned_question_ids) AS u(q_id)
      JOIN public.exam_questions q ON q.id = u.q_id AND q.deleted_at IS NULL
    ), 0),
    'questions', COALESCE(v_questions, '[]'::jsonb),
    'draft_answers', COALESCE(v_draft_answers, '{}'::jsonb),
    'exam_stats', jsonb_build_object('min_score', v_exam.min_score, 'avg_score', v_exam.avg_score, 'max_score', v_exam.max_score, 'entries_count', v_exam.entries_count, 'completions_count', v_exam.completions_count)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_exam_attempt(p_attempt_id UUID, p_answers JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_attempt RECORD;
  v_exam_stats RECORD;
  v_q RECORD;
  v_ans_item JSONB;
  v_sel_opt CHAR(1);
  v_essay_text TEXT;
  v_existing_paths TEXT[];
  v_passed_paths TEXT[];
  v_final_paths TEXT[];
  v_prefix TEXT;
  v_is_blank BOOLEAN;
  v_is_mcq_correct BOOLEAN;
  v_score NUMERIC(7, 2) := 0;
  v_total NUMERIC(7, 2) := 1;
  v_mcq_score NUMERIC(7, 2) := 0;
  v_mcq_total NUMERIC(7, 2) := 0;
  v_essay_total NUMERIC(7, 2) := 0;
  v_pct NUMERIC(7, 2) := 0;
  v_solved_count INT := 0;
  v_correct_count INT := 0;
  v_pending_essay_count INT := 0;
  v_grading_status TEXT := 'graded';
  v_passed BOOLEAN := false;
  v_final_status TEXT := 'submitted';
  v_can_view_score BOOLEAN := true;
BEGIN
  PERFORM public.assert_active_student_session();

  SELECT ea.*, e.exam_type, COALESCE(e.pass_percentage, 50) AS pass_pct,
         COALESCE(e.unlock_next_while_grading, true) AS unlock_next_while_grading,
         COALESCE(l.required_pass_percentage, 50) AS lesson_req_pct
  INTO v_attempt
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  LEFT JOIN public.lessons l ON l.id = e.lesson_id
  WHERE ea.id = p_attempt_id AND ea.student_id = v_student_id FOR UPDATE OF ea;

  IF NOT FOUND OR v_attempt.status IN ('submitted', 'expired_submitted') THEN
    RAISE EXCEPTION 'INVALID_OR_ALREADY_SUBMITTED_ATTEMPT';
  END IF;

  IF NOW() > (v_attempt.expires_at + INTERVAL '60 seconds') THEN
    v_final_status := 'expired_submitted';
  END IF;

  FOR v_q IN
    SELECT eq.id, eq.question_type, eq.correct_option, eq.essay_input_mode, eq.points
    FROM UNNEST(v_attempt.assigned_question_ids) AS u(q_id)
    JOIN public.exam_questions eq ON eq.id = u.q_id AND eq.deleted_at IS NULL
  LOOP
    SELECT item INTO v_ans_item
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_answers) = 'array' THEN p_answers ELSE '[]'::jsonb END) AS item
    WHERE (item ->> 'question_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND (item ->> 'question_id')::UUID = v_q.id
    LIMIT 1;

    IF v_q.question_type = 'mcq' THEN
      v_sel_opt := CASE
        WHEN (v_ans_item ->> 'selected_option') IN ('a', 'b', 'c', 'd') THEN (v_ans_item ->> 'selected_option')
        ELSE NULL
      END;
      v_is_mcq_correct := COALESCE(v_sel_opt = v_q.correct_option, false);

      INSERT INTO public.exam_attempt_answers (
        attempt_id, question_id, selected_option, essay_text, essay_image_r2_paths,
        awarded_points, is_correct, is_graded
      )
      VALUES (
        p_attempt_id, v_q.id, v_sel_opt, NULL, '{}'::text[],
        CASE WHEN v_is_mcq_correct THEN v_q.points ELSE 0 END,
        v_is_mcq_correct, true
      )
      ON CONFLICT (attempt_id, question_id) DO UPDATE SET
        selected_option = EXCLUDED.selected_option,
        awarded_points = EXCLUDED.awarded_points,
        is_correct = EXCLUDED.is_correct,
        is_graded = true;
    ELSE
      SELECT COALESCE(essay_image_r2_paths, '{}'::text[]), essay_text
      INTO v_existing_paths, v_essay_text
      FROM public.exam_attempt_answers
      WHERE attempt_id = p_attempt_id AND question_id = v_q.id;

      v_existing_paths := COALESCE(v_existing_paths, '{}'::text[]);
      v_prefix := 'exam-essays/' || v_student_id::text || '/' || p_attempt_id::text || '/' || v_q.id::text || '/';

      IF v_ans_item IS NOT NULL AND (v_ans_item ? 'essay_text') THEN
        v_essay_text := NULLIF(LEFT(BTRIM(COALESCE(v_ans_item ->> 'essay_text', '')), 5000), '');
      END IF;
      IF v_q.essay_input_mode = 'image_only' THEN
        v_essay_text := NULL;
      END IF;

      v_passed_paths := '{}'::text[];
      IF v_q.essay_input_mode <> 'text_only' AND v_ans_item IS NOT NULL AND jsonb_typeof(v_ans_item -> 'essay_image_r2_paths') = 'array' THEN
        SELECT COALESCE(ARRAY_AGG(p_val), '{}'::text[])
        INTO v_passed_paths
        FROM (
          SELECT DISTINCT BTRIM(val) AS p_val
          FROM jsonb_array_elements_text(v_ans_item -> 'essay_image_r2_paths') AS val
          WHERE LEFT(BTRIM(val), char_length(v_prefix)) = v_prefix
            AND BTRIM(val) NOT LIKE '%..%'
            AND BTRIM(val) NOT LIKE '%\%'
            AND BTRIM(val) NOT LIKE '%?%'
            AND BTRIM(val) NOT LIKE '%#%'
            AND BTRIM(val) !~ '[\x00-\x1f\x7f]'
          LIMIT 2
        ) valid_p;
      END IF;

      IF v_q.essay_input_mode = 'text_only' THEN
        v_final_paths := '{}'::text[];
      ELSIF cardinality(v_existing_paths) > 0 THEN
        v_final_paths := v_existing_paths;
      ELSE
        v_final_paths := COALESCE(v_passed_paths, '{}'::text[]);
      END IF;

      v_is_blank := (v_essay_text IS NULL AND cardinality(v_final_paths) = 0);

      INSERT INTO public.exam_attempt_answers (
        attempt_id, question_id, selected_option, essay_text, essay_image_r2_paths,
        awarded_points, teacher_feedback, is_correct, is_graded
      )
      VALUES (
        p_attempt_id, v_q.id, NULL, v_essay_text, v_final_paths,
        CASE WHEN v_is_blank THEN 0 ELSE NULL END,
        CASE WHEN v_is_blank THEN 'لم يتم الإجابة على السؤال' ELSE NULL END,
        false,
        v_is_blank
      )
      ON CONFLICT (attempt_id, question_id) DO UPDATE SET
        selected_option = NULL,
        essay_text = EXCLUDED.essay_text,
        essay_image_r2_paths = EXCLUDED.essay_image_r2_paths,
        awarded_points = EXCLUDED.awarded_points,
        teacher_feedback = EXCLUDED.teacher_feedback,
        is_correct = false,
        is_graded = EXCLUDED.is_graded;
    END IF;
  END LOOP;

  SELECT
    COALESCE(SUM(CASE WHEN eq.question_type = 'mcq' AND eaa.is_correct THEN eq.points ELSE 0 END), 0)::NUMERIC(7, 2),
    COALESCE(SUM(CASE WHEN eq.question_type = 'mcq' THEN eq.points ELSE 0 END), 0)::NUMERIC(7, 2),
    COALESCE(SUM(CASE WHEN eq.question_type = 'essay' THEN eq.points ELSE 0 END), 0)::NUMERIC(7, 2),
    GREATEST(1, COALESCE(SUM(eq.points), 1))::NUMERIC(7, 2),
    COUNT(*) FILTER (
      WHERE (eq.question_type = 'mcq' AND eaa.selected_option IS NOT NULL)
         OR (eq.question_type = 'essay' AND (NULLIF(BTRIM(COALESCE(eaa.essay_text, '')), '') IS NOT NULL OR cardinality(COALESCE(eaa.essay_image_r2_paths, '{}'::text[])) > 0))
    )::INT,
    COUNT(*) FILTER (WHERE eq.question_type = 'mcq' AND eaa.is_correct = true)::INT,
    COUNT(*) FILTER (WHERE eq.question_type = 'essay' AND eaa.is_graded = false)::INT
  INTO v_mcq_score, v_mcq_total, v_essay_total, v_total, v_solved_count, v_correct_count, v_pending_essay_count
  FROM UNNEST(v_attempt.assigned_question_ids) AS u(q_id)
  JOIN public.exam_questions eq ON eq.id = u.q_id AND eq.deleted_at IS NULL
  LEFT JOIN public.exam_attempt_answers eaa ON eaa.attempt_id = p_attempt_id AND eaa.question_id = eq.id;

  v_score := v_mcq_score;
  v_pct := ROUND((v_score::NUMERIC / v_total::NUMERIC) * 100, 2);
  v_grading_status := CASE WHEN v_pending_essay_count > 0 THEN 'pending_review' ELSE 'graded' END;
  v_passed := (
    v_final_status = 'submitted'
    AND v_grading_status = 'graded'
    AND (v_score::NUMERIC * 100) >= (v_total::NUMERIC * v_attempt.pass_pct::NUMERIC)
  );

  UPDATE public.exam_attempts
  SET status = v_final_status,
      grading_status = v_grading_status,
      submitted_at = LEAST(NOW(), v_attempt.expires_at + INTERVAL '60 seconds'),
      graded_at = CASE WHEN v_grading_status = 'graded' THEN NOW() ELSE NULL END,
      solved_questions = v_solved_count,
      correct_answers_count = v_correct_count,
      score = v_score,
      score_percentage = v_pct,
      passed = v_passed
  WHERE id = p_attempt_id;

  DELETE FROM public.student_mistakes_bank smb
  USING public.exam_attempt_answers eaa
  JOIN public.exam_questions eq ON eq.id = eaa.question_id
  WHERE smb.student_id = v_student_id
    AND eaa.attempt_id = p_attempt_id
    AND smb.question_id = eaa.question_id
    AND eq.question_type = 'mcq'
    AND eaa.is_correct = true;

  INSERT INTO public.student_mistakes_bank (student_id, question_id, exam_id, source_type, wrong_option, updated_at)
  SELECT v_student_id, eaa.question_id, v_attempt.exam_id, v_attempt.exam_type, eaa.selected_option, NOW()
  FROM public.exam_attempt_answers eaa
  JOIN public.exam_questions eq ON eq.id = eaa.question_id AND eq.deleted_at IS NULL
  WHERE eaa.attempt_id = p_attempt_id
    AND eq.question_type = 'mcq'
    AND eaa.is_correct = false
  ON CONFLICT (student_id, question_id) DO UPDATE SET exam_id = EXCLUDED.exam_id, wrong_option = EXCLUDED.wrong_option, source_type = EXCLUDED.source_type, updated_at = NOW();

  IF v_grading_status = 'graded' THEN
    UPDATE public.exams e
    SET min_score = stats.min_s, avg_score = stats.avg_s, max_score = stats.max_s, completions_count = stats.comp_c
    FROM (
      SELECT
        COALESCE(MIN(score), 0)::NUMERIC(7, 2) AS min_s,
        COALESCE(ROUND(AVG(score), 2), 0)::NUMERIC(7, 2) AS avg_s,
        COALESCE(MAX(score), 0)::NUMERIC(7, 2) AS max_s,
        COUNT(*)::INT AS comp_c
      FROM public.exam_attempts
      WHERE exam_id = v_attempt.exam_id
        AND status IN ('submitted', 'expired_submitted')
        AND grading_status = 'graded'
    ) stats
    WHERE e.id = v_attempt.exam_id
    RETURNING e.min_score, e.avg_score, e.max_score, e.entries_count, e.completions_count INTO v_exam_stats;
  ELSE
    SELECT min_score, avg_score, max_score, entries_count, completions_count
    INTO v_exam_stats
    FROM public.exams WHERE id = v_attempt.exam_id;
  END IF;

  v_can_view_score := public.can_student_view_exam_score(v_attempt.exam_id, v_grading_status);

  RETURN jsonb_build_object(
    'score', CASE WHEN v_can_view_score THEN v_score ELSE NULL END,
    'total_points', v_total,
    'score_percentage', CASE WHEN v_can_view_score THEN v_pct ELSE NULL END,
    'passed', CASE WHEN v_can_view_score THEN v_passed ELSE NULL END,
    'score_hidden', NOT v_can_view_score,
    'grading_status', v_grading_status,
    'pending_essay_count', v_pending_essay_count,
    'mcq_score', CASE WHEN v_can_view_score THEN v_mcq_score ELSE NULL END,
    'mcq_total_points', v_mcq_total,
    'essay_total_points', v_essay_total,
    'unlock_next_while_grading', v_attempt.unlock_next_while_grading,
    'exam_type', v_attempt.exam_type,
    'lesson_required_pass_percentage', COALESCE(v_attempt.lesson_req_pct, 50),
    'solved_questions', v_solved_count,
    'correct_answers_count', CASE WHEN v_can_view_score THEN v_correct_count ELSE NULL END,
    'status', v_final_status,
    'exam_stats', CASE
      WHEN v_attempt.exam_type = 'comprehensive' THEN NULL
      ELSE jsonb_build_object('min_score', v_exam_stats.min_score, 'avg_score', v_exam_stats.avg_score, 'max_score', v_exam_stats.max_score, 'entries_count', v_exam_stats.entries_count, 'completions_count', v_exam_stats.completions_count)
    END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.review_submitted_attempt(p_attempt_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_attempt RECORD;
  v_exam RECORD;
  v_can_reveal_answers BOOLEAN := false;
  v_is_admin BOOLEAN := false;
  v_score_hidden BOOLEAN := false;
  v_req_pct INT := 50;
  v_items JSONB;
  v_attempt_json JSONB;
BEGIN
  IF v_student_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  v_is_admin := public.has_admin_permission('manage_exams');
  IF NOT v_is_admin THEN
    PERFORM public.assert_active_student_session();
  END IF;

  SELECT * INTO v_attempt FROM public.exam_attempts
  WHERE id = p_attempt_id AND (student_id = v_student_id OR v_is_admin);

  IF NOT FOUND OR v_attempt.status NOT IN ('submitted', 'expired_submitted') THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_SUBMITTED_YET';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;
  v_req_pct := COALESCE(v_exam.pass_percentage, 50);

  v_can_reveal_answers := public.can_student_reveal_exam_answers(v_attempt.student_id, v_attempt.exam_id);
  v_score_hidden := (NOT v_is_admin) AND (NOT public.can_student_view_exam_score(v_attempt.exam_id, v_attempt.grading_status));

  SELECT jsonb_agg(
    jsonb_build_object(
      'question_id', q.id,
      'question_type', COALESCE(q.question_type, 'mcq'),
      'essay_input_mode', COALESCE(q.essay_input_mode, 'both'),
      'image_url', q.image_url,
      'question_text', q.question_text,
      'selected_option', eaa.selected_option,
      'correct_option', CASE WHEN v_can_reveal_answers AND q.question_type = 'mcq' THEN q.correct_option ELSE NULL END,
      'is_correct', CASE WHEN v_can_reveal_answers OR (NOT v_score_hidden AND q.question_type = 'essay' AND eaa.is_graded = true) THEN eaa.is_correct ELSE NULL END,
      'essay_text', eaa.essay_text,
      'essay_image_r2_paths', to_jsonb(COALESCE(eaa.essay_image_r2_paths, '{}'::text[])),
      'awarded_points', CASE WHEN NOT v_score_hidden AND q.question_type = 'essay' AND eaa.is_graded = true THEN eaa.awarded_points ELSE NULL END,
      'teacher_feedback', CASE WHEN NOT v_score_hidden AND q.question_type = 'essay' AND eaa.is_graded = true THEN eaa.teacher_feedback ELSE NULL END,
      'teacher_voice_r2_path', CASE WHEN NOT v_score_hidden AND q.question_type = 'essay' AND eaa.is_graded = true THEN eaa.teacher_voice_r2_path ELSE NULL END,
      'is_graded', COALESCE(eaa.is_graded, true),
      'model_answer_text', CASE WHEN v_can_reveal_answers AND q.question_type = 'essay' THEN q.model_answer_text ELSE NULL END,
      'model_answer_image_r2_path', CASE WHEN v_can_reveal_answers AND q.question_type = 'essay' THEN q.model_answer_image_r2_path ELSE NULL END,
      'points', q.points
    ) ORDER BY u.ord ASC
  ) INTO v_items
  FROM UNNEST(v_attempt.assigned_question_ids) WITH ORDINALITY AS u(q_id, ord)
  JOIN public.exam_questions q ON q.id = u.q_id AND q.deleted_at IS NULL
  LEFT JOIN public.exam_attempt_answers eaa ON eaa.attempt_id = p_attempt_id AND eaa.question_id = q.id;

  v_attempt_json := to_jsonb(v_attempt);
  IF v_score_hidden THEN
    v_attempt_json := v_attempt_json || jsonb_build_object(
      'score', NULL,
      'score_percentage', NULL,
      'passed', NULL,
      'correct_answers_count', NULL
    );
  END IF;

  RETURN jsonb_build_object(
    'attempt', v_attempt_json,
    'exam_type', v_exam.exam_type,
    'score_hidden', v_score_hidden,
    'answers_revealed', v_can_reveal_answers,
    'message', CASE
      WHEN v_exam.exam_type = 'comprehensive' AND v_attempt.grading_status = 'pending_review' THEN 'تم استلام إجاباتك في الامتحان الشامل بنجاح؛ ستظهر النتيجة النهائية ومراجعة الإجابات فور انتهاء تصحيح الأسئلة المقالية'
      WHEN v_exam.exam_type = 'comprehensive' AND NOT v_can_reveal_answers THEN 'مراجعة الإجابات الصحيحة ونموذج الحل مقفولة حالياً حفاظاً على نزاهة الامتحان الشامل، وستُتاح فور انتهاء موعد الامتحان أو فتحها من الإدارة'
      WHEN v_attempt.grading_status = 'pending_review' AND NOT v_can_reveal_answers THEN 'محاولتك قيد التصحيح اليدوي للأسئلة المقالية؛ ستظهر النتيجة النهائية ونموذج الإجابة فور الانتهاء من التصحيح'
      WHEN v_can_reveal_answers THEN NULL
      ELSE format('تظهر الإجابات الصحيحة النموذجية فور اجتيازك لنسبة النجاح المطلوبة (%s%%) في الوقت المحدد لمنع الغش قبل الإعادة', v_req_pct)
    END,
    'questions', COALESCE(v_items, '[]'::jsonb)
  );
END;
$$;

DROP FUNCTION IF EXISTS public.redeem_activation_code(TEXT);
CREATE OR REPLACE FUNCTION public.redeem_activation_code(p_raw_code TEXT, p_expected_course_id UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_normalized_code TEXT;
  v_failed_count INT;
  v_code_row RECORD;
  v_validity_days INT;
BEGIN
  IF v_student_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_student_id AND p.deleted_at IS NULL AND p.review_status <> 'suspended'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ACCOUNT_SUSPENDED', 'message', 'تم إيقاف هذا الحساب مؤقتاً، يرجى التواصل مع الإدارة');
  END IF;

  IF NOT public.is_current_session_active(v_student_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'SESSION_REVOKED', 'message', 'تم تسجيل الدخول إلى حسابك من جهاز آخر');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('code_redeem_limit_' || v_student_id::text));

  SELECT COUNT(*) INTO v_failed_count
  FROM public.code_redemption_attempts
  WHERE student_id = v_student_id AND succeeded = false AND created_at > (NOW() - INTERVAL '1 hour');

  IF v_failed_count >= 5 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'CODE_BRUTE_FORCE_LOCKED',
      'message', 'لقد أدخلت أكواداً خاطئة 5 مرات، يرجى الانتظار ساعة قبل المحاولة مجدداً'
    );
  END IF;

  v_normalized_code := UPPER(REGEXP_REPLACE(TRANSLATE(COALESCE(p_raw_code, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\s+', '', 'g'));
  IF v_normalized_code = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_CODE');
  END IF;

  SELECT id, course_id, is_used, used_by, expires_at, price_amount
  INTO v_code_row FROM public.activation_codes WHERE code = v_normalized_code AND deleted_at IS NULL FOR UPDATE;

  IF NOT FOUND OR v_code_row.is_used = true OR v_code_row.used_by IS NOT NULL OR (v_code_row.expires_at IS NOT NULL AND v_code_row.expires_at < NOW()) THEN
    INSERT INTO public.code_redemption_attempts (student_id, attempted_code, succeeded)
    VALUES (v_student_id, v_normalized_code, false);

    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_OR_USED_CODE',
      'remaining_attempts', GREATEST(0, 4 - v_failed_count),
      'message', 'كود التفعيل غير صحيح أو تم استخدامه مسبقاً'
    );
  END IF;

  IF p_expected_course_id IS NOT NULL AND v_code_row.course_id <> p_expected_course_id THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'WRONG_COURSE_CODE',
      'message', 'هذا الكود مخصص لكورس آخر غير الكورس المفتوح حالياً، لم يتم استهلاك الكود'
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.course_enrollments ce
    WHERE ce.student_id = v_student_id
      AND ce.course_id = v_code_row.course_id
      AND ce.status = 'active'
      AND ce.is_temporary_activation = false
      AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ALREADY_ENROLLED',
      'message', 'أنت مشترك بالفعل في هذا الكورس، لم يتم استهلاك الكود'
    );
  END IF;

  SELECT COALESCE(validity_days, 365) INTO v_validity_days
  FROM public.courses
  WHERE id = v_code_row.course_id AND is_published = true AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'COURSE_UNAVAILABLE',
      'message', 'هذا الكورس غير منشور أو غير متاح للتفعيل حالياً، لم يتم استهلاك الكود'
    );
  END IF;

  INSERT INTO public.code_redemption_attempts (student_id, attempted_code, succeeded)
  VALUES (v_student_id, v_normalized_code, true);

  UPDATE public.activation_codes SET is_used = true, used_by = v_student_id, used_at = NOW() WHERE id = v_code_row.id;

  UPDATE public.payment_receipts
  SET status = 'cancelled'
  WHERE student_id = v_student_id
    AND course_id = v_code_row.course_id
    AND status = 'pending_review';

  INSERT INTO public.course_enrollments (
    student_id, course_id, enrollment_method, activation_code_id, payment_receipt_id, status, is_temporary_activation, enrolled_at, expires_at
  )
  VALUES (
    v_student_id, v_code_row.course_id, 'center_code', v_code_row.id, NULL, 'active', false, NOW(), NOW() + (v_validity_days * INTERVAL '1 day')
  )
  ON CONFLICT (student_id, course_id) DO UPDATE
  SET status = 'active',
      enrollment_method = 'center_code',
      activation_code_id = v_code_row.id,
      payment_receipt_id = NULL,
      is_temporary_activation = false,
      enrolled_at = NOW(),
      expires_at = NOW() + (v_validity_days * INTERVAL '1 day');

  INSERT INTO public.student_invoices (student_id, course_id, payment_method, amount, reference_number, status)
  VALUES (v_student_id, v_code_row.course_id, 'center_code', v_code_row.price_amount, v_normalized_code, 'approved');

  RETURN jsonb_build_object('success', true, 'course_id', v_code_row.course_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_active_student_session();
  UPDATE public.profiles SET last_notifications_read_at = NOW() WHERE id = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_auth_email(p_phone text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT u.email INTO v_email
  FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
  WHERE p.phone = p_phone
    AND p.role IN ('assistant', 'admin', 'super_admin')
    AND p.deleted_at IS NULL
    AND p.review_status <> 'suspended'
  LIMIT 1;

  RETURN v_email;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_student_mistakes_bank()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_res JSONB;
BEGIN
  PERFORM public.assert_active_student_session();

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'mistake_id', smb.id,
      'question_id', smb.question_id,
      'exam_id', smb.exam_id,
      'exam_title', e.title,
      'source_type', smb.source_type,
      'image_url', eq.image_url,
      'question_text', eq.question_text,
      'wrong_option', smb.wrong_option,
      'can_reveal_correct', sub.can_reveal,
      'correct_option', CASE WHEN sub.can_reveal THEN eq.correct_option ELSE NULL END
    ) ORDER BY smb.created_at DESC
  ), '[]'::jsonb)
  INTO v_res
  FROM public.student_mistakes_bank smb
  JOIN public.exams e ON e.id = smb.exam_id
  JOIN public.exam_questions eq ON eq.id = smb.question_id AND eq.deleted_at IS NULL
  CROSS JOIN LATERAL (
    SELECT public.can_student_reveal_exam_answers(v_student_id, smb.exam_id) AS can_reveal
  ) sub
  WHERE smb.student_id = v_student_id AND sub.can_reveal = true;

  RETURN v_res;
END;
$$;

CREATE OR REPLACE FUNCTION public.practice_resolve_mistake(p_question_id UUID, p_selected_option CHAR(1))
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_exam_id UUID;
  v_correct_option CHAR(1);
  v_is_correct BOOLEAN := false;
  v_selected_normalized CHAR(1);
BEGIN
  PERFORM public.assert_active_student_session();

  SELECT smb.exam_id
  INTO v_exam_id
  FROM public.student_mistakes_bank smb
  WHERE smb.student_id = v_student_id AND smb.question_id = p_question_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MISTAKE_NOT_IN_BANK: هذا السؤال غير موجود في بنك أخطائك';
  END IF;

  IF NOT public.can_student_reveal_exam_answers(v_student_id, v_exam_id) THEN
    RAISE EXCEPTION 'MISTAKE_LOCKED: لا يمكن التدرب على هذا السؤال أثناء الامتحان أو قبل اجتيازه';
  END IF;

  v_selected_normalized := LOWER(p_selected_option);

  SELECT eq.correct_option
  INTO v_correct_option
  FROM public.exam_questions eq
  WHERE eq.id = p_question_id AND eq.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUESTION_NOT_FOUND';
  END IF;

  v_is_correct := (v_selected_normalized IS NOT NULL AND v_selected_normalized = LOWER(v_correct_option));

  IF v_is_correct THEN
    DELETE FROM public.student_mistakes_bank
    WHERE student_id = v_student_id AND question_id = p_question_id;

    RETURN jsonb_build_object('is_correct', true, 'removed', true);
  ELSE
    UPDATE public.student_mistakes_bank
    SET wrong_option = v_selected_normalized, updated_at = NOW()
    WHERE student_id = v_student_id AND question_id = p_question_id;

    RETURN jsonb_build_object('is_correct', false, 'removed', false);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_payment_receipts()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_admin_permission('manage_payments') THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(row_obj ORDER BY created_at DESC)
    FROM (
      SELECT
        pr.created_at,
        jsonb_build_object(
          'id', pr.id,
          'student_id', pr.student_id,
          'course_id', pr.course_id,
          'amount', pr.amount,
          'payment_method', pr.payment_method,
          'sender_phone', pr.sender_phone,
          'reference_number', pr.reference_number,
          'receipt_image_r2_path', pr.receipt_image_r2_path,
          'status', pr.status,
          'created_at', pr.created_at,
          'student_name', COALESCE(p.full_name, 'طالب المنصة'),
          'student_phone', p.phone,
          'course_title', COALESCE(c.title, 'كورس العلوم والعلوم المتكاملة')
        ) AS row_obj
      FROM public.payment_receipts pr
      LEFT JOIN public.profiles p ON p.id = pr.student_id
      LEFT JOIN public.courses c ON c.id = pr.course_id
      ORDER BY pr.created_at DESC
      LIMIT 200
    ) sub
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_forum_questions()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_admin_permission('manage_forum') THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(row_obj ORDER BY created_at DESC)
    FROM (
      SELECT
        fq.created_at,
        jsonb_build_object(
          'id', fq.id,
          'student_id', fq.student_id,
          'grade_level', fq.grade_level,
          'question_text', fq.question_text,
          'question_image_url', fq.question_image_url,
          'status', fq.status,
          'is_public', fq.is_public,
          'reply_text', fq.reply_text,
          'reply_voice_url', fq.reply_voice_url,
          'created_at', fq.created_at,
          'student_name', COALESCE(p.full_name, 'طالب بالمنصة'),
          'student_phone', p.phone
        ) AS row_obj
      FROM public.forum_questions fq
      LEFT JOIN public.profiles p ON p.id = fq.student_id
      ORDER BY fq.created_at DESC
      LIMIT 150
    ) sub
  ), '[]'::jsonb);
END;
$$;

DROP FUNCTION IF EXISTS public.record_user_login_session(TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.claim_student_active_session(
  p_device_type TEXT DEFAULT 'Mobile',
  p_device_name TEXT DEFAULT 'Unknown Device',
  p_os_name TEXT DEFAULT 'Unknown OS',
  p_browser_name TEXT DEFAULT 'Browser',
  p_client_device_id TEXT DEFAULT NULL,
  p_revoke_reason TEXT DEFAULT 'replaced_by_new_login'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_role public.user_role;
  v_deleted_at TIMESTAMPTZ;
  v_review_status TEXT;
  v_jwt_sid_raw TEXT;
  v_session_id UUID := NULL;
  v_existing_id UUID;
  v_device_type TEXT := COALESCE(NULLIF(BTRIM(p_device_type), ''), 'Mobile');
  v_device_name TEXT := COALESCE(NULLIF(BTRIM(p_device_name), ''), 'Unknown Device');
  v_os_name TEXT := COALESCE(NULLIF(BTRIM(p_os_name), ''), 'Unknown OS');
  v_browser_name TEXT := COALESCE(NULLIF(BTRIM(p_browser_name), ''), 'Browser');
  v_client_device_id TEXT := NULLIF(LEFT(BTRIM(COALESCE(p_client_device_id, '')), 120), '');
  v_clean_reason TEXT := CASE WHEN p_revoke_reason = 'password_change' THEN 'password_change' ELSE 'replaced_by_new_login' END;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  SELECT p.role, p.deleted_at, p.review_status
  INTO v_role, v_deleted_at, v_review_status
  FROM public.profiles p
  WHERE p.id = v_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_deleted_at IS NOT NULL OR v_review_status = 'suspended' THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  v_jwt_sid_raw := NULLIF(BTRIM(COALESCE(auth.jwt()->>'session_id', '')), '');
  IF v_jwt_sid_raw IS NOT NULL THEN
    BEGIN
      v_session_id := v_jwt_sid_raw::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      v_session_id := NULL;
    END;
  END IF;

  IF v_role = 'student' AND v_session_id IS NULL THEN
    RAISE EXCEPTION 'SESSION_ID_MISSING: تعذر التحقق من معرّف الجلسة';
  END IF;

  IF v_role = 'student' THEN
    UPDATE public.profiles
    SET active_session_id = v_session_id,
        active_session_started_at = NOW()
    WHERE id = v_user_id;

    UPDATE public.login_sessions
    SET is_active = false,
        revoked_at = NOW(),
        revoked_reason = v_clean_reason
    WHERE user_id = v_user_id
      AND is_active = true
      AND auth_session_id IS DISTINCT FROM v_session_id;

    BEGIN
      DELETE FROM auth.refresh_tokens
      WHERE user_id = v_user_id::text
        AND (session_id IS NULL OR session_id <> v_session_id);
    EXCEPTION WHEN undefined_table OR undefined_column THEN NULL;
    END;

    BEGIN
      DELETE FROM auth.sessions
      WHERE user_id = v_user_id
        AND id <> v_session_id;
    EXCEPTION WHEN undefined_table THEN NULL;
    END;
  END IF;

  IF v_client_device_id IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.login_sessions
    WHERE user_id = v_user_id
      AND client_device_id = v_client_device_id
    ORDER BY last_active_at DESC
    LIMIT 1;
  ELSE
    SELECT id INTO v_existing_id
    FROM public.login_sessions
    WHERE user_id = v_user_id
      AND client_device_id IS NULL
      AND device_name = v_device_name
      AND browser_name = v_browser_name
      AND os_name = v_os_name
    ORDER BY last_active_at DESC
    LIMIT 1;
  END IF;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.login_sessions
    SET last_active_at = NOW(),
        device_type = v_device_type,
        device_name = v_device_name,
        os_name = v_os_name,
        browser_name = v_browser_name,
        auth_session_id = v_session_id,
        is_active = true,
        revoked_at = NULL,
        revoked_reason = NULL
    WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.login_sessions (
      user_id, device_type, device_name, os_name, browser_name,
      client_device_id, auth_session_id, is_active, last_active_at
    )
    VALUES (
      v_user_id, v_device_type, v_device_name, v_os_name, v_browser_name,
      v_client_device_id, v_session_id, true, NOW()
    )
    RETURNING id INTO v_existing_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_existing_id,
    'auth_session_id', v_session_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_user_login_session(
  p_device_type TEXT DEFAULT 'Mobile',
  p_device_name TEXT DEFAULT 'Unknown Device',
  p_os_name TEXT DEFAULT 'Unknown OS',
  p_browser_name TEXT DEFAULT 'Browser',
  p_client_device_id TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public.claim_student_active_session(
    p_device_type, p_device_name, p_os_name, p_browser_name, p_client_device_id, 'replaced_by_new_login'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_user_logout_event()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_jwt_sid_raw TEXT;
  v_jwt_sid UUID := NULL;
  v_latest RECORD;
  v_found BOOLEAN := false;
  v_cairo_today DATE := (NOW() AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
  IF v_user_id IS NULL THEN RETURN; END IF;

  v_jwt_sid_raw := NULLIF(BTRIM(COALESCE(auth.jwt()->>'session_id', '')), '');
  IF v_jwt_sid_raw IS NOT NULL THEN
    BEGIN
      v_jwt_sid := v_jwt_sid_raw::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      v_jwt_sid := NULL;
    END;
  END IF;

  IF v_jwt_sid IS NOT NULL THEN
    SELECT id, last_logout_at, last_active_at, logout_count_today, logout_count_week, is_active
    INTO v_latest
    FROM public.login_sessions
    WHERE user_id = v_user_id AND auth_session_id = v_jwt_sid
    ORDER BY last_active_at DESC
    LIMIT 1;
    v_found := FOUND;
  END IF;

  IF NOT v_found THEN
    SELECT id, last_logout_at, last_active_at, logout_count_today, logout_count_week, is_active
    INTO v_latest
    FROM public.login_sessions
    WHERE user_id = v_user_id
    ORDER BY last_active_at DESC
    LIMIT 1;
    v_found := FOUND;
  END IF;

  IF v_jwt_sid IS NOT NULL THEN
    UPDATE public.profiles
    SET active_session_id = NULL,
        active_session_started_at = NULL
    WHERE id = v_user_id
      AND role = 'student'
      AND active_session_id = v_jwt_sid;
  END IF;

  IF NOT v_found THEN RETURN; END IF;

  UPDATE public.login_sessions
  SET logout_count_today = CASE
        WHEN v_latest.last_logout_at IS NOT NULL
         AND (v_latest.last_logout_at AT TIME ZONE 'Africa/Cairo')::date = v_cairo_today
          THEN v_latest.logout_count_today + 1
        ELSE 1
      END,
      logout_count_week = CASE
        WHEN v_latest.last_logout_at IS NOT NULL
         AND v_latest.last_logout_at >= (NOW() - INTERVAL '7 days')
          THEN v_latest.logout_count_week + 1
        ELSE 1
      END,
      is_active = false,
      revoked_at = CASE WHEN v_latest.is_active THEN NOW() ELSE revoked_at END,
      revoked_reason = CASE WHEN v_latest.is_active THEN 'logout' ELSE revoked_reason END,
      last_logout_at = NOW(),
      last_active_at = NOW()
  WHERE id = v_latest.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_login_session(
  p_device_type TEXT,
  p_device_name TEXT,
  p_os_name TEXT,
  p_browser_name TEXT
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.record_user_login_session(p_device_type, p_device_name, p_os_name, p_browser_name, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_user_logout()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.record_user_logout_event();
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_courses_catalog()
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', cs.id,
      'title', cs.title,
      'description', cs.description,
      'thumbnail_url', cs.thumbnail_url,
      'price', cs.price,
      'grade_level', cs.grade_level,
      'education_type', cs.education_type,
      'is_bundle', cs.is_bundle,
      'is_free', (COALESCE(cs.is_free, false) OR COALESCE(cs.price, 0) <= 0),
      'is_suggested', cs.is_suggested,
      'created_at', cs.created_at,
      'lectures_count', cs.lectures_count
    ) ORDER BY cs.created_at DESC, cs.id ASC
  ), '[]'::jsonb)
  FROM (
    SELECT
      c.id,
      c.title,
      c.description,
      c.thumbnail_url,
      c.price,
      c.grade_level,
      c.education_type,
      c.is_bundle,
      c.is_free,
      c.is_suggested,
      c.created_at,
      COUNT(DISTINCT l.id)::INT AS lectures_count
    FROM public.courses c
    LEFT JOIN public.course_modules_map cmm ON cmm.course_id = c.id
    LEFT JOIN public.modules m ON m.id = cmm.module_id AND m.deleted_at IS NULL
    LEFT JOIN public.lessons l
      ON l.module_id = m.id
      AND l.deleted_at IS NULL
      AND (l.publish_at IS NULL OR l.publish_at <= NOW())
    WHERE c.is_published = true AND c.deleted_at IS NULL
    GROUP BY c.id
  ) cs;
$$;

CREATE OR REPLACE FUNCTION public.get_student_courses_catalog()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
BEGIN
  RETURN COALESCE((
    WITH active_enrollments AS (
      SELECT ce.course_id, ce.status, ce.is_temporary_activation
      FROM public.course_enrollments ce
      WHERE v_student_id IS NOT NULL
        AND public.is_active_user(v_student_id)
        AND ce.student_id = v_student_id
        AND ce.status IN ('active', 'temp_active')
        AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
        AND (ce.payment_receipt_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM public.payment_receipts pr WHERE pr.id = ce.payment_receipt_id AND pr.status = 'rejected'
        ))
    ),
    course_stats AS (
      SELECT
        c.id, c.title, c.description, c.thumbnail_url, c.price, c.grade_level, c.education_type,
        c.is_bundle, c.is_free, c.is_suggested, c.created_at,
        COUNT(DISTINCT l.id)::INT AS lectures_count,
        COUNT(DISTINCT lc.lesson_id)::INT AS completed_count,
        EXISTS (SELECT 1 FROM active_enrollments ae WHERE ae.course_id = c.id) AS has_direct,
        EXISTS (
          SELECT 1 FROM active_enrollments ae
          WHERE ae.course_id = c.id AND ae.status = 'active' AND ae.is_temporary_activation = false
        ) AS has_perm_direct,
        EXISTS (
          SELECT 1 FROM active_enrollments ae
          JOIN public.courses cb ON cb.id = ae.course_id AND cb.id <> c.id AND cb.is_bundle = true AND cb.is_published = true AND cb.deleted_at IS NULL
          WHERE EXISTS (SELECT 1 FROM public.course_modules_map cmm_h WHERE cmm_h.course_id = c.id)
            AND NOT EXISTS (
              SELECT 1 FROM public.course_modules_map cmm_s
              WHERE cmm_s.course_id = c.id
                AND NOT EXISTS (SELECT 1 FROM public.course_modules_map cmm_b WHERE cmm_b.course_id = cb.id AND cmm_b.module_id = cmm_s.module_id)
            )
        ) AS covered_by_bundle,
        EXISTS (
          SELECT 1 FROM active_enrollments ae
          JOIN public.courses cb ON cb.id = ae.course_id AND cb.id <> c.id AND cb.is_bundle = true AND cb.is_published = true AND cb.deleted_at IS NULL
          WHERE ae.status = 'active' AND ae.is_temporary_activation = false
            AND EXISTS (SELECT 1 FROM public.course_modules_map cmm_h WHERE cmm_h.course_id = c.id)
            AND NOT EXISTS (
              SELECT 1 FROM public.course_modules_map cmm_s
              WHERE cmm_s.course_id = c.id
                AND NOT EXISTS (SELECT 1 FROM public.course_modules_map cmm_b WHERE cmm_b.course_id = cb.id AND cmm_b.module_id = cmm_s.module_id)
            )
        ) AS has_perm_bundle
      FROM public.courses c
      LEFT JOIN public.course_modules_map cmm ON cmm.course_id = c.id
      LEFT JOIN public.modules m ON m.id = cmm.module_id AND m.deleted_at IS NULL
      LEFT JOIN public.lessons l ON l.module_id = m.id AND l.deleted_at IS NULL
      LEFT JOIN public.lesson_completions lc ON lc.lesson_id = l.id AND v_student_id IS NOT NULL AND lc.student_id = v_student_id AND lc.is_completed = true
      WHERE c.is_published = true AND c.deleted_at IS NULL
      GROUP BY c.id
    )
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', cs.id, 'title', cs.title, 'description', cs.description, 'thumbnail_url', cs.thumbnail_url,
        'price', cs.price, 'grade_level', cs.grade_level, 'education_type', cs.education_type,
        'is_bundle', cs.is_bundle, 'is_free', (COALESCE(cs.is_free, false) OR COALESCE(cs.price, 0) <= 0), 'is_suggested', cs.is_suggested, 'created_at', cs.created_at,
        'lectures_count', cs.lectures_count,
        'is_enrolled', (cs.has_direct OR cs.covered_by_bundle),
        'hidden_in_my_courses', (NOT cs.is_bundle AND cs.covered_by_bundle),
        'is_temporary', ((cs.has_direct OR cs.covered_by_bundle) AND NOT cs.has_perm_direct AND NOT cs.has_perm_bundle),
        'progress', CASE
          WHEN cs.lectures_count > 0 AND (cs.has_direct OR cs.covered_by_bundle)
            THEN LEAST(100, ROUND((cs.completed_count::NUMERIC / cs.lectures_count) * 100)::INT)
          ELSE 0
        END
      ) ORDER BY cs.created_at DESC, cs.id ASC
    )
    FROM course_stats cs
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.enroll_free_course(p_course_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_course RECORD;
BEGIN
  PERFORM public.assert_active_student_session();

  SELECT id, title, is_free, price, validity_days
  INTO v_course
  FROM public.courses
  WHERE id = p_course_id AND is_published = true AND deleted_at IS NULL;

  IF NOT FOUND THEN RAISE EXCEPTION 'COURSE_NOT_FOUND'; END IF;
  IF NOT (COALESCE(v_course.is_free, false) = true OR COALESCE(v_course.price, 0) <= 0) THEN
    RAISE EXCEPTION 'COURSE_NOT_FREE: هذا الكورس مدفوع ويتطلب كود تفعيل أو إيصال دفع';
  END IF;

  INSERT INTO public.course_enrollments (
    student_id, course_id, enrollment_method, status, is_temporary_activation, enrolled_at, expires_at
  )
  VALUES (
    v_student_id,
    p_course_id,
    'free'::public.payment_method,
    'active'::public.enrollment_status,
    false,
    NOW(),
    NOW() + (COALESCE(v_course.validity_days, 365) * INTERVAL '1 day')
  )
  ON CONFLICT (student_id, course_id) DO UPDATE
  SET status = 'active'::public.enrollment_status,
      is_temporary_activation = false,
      expires_at = GREATEST(COALESCE(public.course_enrollments.expires_at, NOW()), NOW() + (COALESCE(v_course.validity_days, 365) * INTERVAL '1 day'))
  WHERE public.course_enrollments.status <> 'active'
     OR (public.course_enrollments.expires_at IS NOT NULL AND public.course_enrollments.expires_at <= NOW());

  RETURN jsonb_build_object('enrolled', true, 'course_id', p_course_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_student_account_bundle()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id UUID := auth.uid();
  v_dash JSONB;
  v_invoices JSONB;
  v_sessions JSONB;
  v_attempts JSONB;
  v_mistakes JSONB;
  v_watch JSONB;
  v_locked_quiz_count INT := 0;
  v_locked_hw_count INT := 0;
  v_locked_comp_count INT := 0;
BEGIN
  PERFORM public.assert_active_student_session();

  v_dash := public.get_student_dashboard_data();
  v_mistakes := public.get_student_mistakes_bank();

  SELECT
    COUNT(*) FILTER (WHERE smb.source_type = 'quiz' AND NOT public.can_student_reveal_exam_answers(v_student_id, smb.exam_id))::INT,
    COUNT(*) FILTER (WHERE smb.source_type = 'homework' AND NOT public.can_student_reveal_exam_answers(v_student_id, smb.exam_id))::INT,
    COUNT(*) FILTER (WHERE smb.source_type = 'comprehensive' AND NOT public.can_student_reveal_exam_answers(v_student_id, smb.exam_id))::INT
  INTO v_locked_quiz_count, v_locked_hw_count, v_locked_comp_count
  FROM public.student_mistakes_bank smb
  JOIN public.exam_questions eq ON eq.id = smb.question_id AND eq.deleted_at IS NULL
  WHERE smb.student_id = v_student_id;

  SELECT COALESCE(jsonb_agg(inv_row ORDER BY inv_row.created_at DESC), '[]'::jsonb)
  INTO v_invoices
  FROM (
    SELECT
      si.id,
      si.amount,
      si.payment_method::text AS payment_method,
      si.reference_number,
      si.status::text AS status,
      si.created_at,
      c.title AS course_title
    FROM public.student_invoices si
    LEFT JOIN public.courses c ON c.id = si.course_id
    WHERE si.student_id = v_student_id
    UNION ALL
    SELECT
      pr.id,
      pr.amount,
      pr.payment_method::text AS payment_method,
      pr.reference_number,
      pr.status::text AS status,
      pr.created_at,
      c.title AS course_title
    FROM public.payment_receipts pr
    LEFT JOIN public.courses c ON c.id = pr.course_id
    WHERE pr.student_id = v_student_id
      AND pr.status = 'pending_review'
  ) inv_row;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', ls.id, 'device_type', ls.device_type, 'device_name', ls.device_name,
      'os_name', ls.os_name, 'browser_name', ls.browser_name,
      'logout_count_today', CASE
        WHEN ls.last_logout_at IS NOT NULL AND (ls.last_logout_at AT TIME ZONE 'Africa/Cairo')::date = (NOW() AT TIME ZONE 'Africa/Cairo')::date THEN ls.logout_count_today
        WHEN ls.last_logout_at IS NULL AND (ls.last_active_at AT TIME ZONE 'Africa/Cairo')::date = (NOW() AT TIME ZONE 'Africa/Cairo')::date THEN ls.logout_count_today
        ELSE 0
      END,
      'logout_count_week', CASE
        WHEN COALESCE(ls.last_logout_at, ls.last_active_at) >= (NOW() - INTERVAL '7 days') THEN ls.logout_count_week
        ELSE 0
      END,
      'is_active', COALESCE(ls.is_active, false),
      'revoked_at', ls.revoked_at,
      'revoked_reason', ls.revoked_reason,
      'client_device_id', ls.client_device_id,
      'last_active_at', ls.last_active_at, 'created_at', ls.created_at
    ) ORDER BY ls.is_active DESC, ls.last_active_at DESC
  ), '[]'::jsonb)
  INTO v_sessions
  FROM public.login_sessions ls
  WHERE ls.user_id = v_student_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', ea.id, 'exam_id', ea.exam_id,
      'score', CASE WHEN score_vis.can_view THEN ea.score ELSE NULL END,
      'score_percentage', CASE WHEN score_vis.can_view THEN ea.score_percentage ELSE NULL END,
      'score_hidden', NOT score_vis.can_view,
      'can_reveal_answers', public.can_student_reveal_exam_answers(v_student_id, ea.exam_id),
      'total_questions', ea.total_questions, 'solved_questions', ea.solved_questions,
      'correct_answers_count', CASE WHEN score_vis.can_view THEN ea.correct_answers_count ELSE NULL END,
      'total_points', COALESCE((
        SELECT SUM(eq.points)
        FROM public.exam_questions eq
        WHERE eq.exam_id = ea.exam_id
          AND eq.deleted_at IS NULL
          AND (cardinality(ea.assigned_question_ids) = 0 OR eq.id = ANY(ea.assigned_question_ids))
      ), ea.total_questions),
      'started_at', ea.started_at,
      'submitted_at', ea.submitted_at,
      'passed', CASE WHEN score_vis.can_view THEN ea.passed ELSE NULL END,
      'grading_status', ea.grading_status, 'graded_at', ea.graded_at,
      'exams', jsonb_build_object('id', e.id, 'title', e.title, 'exam_type', e.exam_type, 'reward_text', e.reward_text)
    ) ORDER BY ea.submitted_at DESC
  ), '[]'::jsonb)
  INTO v_attempts
  FROM public.exam_attempts ea
  LEFT JOIN public.exams e ON e.id = ea.exam_id
  CROSS JOIN LATERAL (
    SELECT public.can_student_view_exam_score(ea.exam_id, ea.grading_status) AS can_view
  ) score_vis
  WHERE ea.student_id = v_student_id
    AND ea.status IN ('submitted', 'expired_submitted');

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', lc.id, 'watched_duration_seconds', lc.watched_duration_seconds, 'completed_at', lc.completed_at,
      'lessons', jsonb_build_object('title', l.title),
      'courses', jsonb_build_object('title', c.title)
    ) ORDER BY lc.completed_at DESC
  ), '[]'::jsonb)
  INTO v_watch
  FROM public.lesson_completions lc
  LEFT JOIN public.lessons l ON l.id = lc.lesson_id
  LEFT JOIN public.courses c ON c.id = lc.course_id
  WHERE lc.student_id = v_student_id;

  RETURN jsonb_build_object(
    'dashboard', v_dash,
    'invoices', v_invoices,
    'sessions', v_sessions,
    'exam_attempts', v_attempts,
    'mistakes', v_mistakes,
    'locked_quiz_mistakes_count', v_locked_quiz_count,
    'locked_homework_mistakes_count', v_locked_hw_count,
    'locked_comprehensive_mistakes_count', v_locked_comp_count,
    'watch_history', v_watch
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role public.user_role;
  v_perms JSONB;
  v_is_full BOOLEAN;
  v_students BIGINT := NULL;
  v_receipts BIGINT := NULL;
  v_forum BIGINT := NULL;
  v_courses BIGINT := NULL;
  v_pending_essays BIGINT := NULL;
  v_pending_by_exam JSONB := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT role, COALESCE(permissions, '{}'::jsonb)
  INTO v_role, v_perms
  FROM public.profiles
  WHERE id = v_uid AND deleted_at IS NULL AND review_status <> 'suspended';

  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'admin', 'assistant') THEN
    RAISE EXCEPTION 'FORBIDDEN_STAFF_ONLY';
  END IF;

  v_is_full := v_role IN ('super_admin', 'admin');

  IF v_is_full OR COALESCE((v_perms->>'manage_students')::boolean, false) THEN
    SELECT COUNT(*) INTO v_students FROM public.profiles WHERE role = 'student' AND deleted_at IS NULL;
  END IF;

  IF v_is_full OR COALESCE((v_perms->>'manage_payments')::boolean, false) THEN
    SELECT COUNT(*) INTO v_receipts FROM public.payment_receipts WHERE status = 'pending_review';
  END IF;

  IF v_is_full OR COALESCE((v_perms->>'manage_forum')::boolean, false) THEN
    SELECT COUNT(*) INTO v_forum FROM public.forum_questions WHERE status = 'pending';
  END IF;

  IF v_is_full OR COALESCE((v_perms->>'manage_courses')::boolean, false) THEN
    SELECT COUNT(*) INTO v_courses FROM public.courses WHERE deleted_at IS NULL;
  END IF;

  IF v_is_full OR COALESCE((v_perms->>'manage_exams')::boolean, false) THEN
    SELECT COUNT(*) INTO v_pending_essays
    FROM public.exam_attempts ea
    JOIN public.exams e ON e.id = ea.exam_id AND e.deleted_at IS NULL
    WHERE ea.grading_status = 'pending_review'
      AND ea.status IN ('submitted', 'expired_submitted');

    SELECT COALESCE(jsonb_object_agg(exam_id::text, cnt), '{}'::jsonb)
    INTO v_pending_by_exam
    FROM (
      SELECT ea.exam_id, COUNT(*)::INT AS cnt
      FROM public.exam_attempts ea
      JOIN public.exams e ON e.id = ea.exam_id AND e.deleted_at IS NULL
      WHERE ea.grading_status = 'pending_review'
        AND ea.status IN ('submitted', 'expired_submitted')
      GROUP BY ea.exam_id
    ) t;
  END IF;

  RETURN jsonb_build_object(
    'total_students', v_students,
    'pending_receipts', v_receipts,
    'unanswered_forum', v_forum,
    'total_courses', v_courses,
    'pending_essay_gradings', v_pending_essays,
    'pending_essays_by_exam', v_pending_by_exam
  );
END;
$$;

DROP FUNCTION IF EXISTS public.get_admin_audit_logs_and_trash(INT, INT);
DROP FUNCTION IF EXISTS public.get_admin_audit_logs_and_trash(INT, INT, BOOLEAN);
CREATE OR REPLACE FUNCTION public.get_admin_audit_logs_and_trash(
  p_page INT DEFAULT 1,
  p_page_size INT DEFAULT 20,
  p_include_trash BOOLEAN DEFAULT true,
  p_category TEXT DEFAULT NULL,
  p_search TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_page INT := GREATEST(1, COALESCE(p_page, 1));
  v_size INT := LEAST(100, GREATEST(1, COALESCE(p_page_size, 20)));
  v_offset INT := (v_page - 1) * v_size;
  v_cat TEXT := NULLIF(BTRIM(COALESCE(p_category, '')), '');
  v_search TEXT := NULLIF(BTRIM(COALESCE(p_search, '')), '');
  v_total_logs BIGINT := 0;
  v_logs JSONB := '[]'::jsonb;
  v_trash JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_SUPER_ADMIN_ONLY';
  END IF;

  WITH filtered AS (
    SELECT al.*, COALESCE(ap.full_name, 'النظام') AS actor_name, ap.phone AS actor_phone, ap.role AS actor_role
    FROM public.audit_logs al
    LEFT JOIN public.profiles ap ON ap.id = al.actor_id
    WHERE (
      v_cat IS NULL OR v_cat = 'all'
      OR (v_cat = 'courses' AND (al.action_type LIKE 'COURSE_%' OR al.action_type LIKE 'MODULES_%' OR al.action_type LIKE 'LESSONS_%' OR al.action_type LIKE 'LESSON_ITEMS_%' OR al.action_type LIKE 'MANUAL_LESSON_UNLOCK_%'))
      OR (v_cat = 'exams' AND (al.action_type LIKE 'EXAMS_%' OR al.action_type LIKE 'REGRADE_%' OR al.action_type LIKE 'ESSAY_ATTEMPT_%'))
      OR (v_cat = 'payments' AND (al.action_type LIKE 'PAYMENT_%' OR al.action_type LIKE 'ACTIVATION_CODES_%' OR al.action_type LIKE 'ADMIN_ENROLLMENT_%'))
      OR (v_cat = 'staff' AND (al.action_type LIKE 'STAFF_%' OR al.action_type LIKE 'PROFILE_%' OR al.action_type LIKE 'STUDENT_%'))
      OR (v_cat = 'settings' AND (al.action_type LIKE 'PLATFORM_SETTINGS_%' OR al.action_type LIKE 'NOTIFICATIONS_%' OR al.action_type = 'DIRECT_STUDENT_NOTIFICATION_SENT'))
    )
    AND (
      v_search IS NULL
      OR al.action_type ILIKE '%' || v_search || '%'
      OR COALESCE(ap.full_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ap.phone, '') ILIKE '%' || v_search || '%'
      OR COALESCE(al.details::text, '') ILIKE '%' || v_search || '%'
    )
  )
  SELECT COUNT(*) INTO v_total_logs FROM filtered;

  WITH filtered AS (
    SELECT al.*, COALESCE(ap.full_name, 'النظام') AS actor_name, ap.phone AS actor_phone, ap.role AS actor_role
    FROM public.audit_logs al
    LEFT JOIN public.profiles ap ON ap.id = al.actor_id
    WHERE (
      v_cat IS NULL OR v_cat = 'all'
      OR (v_cat = 'courses' AND (al.action_type LIKE 'COURSE_%' OR al.action_type LIKE 'MODULES_%' OR al.action_type LIKE 'LESSONS_%' OR al.action_type LIKE 'LESSON_ITEMS_%' OR al.action_type LIKE 'MANUAL_LESSON_UNLOCK_%'))
      OR (v_cat = 'exams' AND (al.action_type LIKE 'EXAMS_%' OR al.action_type LIKE 'REGRADE_%' OR al.action_type LIKE 'ESSAY_ATTEMPT_%'))
      OR (v_cat = 'payments' AND (al.action_type LIKE 'PAYMENT_%' OR al.action_type LIKE 'ACTIVATION_CODES_%' OR al.action_type LIKE 'ADMIN_ENROLLMENT_%'))
      OR (v_cat = 'staff' AND (al.action_type LIKE 'STAFF_%' OR al.action_type LIKE 'PROFILE_%' OR al.action_type LIKE 'STUDENT_%'))
      OR (v_cat = 'settings' AND (al.action_type LIKE 'PLATFORM_SETTINGS_%' OR al.action_type LIKE 'NOTIFICATIONS_%' OR al.action_type = 'DIRECT_STUDENT_NOTIFICATION_SENT'))
    )
    AND (
      v_search IS NULL
      OR al.action_type ILIKE '%' || v_search || '%'
      OR COALESCE(ap.full_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(ap.phone, '') ILIKE '%' || v_search || '%'
      OR COALESCE(al.details::text, '') ILIKE '%' || v_search || '%'
    )
    ORDER BY al.created_at DESC
    LIMIT v_size OFFSET v_offset
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', f.id,
      'actor_id', f.actor_id,
      'actor_name', f.actor_name,
      'actor_phone', f.actor_phone,
      'actor_role', f.actor_role,
      'action_type', f.action_type,
      'target_id', f.target_id,
      'details', f.details,
      'created_at', f.created_at
    ) ORDER BY f.created_at DESC
  ), '[]'::jsonb)
  INTO v_logs FROM filtered f;

  IF COALESCE(p_include_trash, true) THEN
    SELECT COALESCE(jsonb_agg(trash_obj ORDER BY deleted_at DESC), '[]'::jsonb)
    INTO v_trash
    FROM (
      (SELECT id, 'course'::text AS type, title, deleted_at FROM public.courses WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 50)
      UNION ALL
      (SELECT id, 'module'::text AS type, title, deleted_at FROM public.modules WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 50)
      UNION ALL
      (SELECT id, 'lesson'::text AS type, title, deleted_at FROM public.lessons WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 50)
      UNION ALL
      (SELECT id, 'exam'::text AS type, title, deleted_at FROM public.exams WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 50)
      UNION ALL
      (SELECT id, 'student'::text AS type, full_name AS title, deleted_at FROM public.profiles WHERE role = 'student' AND deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 50)
    ) t
    CROSS JOIN LATERAL (
      SELECT jsonb_build_object('id', t.id, 'type', t.type, 'title', t.title, 'deleted_at', t.deleted_at) AS trash_obj
    ) mapped;
  END IF;

  RETURN jsonb_build_object(
    'logs', v_logs,
    'total_logs', v_total_logs,
    'trash_items', v_trash
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_old_audit_logs(p_retention_days INT DEFAULT 90)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_days INT := GREATEST(30, LEAST(3650, COALESCE(p_retention_days, 90)));
  v_deleted INT := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_SUPER_ADMIN_ONLY';
  END IF;
  DELETE FROM public.audit_logs WHERE created_at < NOW() - (v_days * INTERVAL '1 day');
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_student_full_report(p_student_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_can_manage_payments BOOLEAN := false;
  v_student JSONB;
  v_courses JSONB := '[]'::jsonb;
  v_daily_watch JSONB := '[]'::jsonb;
  v_watch_history JSONB := '[]'::jsonb;
  v_exam_attempts JSONB := '[]'::jsonb;
  v_pending_assessments JSONB := '[]'::jsonb;
  v_mistakes_by_exam JSONB := '[]'::jsonb;
  v_payments JSONB;
  v_sessions JSONB := '[]'::jsonb;
  v_forum JSONB := '[]'::jsonb;
  v_manual_unlocks JSONB := '[]'::jsonb;
  v_available_courses JSONB := '[]'::jsonb;
  v_unlockable_tree JSONB := '[]'::jsonb;
  v_active_courses_count INT := 0;
  v_total_enrollments_count INT := 0;
  v_total_enrolled_lessons INT := 0;
  v_completed_enrolled_lessons INT := 0;
  v_total_watch_seconds BIGINT := 0;
  v_watch_7d_seconds BIGINT := 0;
  v_quizzes_attempted INT := 0;
  v_quizzes_passed INT := 0;
  v_quizzes_avg NUMERIC := 0;
  v_homeworks_attempted INT := 0;
  v_homeworks_passed INT := 0;
  v_homeworks_avg NUMERIC := 0;
  v_pending_quizzes INT := 0;
  v_pending_homeworks INT := 0;
  v_quiz_mistakes INT := 0;
  v_hw_mistakes INT := 0;
  v_devices_count INT := 0;
  v_last_active_at TIMESTAMPTZ := NULL;
  v_logouts_today INT := 0;
  v_logouts_week INT := 0;
  v_forum_total INT := 0;
  v_forum_pending INT := 0;
  v_manual_unlocks_count INT := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('manage_students') THEN
    RAISE EXCEPTION 'FORBIDDEN_MANAGE_STUDENTS_REQUIRED';
  END IF;

  IF p_student_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_STUDENT_ID';
  END IF;

  v_can_manage_payments := public.has_admin_permission('manage_payments');

  SELECT jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'phone', p.phone,
    'parent_phone', p.parent_phone,
    'grade_level', p.grade_level,
    'education_type', p.education_type,
    'governorate', p.governorate,
    'area', p.area,
    'gender', p.gender,
    'review_status', p.review_status,
    'is_verified_by_admin', p.is_verified_by_admin,
    'instant_activation_banned', p.instant_activation_banned,
    'created_at', p.created_at,
    'updated_at', p.updated_at
  )
  INTO v_student
  FROM public.profiles p
  WHERE p.id = p_student_id
    AND p.role = 'student'
    AND p.deleted_at IS NULL;

  IF v_student IS NULL THEN
    RAISE EXCEPTION 'STUDENT_NOT_FOUND';
  END IF;

  SELECT
    COUNT(*)::INT,
    COUNT(*) FILTER (
      WHERE ce.status IN ('active', 'temp_active')
        AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
    )::INT
  INTO v_total_enrollments_count, v_active_courses_count
  FROM public.course_enrollments ce
  JOIN public.courses c ON c.id = ce.course_id AND c.deleted_at IS NULL
  WHERE ce.student_id = p_student_id;

  SELECT
    COUNT(DISTINCT l.id)::INT,
    COUNT(DISTINCT l.id) FILTER (WHERE lc.id IS NOT NULL)::INT
  INTO v_total_enrolled_lessons, v_completed_enrolled_lessons
  FROM public.course_enrollments ce
  JOIN public.courses c ON c.id = ce.course_id AND c.deleted_at IS NULL
  JOIN public.course_modules_map cmm ON cmm.course_id = c.id
  JOIN public.modules m ON m.id = cmm.module_id AND m.deleted_at IS NULL
  JOIN public.lessons l ON l.module_id = m.id AND l.deleted_at IS NULL
  LEFT JOIN public.lesson_completions lc ON lc.lesson_id = l.id AND lc.student_id = p_student_id AND lc.is_completed = true
  WHERE ce.student_id = p_student_id
    AND ce.status IN ('active', 'temp_active')
    AND (ce.expires_at IS NULL OR ce.expires_at > NOW());

  SELECT
    GREATEST(
      COALESCE((SELECT SUM(dwl.watched_seconds)::BIGINT FROM public.daily_watch_logs dwl WHERE dwl.student_id = p_student_id), 0),
      COALESCE((SELECT SUM(lc.watched_duration_seconds)::BIGINT FROM public.lesson_completions lc WHERE lc.student_id = p_student_id), 0)
    ),
    COALESCE((
      SELECT SUM(dwl.watched_seconds)::BIGINT
      FROM public.daily_watch_logs dwl
      WHERE dwl.student_id = p_student_id
        AND dwl.activity_date >= ((NOW() AT TIME ZONE 'Africa/Cairo')::date - INTERVAL '6 days')::date
    ), 0)
  INTO v_total_watch_seconds, v_watch_7d_seconds;

  SELECT COALESCE(jsonb_agg(course_obj ORDER BY course_obj->>'is_active' DESC, course_obj->>'enrolled_at' DESC), '[]'::jsonb)
  INTO v_courses
  FROM (
    SELECT jsonb_build_object(
      'enrollment_id', ce.id,
      'course_id', c.id,
      'title', c.title,
      'grade_level', c.grade_level,
      'education_type', c.education_type,
      'is_bundle', c.is_bundle,
      'is_free', c.is_free,
      'price', c.price,
      'status', ce.status::text,
      'effective_status', CASE
        WHEN ce.status IN ('active', 'temp_active') AND ce.expires_at IS NOT NULL AND ce.expires_at <= NOW() THEN 'expired'
        ELSE ce.status::text
      END,
      'is_active', (ce.status IN ('active', 'temp_active') AND (ce.expires_at IS NULL OR ce.expires_at > NOW())),
      'enrollment_method', ce.enrollment_method::text,
      'is_temporary_activation', ce.is_temporary_activation,
      'enrolled_at', ce.enrolled_at,
      'expires_at', ce.expires_at,
      'total_lessons', COALESCE(lesson_stats.total_lessons, 0),
      'completed_lessons', COALESCE(lesson_stats.completed_lessons, 0),
      'progress_pct', CASE
        WHEN COALESCE(lesson_stats.total_lessons, 0) > 0
        THEN ROUND((COALESCE(lesson_stats.completed_lessons, 0)::NUMERIC / lesson_stats.total_lessons::NUMERIC) * 100)::INT
        ELSE 0
      END,
      'watched_seconds', COALESCE(lesson_stats.watched_seconds, 0),
      'lessons', COALESCE(lesson_stats.lessons_json, '[]'::jsonb)
    ) AS course_obj
    FROM public.course_enrollments ce
    JOIN public.courses c ON c.id = ce.course_id AND c.deleted_at IS NULL
    LEFT JOIN LATERAL (
      SELECT
        COUNT(l.id)::INT AS total_lessons,
        COUNT(l.id) FILTER (WHERE lc.id IS NOT NULL)::INT AS completed_lessons,
        COALESCE(SUM(COALESCE(lc.watched_duration_seconds, 0)), 0)::BIGINT AS watched_seconds,
        jsonb_agg(
          jsonb_build_object(
            'lesson_id', l.id,
            'lesson_title', l.title,
            'module_id', m.id,
            'module_title', m.title,
            'module_sort_order', cmm.sort_order,
            'lesson_sort_order', l.sort_order,
            'is_completed', (lc.id IS NOT NULL),
            'completed_at', lc.completed_at,
            'watched_duration_seconds', COALESCE(lc.watched_duration_seconds, 0),
            'is_manually_unlocked', (mlu.id IS NOT NULL)
          ) ORDER BY cmm.sort_order ASC, l.sort_order ASC
        ) AS lessons_json
      FROM public.course_modules_map cmm
      JOIN public.modules m ON m.id = cmm.module_id AND m.deleted_at IS NULL
      JOIN public.lessons l ON l.module_id = m.id AND l.deleted_at IS NULL
      LEFT JOIN public.lesson_completions lc ON lc.lesson_id = l.id AND lc.student_id = p_student_id AND lc.is_completed = true
      LEFT JOIN public.manual_lesson_unlocks mlu ON mlu.lesson_id = l.id AND mlu.student_id = p_student_id
      WHERE cmm.course_id = c.id
    ) lesson_stats ON true
    WHERE ce.student_id = p_student_id
  ) c_rows;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'activity_date', d.activity_date,
      'watched_seconds', d.watched_seconds
    ) ORDER BY d.activity_date ASC
  ), '[]'::jsonb)
  INTO v_daily_watch
  FROM (
    SELECT dwl.activity_date, dwl.watched_seconds
    FROM public.daily_watch_logs dwl
    WHERE dwl.student_id = p_student_id
      AND dwl.activity_date >= ((NOW() AT TIME ZONE 'Africa/Cairo')::date - INTERVAL '13 days')::date
    ORDER BY dwl.activity_date DESC
    LIMIT 14
  ) d;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', wh.id,
      'lesson_id', wh.lesson_id,
      'lesson_title', wh.lesson_title,
      'course_title', wh.course_title,
      'watched_duration_seconds', wh.watched_duration_seconds,
      'completed_at', wh.completed_at
    ) ORDER BY wh.completed_at DESC
  ), '[]'::jsonb)
  INTO v_watch_history
  FROM (
    SELECT lc.id, lc.lesson_id, COALESCE(l.title, 'محاضرة') AS lesson_title, COALESCE(c.title, '') AS course_title, lc.watched_duration_seconds, lc.completed_at
    FROM public.lesson_completions lc
    LEFT JOIN public.lessons l ON l.id = lc.lesson_id
    LEFT JOIN public.courses c ON c.id = lc.course_id
    WHERE lc.student_id = p_student_id
    ORDER BY lc.completed_at DESC
    LIMIT 30
  ) wh;

  SELECT
    COUNT(*) FILTER (WHERE e.exam_type = 'quiz')::INT,
    COUNT(*) FILTER (WHERE e.exam_type = 'quiz' AND ea.grading_status = 'graded' AND ea.passed = true)::INT,
    COALESCE(ROUND(AVG(ea.score_percentage) FILTER (WHERE e.exam_type = 'quiz' AND ea.grading_status = 'graded'), 1), 0),
    COUNT(*) FILTER (WHERE e.exam_type = 'homework')::INT,
    COUNT(*) FILTER (WHERE e.exam_type = 'homework' AND ea.grading_status = 'graded' AND ea.passed = true)::INT,
    COALESCE(ROUND(AVG(ea.score_percentage) FILTER (WHERE e.exam_type = 'homework' AND ea.grading_status = 'graded'), 1), 0)
  INTO
    v_quizzes_attempted, v_quizzes_passed, v_quizzes_avg,
    v_homeworks_attempted, v_homeworks_passed, v_homeworks_avg
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  WHERE ea.student_id = p_student_id
    AND ea.status IN ('submitted', 'expired_submitted');

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', att.id,
      'exam_id', att.exam_id,
      'exam_title', att.exam_title,
      'exam_type', att.exam_type,
      'lesson_id', att.lesson_id,
      'lesson_title', att.lesson_title,
      'module_title', att.module_title,
      'course_id', att.course_id,
      'course_title', att.course_title,
      'course_ids', att.course_ids,
      'status', att.status,
      'grading_status', att.grading_status,
      'graded_at', att.graded_at,
      'score', att.score,
      'total_points', att.total_points,
      'score_percentage', att.score_percentage,
      'pass_percentage', att.pass_percentage,
      'passed', att.passed,
      'total_questions', att.total_questions,
      'solved_questions', att.solved_questions,
      'correct_answers_count', att.correct_answers_count,
      'started_at', att.started_at,
      'submitted_at', att.submitted_at,
      'duration_seconds_taken', att.duration_seconds_taken
    ) ORDER BY COALESCE(att.submitted_at, att.started_at) DESC
  ), '[]'::jsonb)
  INTO v_exam_attempts
  FROM (
    SELECT
      ea.id,
      ea.exam_id,
      COALESCE(e.title, 'اختبار') AS exam_title,
      COALESCE(e.exam_type::text, 'quiz') AS exam_type,
      e.lesson_id,
      COALESCE(l.title, CASE WHEN e.exam_type = 'comprehensive' THEN 'امتحان شامل' ELSE '' END) AS lesson_title,
      COALESCE(m.title, '') AS module_title,
      COALESCE(e.target_course_id, best_course.course_id) AS course_id,
      COALESCE(req_course.title, best_course.course_title, '') AS course_title,
      COALESCE(mapped_courses.course_ids, '[]'::jsonb) AS course_ids,
      ea.status,
      ea.grading_status,
      ea.graded_at,
      ea.score,
      COALESCE((
        SELECT SUM(eq.points)
        FROM public.exam_questions eq
        WHERE eq.exam_id = ea.exam_id
          AND eq.deleted_at IS NULL
          AND (cardinality(ea.assigned_question_ids) = 0 OR eq.id = ANY(ea.assigned_question_ids))
      ), ea.total_questions) AS total_points,
      ea.score_percentage,
      COALESCE(e.pass_percentage, 50) AS pass_percentage,
      ea.passed,
      ea.total_questions,
      ea.solved_questions,
      ea.correct_answers_count,
      ea.started_at,
      ea.submitted_at,
      CASE
        WHEN ea.submitted_at IS NOT NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (ea.submitted_at - ea.started_at))::INT)
        ELSE NULL
      END AS duration_seconds_taken
    FROM public.exam_attempts ea
    JOIN public.exams e ON e.id = ea.exam_id
    LEFT JOIN public.lessons l ON l.id = e.lesson_id
    LEFT JOIN public.modules m ON m.id = l.module_id
    LEFT JOIN public.courses req_course ON req_course.id = e.target_course_id AND req_course.deleted_at IS NULL
    LEFT JOIN LATERAL (
      SELECT c.id AS course_id, c.title AS course_title
      FROM public.course_modules_map cmm
      JOIN public.courses c ON c.id = cmm.course_id AND c.deleted_at IS NULL
      WHERE cmm.module_id = l.module_id
      ORDER BY (
        EXISTS (
          SELECT 1 FROM public.course_enrollments ce2
          WHERE ce2.student_id = p_student_id AND ce2.course_id = c.id
        )
      ) DESC, c.is_bundle ASC, cmm.sort_order ASC
      LIMIT 1
    ) best_course ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(DISTINCT cmm2.course_id) AS course_ids
      FROM public.course_modules_map cmm2
      JOIN public.courses c2 ON c2.id = cmm2.course_id AND c2.deleted_at IS NULL
      WHERE cmm2.module_id = l.module_id
    ) mapped_courses ON true
    WHERE ea.student_id = p_student_id
    ORDER BY COALESCE(ea.submitted_at, ea.started_at) DESC
    LIMIT 200
  ) att;

  WITH pending_unique AS (
    SELECT DISTINCT ON (e.id)
      e.id AS exam_id,
      e.title,
      e.exam_type::text AS exam_type,
      e.pass_percentage,
      e.duration_minutes,
      l.id AS lesson_id,
      l.title AS lesson_title,
      m.title AS module_title,
      c.id AS course_id,
      c.title AS course_title,
      cmm.sort_order AS module_sort_order,
      l.sort_order AS lesson_sort_order,
      COALESCE((
        SELECT jsonb_agg(DISTINCT ce_all.course_id)
        FROM public.course_enrollments ce_all
        JOIN public.course_modules_map cmm_all ON cmm_all.course_id = ce_all.course_id
        WHERE ce_all.student_id = p_student_id
          AND ce_all.status IN ('active', 'temp_active')
          AND (ce_all.expires_at IS NULL OR ce_all.expires_at > NOW())
          AND cmm_all.module_id = m.id
      ), jsonb_build_array(c.id)) AS course_ids
    FROM public.course_enrollments ce
    JOIN public.courses c ON c.id = ce.course_id AND c.deleted_at IS NULL
    JOIN public.course_modules_map cmm ON cmm.course_id = c.id
    JOIN public.modules m ON m.id = cmm.module_id AND m.deleted_at IS NULL
    JOIN public.lessons l ON l.module_id = m.id AND l.deleted_at IS NULL AND (l.publish_at IS NULL OR l.publish_at <= NOW())
    JOIN public.exams e ON e.lesson_id = l.id AND e.deleted_at IS NULL
    WHERE ce.student_id = p_student_id
      AND ce.status IN ('active', 'temp_active')
      AND (ce.expires_at IS NULL OR ce.expires_at > NOW())
      AND NOT EXISTS (
        SELECT 1 FROM public.exam_attempts ea
        WHERE ea.student_id = p_student_id
          AND ea.exam_id = e.id
          AND ea.status IN ('submitted', 'expired_submitted')
      )
    ORDER BY e.id, c.is_bundle ASC, cmm.sort_order ASC, l.sort_order ASC
  )
  SELECT
    COUNT(*) FILTER (WHERE exam_type = 'quiz')::INT,
    COUNT(*) FILTER (WHERE exam_type = 'homework')::INT,
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'exam_id', exam_id,
        'title', title,
        'exam_type', exam_type,
        'pass_percentage', pass_percentage,
        'duration_minutes', duration_minutes,
        'lesson_id', lesson_id,
        'lesson_title', lesson_title,
        'module_title', module_title,
        'course_id', course_id,
        'course_title', course_title,
        'course_ids', course_ids
      ) ORDER BY module_sort_order ASC, lesson_sort_order ASC, title ASC
    ), '[]'::jsonb)
  INTO v_pending_quizzes, v_pending_homeworks, v_pending_assessments
  FROM pending_unique;

  SELECT
    COUNT(*) FILTER (WHERE smb.source_type = 'quiz')::INT,
    COUNT(*) FILTER (WHERE smb.source_type = 'homework')::INT
  INTO v_quiz_mistakes, v_hw_mistakes
  FROM public.student_mistakes_bank smb
  JOIN public.exam_questions eq ON eq.id = smb.question_id AND eq.deleted_at IS NULL
  WHERE smb.student_id = p_student_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'exam_id', mrow.exam_id,
      'exam_title', mrow.exam_title,
      'source_type', mrow.source_type,
      'mistakes_count', mrow.mistakes_count
    ) ORDER BY mrow.mistakes_count DESC, mrow.exam_title ASC
  ), '[]'::jsonb)
  INTO v_mistakes_by_exam
  FROM (
    SELECT
      smb.exam_id,
      COALESCE(e.title, 'اختبار') AS exam_title,
      smb.source_type::text AS source_type,
      COUNT(*)::INT AS mistakes_count
    FROM public.student_mistakes_bank smb
    JOIN public.exam_questions eq ON eq.id = smb.question_id AND eq.deleted_at IS NULL
    LEFT JOIN public.exams e ON e.id = smb.exam_id
    WHERE smb.student_id = p_student_id
    GROUP BY smb.exam_id, e.title, smb.source_type
    ORDER BY COUNT(*) DESC
    LIMIT 25
  ) mrow;

  IF v_can_manage_payments THEN
    v_payments := jsonb_build_object(
      'visible', true,
      'invoices', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', inv.id,
            'course_id', inv.course_id,
            'course_title', inv.course_title,
            'payment_method', inv.payment_method,
            'amount', inv.amount,
            'reference_number', inv.reference_number,
            'status', inv.status,
            'created_at', inv.created_at
          ) ORDER BY inv.created_at DESC
        )
        FROM (
          SELECT si.id, si.course_id, COALESCE(c.title, '') AS course_title, si.payment_method::text AS payment_method, si.amount, si.reference_number, si.status::text AS status, si.created_at
          FROM public.student_invoices si
          LEFT JOIN public.courses c ON c.id = si.course_id
          WHERE si.student_id = p_student_id
          ORDER BY si.created_at DESC
          LIMIT 100
        ) inv
      ), '[]'::jsonb),
      'receipts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', rec.id,
            'course_id', rec.course_id,
            'course_title', rec.course_title,
            'amount', rec.amount,
            'payment_method', rec.payment_method,
            'sender_phone', rec.sender_phone,
            'reference_number', rec.reference_number,
            'has_image', rec.has_image,
            'status', rec.status,
            'reviewed_at', rec.reviewed_at,
            'created_at', rec.created_at
          ) ORDER BY rec.created_at DESC
        )
        FROM (
          SELECT pr.id, pr.course_id, COALESCE(c.title, '') AS course_title, pr.amount, pr.payment_method::text AS payment_method, pr.sender_phone, pr.reference_number, (pr.receipt_image_r2_path IS NOT NULL AND BTRIM(pr.receipt_image_r2_path) <> '') AS has_image, pr.status::text AS status, pr.reviewed_at, pr.created_at
          FROM public.payment_receipts pr
          LEFT JOIN public.courses c ON c.id = pr.course_id
          WHERE pr.student_id = p_student_id
          ORDER BY pr.created_at DESC
          LIMIT 100
        ) rec
      ), '[]'::jsonb),
      'activation_codes', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', ac.id,
            'code', ac.code,
            'course_id', ac.course_id,
            'course_title', ac.course_title,
            'price_amount', ac.price_amount,
            'used_at', ac.used_at
          ) ORDER BY ac.used_at DESC
        )
        FROM (
          SELECT a.id, a.code, a.course_id, COALESCE(c.title, '') AS course_title, a.price_amount, a.used_at
          FROM public.activation_codes a
          LEFT JOIN public.courses c ON c.id = a.course_id
          WHERE a.used_by = p_student_id
          ORDER BY a.used_at DESC NULLS LAST
          LIMIT 100
        ) ac
      ), '[]'::jsonb),
      'code_attempts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', ca.id,
            'attempted_code', ca.attempted_code,
            'succeeded', ca.succeeded,
            'created_at', ca.created_at
          ) ORDER BY ca.created_at DESC
        )
        FROM (
          SELECT cra.id, cra.attempted_code, cra.succeeded, cra.created_at
          FROM public.code_redemption_attempts cra
          WHERE cra.student_id = p_student_id
          ORDER BY cra.created_at DESC
          LIMIT 20
        ) ca
      ), '[]'::jsonb)
    );

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'title', c.title,
        'grade_level', c.grade_level,
        'is_free', c.is_free,
        'price', c.price,
        'validity_days', c.validity_days
      ) ORDER BY c.created_at DESC
    ), '[]'::jsonb)
    INTO v_available_courses
    FROM public.courses c
    WHERE c.deleted_at IS NULL;
  ELSE
    v_payments := jsonb_build_object(
      'visible', false,
      'invoices', '[]'::jsonb,
      'receipts', '[]'::jsonb,
      'activation_codes', '[]'::jsonb,
      'code_attempts', '[]'::jsonb
    );
  END IF;

  WITH normalized_sessions AS (
    SELECT
      ls.id,
      ls.device_type,
      ls.device_name,
      ls.os_name,
      ls.browser_name,
      CASE
        WHEN ls.last_logout_at IS NOT NULL AND (ls.last_logout_at AT TIME ZONE 'Africa/Cairo')::date = (NOW() AT TIME ZONE 'Africa/Cairo')::date THEN ls.logout_count_today
        WHEN ls.last_logout_at IS NULL AND (ls.last_active_at AT TIME ZONE 'Africa/Cairo')::date = (NOW() AT TIME ZONE 'Africa/Cairo')::date THEN ls.logout_count_today
        ELSE 0
      END AS logout_count_today,
      CASE
        WHEN COALESCE(ls.last_logout_at, ls.last_active_at) >= (NOW() - INTERVAL '7 days') THEN ls.logout_count_week
        ELSE 0
      END AS logout_count_week,
      ls.last_logout_at,
      ls.last_active_at,
      ls.created_at,
      COALESCE(ls.is_active, false) AS is_active,
      ls.revoked_at,
      ls.revoked_reason,
      ls.client_device_id
    FROM public.login_sessions ls
    WHERE ls.user_id = p_student_id
  )
  SELECT
    COUNT(*)::INT,
    MAX(last_active_at),
    COALESCE(SUM(logout_count_today), 0)::INT,
    COALESCE(SUM(logout_count_week), 0)::INT,
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', id,
        'device_type', device_type,
        'device_name', device_name,
        'os_name', os_name,
        'browser_name', browser_name,
        'logout_count_today', logout_count_today,
        'logout_count_week', logout_count_week,
        'last_logout_at', last_logout_at,
        'last_active_at', last_active_at,
        'created_at', created_at,
        'is_active', is_active,
        'revoked_at', revoked_at,
        'revoked_reason', revoked_reason,
        'client_device_id', client_device_id
      ) ORDER BY is_active DESC, last_active_at DESC
    ), '[]'::jsonb)
  INTO v_devices_count, v_last_active_at, v_logouts_today, v_logouts_week, v_sessions
  FROM normalized_sessions;

  SELECT
    COUNT(*)::INT,
    COUNT(*) FILTER (WHERE fq.status = 'pending')::INT
  INTO v_forum_total, v_forum_pending
  FROM public.forum_questions fq
  WHERE fq.student_id = p_student_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', frow.id,
      'course_title', frow.course_title,
      'question_text', frow.question_text,
      'has_image', frow.has_image,
      'status', frow.status,
      'is_public', frow.is_public,
      'reply_text', frow.reply_text,
      'replied_at', frow.replied_at,
      'created_at', frow.created_at
    ) ORDER BY frow.created_at DESC
  ), '[]'::jsonb)
  INTO v_forum
  FROM (
    SELECT
      fq.id,
      COALESCE(c.title, '') AS course_title,
      fq.question_text,
      (fq.question_image_url IS NOT NULL AND BTRIM(fq.question_image_url) <> '') AS has_image,
      fq.status,
      fq.is_public,
      fq.reply_text,
      fq.replied_at,
      fq.created_at
    FROM public.forum_questions fq
    LEFT JOIN public.courses c ON c.id = fq.course_id
    WHERE fq.student_id = p_student_id
    ORDER BY fq.created_at DESC
    LIMIT 30
  ) frow;

  SELECT
    COUNT(*)::INT,
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', mlu.id,
        'lesson_id', mlu.lesson_id,
        'lesson_title', COALESCE(l.title, 'محاضرة'),
        'module_title', COALESCE(m.title, ''),
        'course_title', COALESCE(uc.course_title, ''),
        'unlocked_by_name', COALESCE(adm.full_name, 'الإدارة'),
        'reason', mlu.reason,
        'created_at', mlu.created_at
      ) ORDER BY mlu.created_at DESC
    ), '[]'::jsonb)
  INTO v_manual_unlocks_count, v_manual_unlocks
  FROM public.manual_lesson_unlocks mlu
  LEFT JOIN public.lessons l ON l.id = mlu.lesson_id
  LEFT JOIN public.modules m ON m.id = l.module_id
  LEFT JOIN public.profiles adm ON adm.id = mlu.unlocked_by
  LEFT JOIN LATERAL (
    SELECT c.title AS course_title
    FROM public.course_modules_map cmm
    JOIN public.courses c ON c.id = cmm.course_id AND c.deleted_at IS NULL
    WHERE cmm.module_id = l.module_id
    ORDER BY c.is_bundle ASC, cmm.sort_order ASC
    LIMIT 1
  ) uc ON true
  WHERE mlu.student_id = p_student_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'course_id', ct.id,
      'course_title', ct.title,
      'lessons', ct.lessons_json
    ) ORDER BY ct.created_at DESC
  ), '[]'::jsonb)
  INTO v_unlockable_tree
  FROM (
    SELECT
      c.id,
      c.title,
      c.created_at,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'lesson_id', l.id,
            'lesson_title', l.title,
            'module_title', m.title
          ) ORDER BY cmm.sort_order ASC, l.sort_order ASC
        )
        FROM public.course_modules_map cmm
        JOIN public.modules m ON m.id = cmm.module_id AND m.deleted_at IS NULL
        JOIN public.lessons l ON l.module_id = m.id AND l.deleted_at IS NULL
        WHERE cmm.course_id = c.id
      ), '[]'::jsonb) AS lessons_json
    FROM public.courses c
    WHERE c.deleted_at IS NULL
  ) ct
  WHERE jsonb_array_length(ct.lessons_json) > 0;

  RETURN jsonb_build_object(
    'permissions', jsonb_build_object(
      'can_view_payments', v_can_manage_payments,
      'can_manage_enrollments', v_can_manage_payments
    ),
    'student', v_student,
    'summary', jsonb_build_object(
      'active_courses_count', v_active_courses_count,
      'total_enrollments_count', v_total_enrollments_count,
      'completed_lessons_count', v_completed_enrolled_lessons,
      'total_enrolled_lessons_count', v_total_enrolled_lessons,
      'overall_progress_pct', CASE
        WHEN v_total_enrolled_lessons > 0
        THEN ROUND((v_completed_enrolled_lessons::NUMERIC / v_total_enrolled_lessons::NUMERIC) * 100)::INT
        ELSE 0
      END,
      'total_watch_seconds', v_total_watch_seconds,
      'watch_seconds_last_7_days', v_watch_7d_seconds,
      'quizzes_attempted_count', v_quizzes_attempted,
      'quizzes_passed_count', v_quizzes_passed,
      'quizzes_avg_pct', v_quizzes_avg,
      'pending_quizzes_count', v_pending_quizzes,
      'homeworks_attempted_count', v_homeworks_attempted,
      'homeworks_passed_count', v_homeworks_passed,
      'homeworks_avg_pct', v_homeworks_avg,
      'pending_homeworks_count', v_pending_homeworks,
      'unresolved_quiz_mistakes_count', v_quiz_mistakes,
      'unresolved_homework_mistakes_count', v_hw_mistakes,
      'devices_count', v_devices_count,
      'last_active_at', v_last_active_at,
      'logouts_today', v_logouts_today,
      'logouts_week', v_logouts_week,
      'forum_questions_count', v_forum_total,
      'forum_pending_count', v_forum_pending,
      'manual_unlocks_count', v_manual_unlocks_count
    ),
    'courses', v_courses,
    'daily_watch_logs', v_daily_watch,
    'watch_history', v_watch_history,
    'exam_attempts', v_exam_attempts,
    'pending_assessments', v_pending_assessments,
    'mistakes_summary', jsonb_build_object(
      'quiz_count', v_quiz_mistakes,
      'homework_count', v_hw_mistakes,
      'by_exam', v_mistakes_by_exam
    ),
    'payments', v_payments,
    'sessions', v_sessions,
    'forum_questions', v_forum,
    'manual_unlocks', v_manual_unlocks,
    'available_courses', v_available_courses,
    'unlockable_courses_tree', v_unlockable_tree
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_exam_attempt_details(p_attempt_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_attempt RECORD;
  v_exam RECORD;
  v_student RECORD;
  v_items JSONB := '[]'::jsonb;
  v_total_points NUMERIC(7, 2) := 0;
BEGIN
  IF auth.uid() IS NULL OR (NOT public.has_admin_permission('manage_students') AND NOT public.has_admin_permission('manage_exams')) THEN
    RAISE EXCEPTION 'FORBIDDEN_STAFF_ONLY';
  END IF;

  SELECT * INTO v_attempt
  FROM public.exam_attempts
  WHERE id = p_attempt_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;

  SELECT id, title, exam_type, pass_percentage, duration_minutes, unlock_next_while_grading
  INTO v_exam
  FROM public.exams
  WHERE id = v_attempt.exam_id;

  SELECT id, full_name, phone, grade_level
  INTO v_student
  FROM public.profiles
  WHERE id = v_attempt.student_id;

  IF cardinality(v_attempt.assigned_question_ids) > 0 THEN
    SELECT
      COALESCE(SUM(q.points), 0)::NUMERIC(7, 2),
      COALESCE(jsonb_agg(
        jsonb_build_object(
          'question_id', q.id,
          'question_type', COALESCE(q.question_type, 'mcq'),
          'essay_input_mode', COALESCE(q.essay_input_mode, 'both'),
          'image_url', q.image_url,
          'question_text', q.question_text,
          'selected_option', eaa.selected_option,
          'correct_option', q.correct_option,
          'is_correct', COALESCE(eaa.is_correct, false),
          'essay_text', eaa.essay_text,
          'essay_image_r2_paths', to_jsonb(COALESCE(eaa.essay_image_r2_paths, '{}'::text[])),
          'awarded_points', eaa.awarded_points,
          'teacher_feedback', eaa.teacher_feedback,
          'teacher_voice_r2_path', eaa.teacher_voice_r2_path,
          'is_graded', COALESCE(eaa.is_graded, true),
          'model_answer_text', q.model_answer_text,
          'model_answer_image_r2_path', q.model_answer_image_r2_path,
          'points', q.points
        ) ORDER BY u.ord ASC
      ), '[]'::jsonb)
    INTO v_total_points, v_items
    FROM UNNEST(v_attempt.assigned_question_ids) WITH ORDINALITY AS u(q_id, ord)
    JOIN public.exam_questions q ON q.id = u.q_id AND q.deleted_at IS NULL
    LEFT JOIN public.exam_attempt_answers eaa ON eaa.attempt_id = p_attempt_id AND eaa.question_id = q.id;
  ELSE
    SELECT
      COALESCE(SUM(q.points), 0)::NUMERIC(7, 2),
      COALESCE(jsonb_agg(
        jsonb_build_object(
          'question_id', q.id,
          'question_type', COALESCE(q.question_type, 'mcq'),
          'essay_input_mode', COALESCE(q.essay_input_mode, 'both'),
          'image_url', q.image_url,
          'question_text', q.question_text,
          'selected_option', eaa.selected_option,
          'correct_option', q.correct_option,
          'is_correct', COALESCE(eaa.is_correct, false),
          'essay_text', eaa.essay_text,
          'essay_image_r2_paths', to_jsonb(COALESCE(eaa.essay_image_r2_paths, '{}'::text[])),
          'awarded_points', eaa.awarded_points,
          'teacher_feedback', eaa.teacher_feedback,
          'teacher_voice_r2_path', eaa.teacher_voice_r2_path,
          'is_graded', COALESCE(eaa.is_graded, true),
          'model_answer_text', q.model_answer_text,
          'model_answer_image_r2_path', q.model_answer_image_r2_path,
          'points', q.points
        ) ORDER BY q.sort_order ASC, q.created_at ASC
      ), '[]'::jsonb)
    INTO v_total_points, v_items
    FROM public.exam_questions q
    LEFT JOIN public.exam_attempt_answers eaa ON eaa.attempt_id = p_attempt_id AND eaa.question_id = q.id
    WHERE q.exam_id = v_attempt.exam_id
      AND q.deleted_at IS NULL;
  END IF;

  RETURN jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'exam_id', v_attempt.exam_id,
      'student_id', v_attempt.student_id,
      'status', v_attempt.status,
      'grading_status', v_attempt.grading_status,
      'graded_by', v_attempt.graded_by,
      'graded_at', v_attempt.graded_at,
      'claimed_by', v_attempt.claimed_by,
      'claimed_at', v_attempt.claimed_at,
      'score', v_attempt.score,
      'total_points', CASE WHEN v_total_points > 0 THEN v_total_points ELSE v_attempt.total_questions END,
      'score_percentage', v_attempt.score_percentage,
      'passed', v_attempt.passed,
      'total_questions', v_attempt.total_questions,
      'solved_questions', v_attempt.solved_questions,
      'correct_answers_count', v_attempt.correct_answers_count,
      'started_at', v_attempt.started_at,
      'submitted_at', v_attempt.submitted_at
    ),
    'student', jsonb_build_object(
      'id', v_student.id,
      'full_name', COALESCE(v_student.full_name, 'طالب'),
      'phone', COALESCE(v_student.phone, ''),
      'grade_level', COALESCE(v_student.grade_level, '3')
    ),
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'title', COALESCE(v_exam.title, 'اختبار'),
      'exam_type', COALESCE(v_exam.exam_type::text, 'quiz'),
      'pass_percentage', COALESCE(v_exam.pass_percentage, 50),
      'duration_minutes', COALESCE(v_exam.duration_minutes, 30),
      'unlock_next_while_grading', COALESCE(v_exam.unlock_next_while_grading, true)
    ),
    'questions', v_items
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_essay_grading_queue(
  p_status TEXT DEFAULT 'pending_review',
  p_grade_level TEXT DEFAULT NULL,
  p_course_id UUID DEFAULT NULL,
  p_exam_id UUID DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_limit INT DEFAULT 20,
  p_offset INT DEFAULT 0
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_status TEXT := COALESCE(NULLIF(BTRIM(p_status), ''), 'pending_review');
  v_grade TEXT := NULLIF(BTRIM(COALESCE(p_grade_level, '')), '');
  v_search TEXT := NULLIF(BTRIM(COALESCE(p_search, '')), '');
  v_limit INT := LEAST(50, GREATEST(1, COALESCE(p_limit, 20)));
  v_offset INT := GREATEST(0, COALESCE(p_offset, 0));
  v_pending_total BIGINT := 0;
  v_total_filtered BIGINT := 0;
  v_items JSONB := '[]'::jsonb;
  v_exam_buckets JSONB := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('manage_exams') THEN
    RAISE EXCEPTION 'FORBIDDEN_EXAMS_ONLY';
  END IF;

  SELECT COUNT(*) INTO v_pending_total
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id AND e.deleted_at IS NULL
  WHERE ea.grading_status = 'pending_review'
    AND ea.status IN ('submitted', 'expired_submitted');

  -- Independent exam buckets: NEVER filtered by p_exam_id, p_course_id, p_search, or p_status
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'exam_id', b.exam_id,
    'exam_title', b.exam_title,
    'exam_type', b.exam_type,
    'lesson_title', b.lesson_title,
    'course_id', b.course_id,
    'course_title', b.course_title,
    'grade_level', b.grade_level,
    'pending_count', b.pending_count,
    'graded_count', b.graded_count
  ) ORDER BY b.pending_count DESC, b.exam_title ASC), '[]'::jsonb)
  INTO v_exam_buckets
  FROM (
    SELECT
      e.id AS exam_id,
      e.title AS exam_title,
      e.exam_type::text AS exam_type,
      COALESCE(l.title, CASE WHEN e.exam_type = 'comprehensive' THEN 'امتحان شامل' ELSE '' END) AS lesson_title,
      COALESCE(e.target_course_id, c_pick.course_id) AS course_id,
      COALESCE(c_direct.title, c_pick.course_title, '') AS course_title,
      COALESCE(e.target_grade_level, c_pick.grade_level, 'all') AS grade_level,
      COUNT(*) FILTER (WHERE ea.grading_status = 'pending_review')::INT AS pending_count,
      COUNT(*) FILTER (WHERE ea.grading_status = 'graded')::INT AS graded_count
    FROM public.exam_attempts ea
    JOIN public.exams e ON e.id = ea.exam_id AND e.deleted_at IS NULL
    JOIN public.profiles sp ON sp.id = ea.student_id
    LEFT JOIN public.lessons l ON l.id = e.lesson_id
    LEFT JOIN public.courses c_direct ON c_direct.id = e.target_course_id AND c_direct.deleted_at IS NULL
    LEFT JOIN LATERAL (
      SELECT c.id AS course_id, c.title AS course_title, c.grade_level
      FROM public.course_modules_map cmm
      JOIN public.courses c ON c.id = cmm.course_id AND c.deleted_at IS NULL
      WHERE cmm.module_id = l.module_id
      ORDER BY c.is_bundle ASC, cmm.sort_order ASC
      LIMIT 1
    ) c_pick ON true
    WHERE ea.status IN ('submitted', 'expired_submitted')
      AND EXISTS (
        SELECT 1 FROM public.exam_questions eq_has
        WHERE eq_has.exam_id = ea.exam_id AND eq_has.deleted_at IS NULL AND eq_has.question_type = 'essay'
      )
      AND (v_grade IS NULL OR v_grade = 'all' OR sp.grade_level = v_grade)
    GROUP BY e.id, e.title, e.exam_type, e.target_grade_level, e.target_course_id, l.title, c_direct.title, c_pick.course_id, c_pick.course_title, c_pick.grade_level
  ) b;

  WITH essay_attempts AS (
    SELECT
      ea.id AS attempt_id,
      ea.exam_id,
      ea.student_id,
      ea.status,
      ea.grading_status,
      ea.score,
      ea.score_percentage,
      ea.passed,
      ea.submitted_at,
      ea.graded_at,
      ea.claimed_by,
      ea.claimed_at,
      COALESCE(cp.full_name, '') AS claimed_by_name,
      COALESCE(gp.full_name, '') AS graded_by_name,
      COALESCE(sp.full_name, 'طالب') AS student_name,
      COALESCE(sp.phone, '') AS student_phone,
      COALESCE(sp.grade_level, '3') AS grade_level,
      e.title AS exam_title,
      e.exam_type::text AS exam_type,
      COALESCE(l.title, CASE WHEN e.exam_type = 'comprehensive' THEN 'امتحان شامل' ELSE '' END) AS lesson_title,
      COALESCE(e.target_course_id, c_pick.course_id) AS course_id,
      COALESCE(c_direct.title, c_pick.course_title, '') AS course_title,
      (
        SELECT COUNT(*)::INT
        FROM public.exam_attempt_answers eaa
        JOIN public.exam_questions eq ON eq.id = eaa.question_id AND eq.deleted_at IS NULL
        WHERE eaa.attempt_id = ea.id AND eq.question_type = 'essay'
      ) AS essay_count,
      (
        SELECT COUNT(*)::INT
        FROM public.exam_attempt_answers eaa
        JOIN public.exam_questions eq ON eq.id = eaa.question_id AND eq.deleted_at IS NULL
        WHERE eaa.attempt_id = ea.id AND eq.question_type = 'essay' AND eaa.is_graded = false
      ) AS ungraded_essay_count,
      COALESCE((
        SELECT SUM(eq.points)
        FROM public.exam_questions eq
        WHERE eq.exam_id = ea.exam_id AND eq.deleted_at IS NULL
          AND (cardinality(ea.assigned_question_ids) = 0 OR eq.id = ANY(ea.assigned_question_ids))
      ), ea.total_questions)::NUMERIC(7, 2) AS total_points
    FROM public.exam_attempts ea
    JOIN public.exams e ON e.id = ea.exam_id AND e.deleted_at IS NULL
    JOIN public.profiles sp ON sp.id = ea.student_id
    LEFT JOIN public.profiles cp ON cp.id = ea.claimed_by
    LEFT JOIN public.profiles gp ON gp.id = ea.graded_by
    LEFT JOIN public.lessons l ON l.id = e.lesson_id
    LEFT JOIN public.courses c_direct ON c_direct.id = e.target_course_id AND c_direct.deleted_at IS NULL
    LEFT JOIN LATERAL (
      SELECT c.id AS course_id, c.title AS course_title
      FROM public.course_modules_map cmm
      JOIN public.courses c ON c.id = cmm.course_id AND c.deleted_at IS NULL
      WHERE cmm.module_id = l.module_id
      ORDER BY c.is_bundle ASC, cmm.sort_order ASC
      LIMIT 1
    ) c_pick ON true
    WHERE ea.status IN ('submitted', 'expired_submitted')
      AND EXISTS (
        SELECT 1 FROM public.exam_questions eq_has
        WHERE eq_has.exam_id = ea.exam_id AND eq_has.deleted_at IS NULL AND eq_has.question_type = 'essay'
      )
      AND (
        v_status = 'all'
        OR (v_status = 'pending_review' AND ea.grading_status = 'pending_review')
        OR (v_status = 'graded' AND ea.grading_status = 'graded')
      )
      AND (v_grade IS NULL OR v_grade = 'all' OR sp.grade_level = v_grade)
      AND (
        p_course_id IS NULL
        OR e.target_course_id = p_course_id
        OR EXISTS (
          SELECT 1 FROM public.course_modules_map cmm_f
          WHERE cmm_f.module_id = l.module_id AND cmm_f.course_id = p_course_id
        )
      )
      AND (p_exam_id IS NULL OR ea.exam_id = p_exam_id)
      AND (
        v_search IS NULL
        OR sp.full_name ILIKE '%' || v_search || '%'
        OR sp.phone ILIKE '%' || v_search || '%'
        OR e.title ILIKE '%' || v_search || '%'
      )
  )
  SELECT
    (SELECT COUNT(*) FROM essay_attempts),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'attempt_id', q.attempt_id,
        'exam_id', q.exam_id,
        'exam_title', q.exam_title,
        'exam_type', q.exam_type,
        'lesson_title', q.lesson_title,
        'course_id', q.course_id,
        'course_title', q.course_title,
        'student_id', q.student_id,
        'student_name', q.student_name,
        'student_phone', q.student_phone,
        'grade_level', q.grade_level,
        'status', q.status,
        'grading_status', q.grading_status,
        'score', q.score,
        'total_points', q.total_points,
        'score_percentage', q.score_percentage,
        'passed', q.passed,
        'essay_count', q.essay_count,
        'ungraded_essay_count', q.ungraded_essay_count,
        'submitted_at', q.submitted_at,
        'graded_at', q.graded_at,
        'graded_by_name', q.graded_by_name,
        'claimed_by', q.claimed_by,
        'claimed_by_name', q.claimed_by_name,
        'claimed_at', q.claimed_at,
        'is_locked_by_other', (
          q.claimed_by IS NOT NULL
          AND q.claimed_by <> auth.uid()
          AND q.claimed_at IS NOT NULL
          AND q.claimed_at > (NOW() - INTERVAL '10 minutes')
        )
      ))
      FROM (
        SELECT * FROM essay_attempts
        ORDER BY
          CASE WHEN v_status = 'pending_review' THEN submitted_at END ASC NULLS LAST,
          CASE WHEN v_status <> 'pending_review' THEN COALESCE(graded_at, submitted_at) END DESC NULLS LAST
        LIMIT v_limit OFFSET v_offset
      ) q
    ), '[]'::jsonb)
  INTO v_total_filtered, v_items;

  RETURN jsonb_build_object(
    'pending_total', v_pending_total,
    'total', v_total_filtered,
    'items', v_items,
    'exam_buckets', v_exam_buckets
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_claim_essay_attempt(
  p_attempt_id UUID,
  p_force BOOLEAN DEFAULT false
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attempt RECORD;
  v_locker_name TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.has_admin_permission('manage_exams') THEN
    RAISE EXCEPTION 'FORBIDDEN_EXAMS_ONLY';
  END IF;

  SELECT * INTO v_attempt
  FROM public.exam_attempts
  WHERE id = p_attempt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;

  IF NOT COALESCE(p_force, false)
     AND v_attempt.grading_status = 'pending_review'
     AND v_attempt.claimed_by IS NOT NULL
     AND v_attempt.claimed_by <> v_uid
     AND v_attempt.claimed_at IS NOT NULL
     AND v_attempt.claimed_at > (NOW() - INTERVAL '10 minutes') THEN
    SELECT COALESCE(full_name, 'مساعد آخر') INTO v_locker_name
    FROM public.profiles WHERE id = v_attempt.claimed_by;
    RETURN jsonb_build_object(
      'claimed', false,
      'locked_by_other', true,
      'locked_by_name', v_locker_name,
      'claimed_at', v_attempt.claimed_at
    );
  END IF;

  UPDATE public.exam_attempts
  SET claimed_by = v_uid, claimed_at = NOW()
  WHERE id = p_attempt_id;

  RETURN jsonb_build_object(
    'claimed', true,
    'locked_by_other', false,
    'attempt_id', p_attempt_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_claim_next_essay_attempt(
  p_exam_id UUID DEFAULT NULL,
  p_course_id UUID DEFAULT NULL,
  p_exclude_attempt_id UUID DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_next_id UUID;
  v_pending_remaining BIGINT := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.has_admin_permission('manage_exams') THEN
    RAISE EXCEPTION 'FORBIDDEN_EXAMS_ONLY';
  END IF;

  SELECT ea.id INTO v_next_id
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id AND e.deleted_at IS NULL
  LEFT JOIN public.lessons l ON l.id = e.lesson_id
  WHERE ea.grading_status = 'pending_review'
    AND ea.status IN ('submitted', 'expired_submitted')
    AND (p_exam_id IS NULL OR ea.exam_id = p_exam_id)
    AND (p_exclude_attempt_id IS NULL OR ea.id <> p_exclude_attempt_id)
    AND (
      p_course_id IS NULL
      OR e.target_course_id = p_course_id
      OR EXISTS (
        SELECT 1 FROM public.course_modules_map cmm
        WHERE cmm.module_id = l.module_id AND cmm.course_id = p_course_id
      )
    )
    AND (
      ea.claimed_by IS NULL
      OR ea.claimed_by = v_uid
      OR ea.claimed_at IS NULL
      OR ea.claimed_at <= (NOW() - INTERVAL '10 minutes')
    )
  ORDER BY ea.submitted_at ASC NULLS LAST, ea.id ASC
  FOR UPDATE OF ea SKIP LOCKED
  LIMIT 1;

  SELECT COUNT(*) INTO v_pending_remaining
  FROM public.exam_attempts ea
  WHERE ea.grading_status = 'pending_review'
    AND ea.status IN ('submitted', 'expired_submitted');

  IF v_next_id IS NULL THEN
    RETURN jsonb_build_object(
      'found', false,
      'pending_remaining', v_pending_remaining
    );
  END IF;

  UPDATE public.exam_attempts
  SET claimed_by = v_uid, claimed_at = NOW()
  WHERE id = v_next_id;

  RETURN jsonb_build_object(
    'found', true,
    'attempt_id', v_next_id,
    'pending_remaining', v_pending_remaining,
    'details', public.admin_get_exam_attempt_details(v_next_id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_grade_exam_attempt(
  p_attempt_id UUID,
  p_grades JSONB,
  p_expected_graded_at TIMESTAMPTZ DEFAULT NULL,
  p_allow_overwrite BOOLEAN DEFAULT false
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attempt RECORD;
  v_exam RECORD;
  v_item JSONB;
  v_q_id UUID;
  v_q RECORD;
  v_awarded NUMERIC(7, 2);
  v_feedback TEXT;
  v_voice_path TEXT;
  v_old_voice TEXT;
  v_voice_prefix TEXT;
  v_obsolete_voices TEXT[] := '{}'::text[];
  v_was_already_graded BOOLEAN := false;
  v_old_score NUMERIC(7, 2) := 0;
  v_old_passed BOOLEAN := false;
  v_new_score NUMERIC(7, 2) := 0;
  v_total_points NUMERIC(7, 2) := 1;
  v_new_pct NUMERIC(7, 2) := 0;
  v_new_correct INT := 0;
  v_new_passed BOOLEAN := false;
  v_remaining_ungraded INT := 0;
  v_graded_now TIMESTAMPTZ := NOW();
  v_notif_title TEXT;
  v_notif_body TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.has_admin_permission('manage_exams') THEN
    RAISE EXCEPTION 'FORBIDDEN_EXAMS_ONLY';
  END IF;

  IF p_grades IS NULL OR jsonb_typeof(p_grades) <> 'array' OR jsonb_array_length(p_grades) = 0 THEN
    RAISE EXCEPTION 'INVALID_GRADES_PAYLOAD: يجب إرسال درجات الأسئلة المقالية';
  END IF;

  SELECT * INTO v_attempt
  FROM public.exam_attempts
  WHERE id = p_attempt_id
  FOR UPDATE;

  IF NOT FOUND OR v_attempt.status NOT IN ('submitted', 'expired_submitted') THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND_OR_NOT_SUBMITTED';
  END IF;

  v_was_already_graded := (v_attempt.grading_status = 'graded' AND v_attempt.graded_at IS NOT NULL);
  v_old_score := COALESCE(v_attempt.score, 0);
  v_old_passed := COALESCE(v_attempt.passed, false);

  IF v_was_already_graded
     AND NOT COALESCE(p_allow_overwrite, false)
     AND (p_expected_graded_at IS NULL OR v_attempt.graded_at IS DISTINCT FROM p_expected_graded_at) THEN
    RAISE EXCEPTION 'CONCURRENT_GRADE_CONFLICT: تم تصحيح هذه المحاولة بالفعل بواسطة مساعد آخر، يرجى تحديث الصفحة قبل التعديل';
  END IF;

  SELECT id, title, exam_type, COALESCE(pass_percentage, 50) AS pass_pct
  INTO v_exam
  FROM public.exams
  WHERE id = v_attempt.exam_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_grades)
  LOOP
    IF (v_item ->> 'question_id') IS NULL OR (v_item ->> 'question_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'INVALID_QUESTION_ID';
    END IF;
    v_q_id := (v_item ->> 'question_id')::UUID;

    SELECT id, question_type, points INTO v_q
    FROM public.exam_questions
    WHERE id = v_q_id AND exam_id = v_attempt.exam_id AND deleted_at IS NULL;

    IF NOT FOUND OR v_q.question_type <> 'essay' THEN
      RAISE EXCEPTION 'QUESTION_NOT_ESSAY';
    END IF;

    IF cardinality(v_attempt.assigned_question_ids) > 0 AND NOT (v_q_id = ANY(v_attempt.assigned_question_ids)) THEN
      RAISE EXCEPTION 'QUESTION_NOT_IN_ATTEMPT';
    END IF;

    BEGIN
      v_awarded := ROUND((v_item ->> 'awarded_points')::NUMERIC, 2);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'INVALID_AWARDED_POINTS: الدرجة المدخلة غير صالحة';
    END;

    IF v_awarded IS NULL OR v_awarded < 0 OR v_awarded > v_q.points THEN
      RAISE EXCEPTION 'AWARDED_POINTS_OUT_OF_RANGE: الدرجة يجب أن تكون بين 0 و %', v_q.points;
    END IF;

    v_feedback := NULLIF(LEFT(BTRIM(COALESCE(v_item ->> 'teacher_feedback', '')), 2000), '');
    v_voice_path := NULLIF(BTRIM(COALESCE(v_item ->> 'teacher_voice_r2_path', '')), '');

    IF v_voice_path IS NOT NULL THEN
      v_voice_prefix := 'exam-essays/voices/' || p_attempt_id::text || '/' || v_q_id::text || '/';
      IF LEFT(v_voice_path, char_length(v_voice_prefix)) <> v_voice_prefix
         OR v_voice_path LIKE '%..%'
         OR v_voice_path LIKE '%\%'
         OR v_voice_path LIKE '%?%'
         OR v_voice_path LIKE '%#%'
         OR v_voice_path ~ '[\x00-\x1f\x7f]' THEN
        RAISE EXCEPTION 'INVALID_VOICE_PATH: مسار الرد الصوتي غير صالح';
      END IF;
    END IF;

    SELECT teacher_voice_r2_path INTO v_old_voice
    FROM public.exam_attempt_answers
    WHERE attempt_id = p_attempt_id AND question_id = v_q_id;

    IF v_old_voice IS NOT NULL AND v_old_voice IS DISTINCT FROM v_voice_path THEN
      v_obsolete_voices := array_append(v_obsolete_voices, v_old_voice);
    END IF;

    INSERT INTO public.exam_attempt_answers (
      attempt_id, question_id, selected_option, awarded_points, teacher_feedback, teacher_voice_r2_path,
      is_correct, is_graded, graded_by, graded_at
    )
    VALUES (
      p_attempt_id, v_q_id, NULL, v_awarded, v_feedback, v_voice_path,
      (v_awarded >= v_q.points), true, v_uid, v_graded_now
    )
    ON CONFLICT (attempt_id, question_id) DO UPDATE SET
      awarded_points = EXCLUDED.awarded_points,
      teacher_feedback = EXCLUDED.teacher_feedback,
      teacher_voice_r2_path = EXCLUDED.teacher_voice_r2_path,
      is_correct = EXCLUDED.is_correct,
      is_graded = true,
      graded_by = v_uid,
      graded_at = v_graded_now;
  END LOOP;

  SELECT COUNT(*)::INT INTO v_remaining_ungraded
  FROM public.exam_attempt_answers eaa
  JOIN public.exam_questions eq ON eq.id = eaa.question_id AND eq.deleted_at IS NULL
  WHERE eaa.attempt_id = p_attempt_id
    AND eq.question_type = 'essay'
    AND eaa.is_graded = false;

  IF v_remaining_ungraded > 0 THEN
    RAISE EXCEPTION 'INCOMPLETE_ESSAY_GRADING: يجب تصحيح جميع الأسئلة المقالية في هذه المحاولة قبل الحفظ';
  END IF;

  SELECT
    COALESCE(SUM(
      CASE
        WHEN eq.question_type = 'essay' THEN COALESCE(eaa.awarded_points, 0)
        WHEN eaa.is_correct THEN eq.points
        ELSE 0
      END
    ), 0)::NUMERIC(7, 2),
    GREATEST(1, COALESCE(SUM(eq.points), 1))::NUMERIC(7, 2),
    COUNT(*) FILTER (
      WHERE (eq.question_type = 'mcq' AND eaa.is_correct = true)
         OR (eq.question_type = 'essay' AND COALESCE(eaa.awarded_points, 0) >= eq.points)
    )::INT
  INTO v_new_score, v_total_points, v_new_correct
  FROM public.exam_questions eq
  LEFT JOIN public.exam_attempt_answers eaa ON eaa.attempt_id = p_attempt_id AND eaa.question_id = eq.id
  WHERE eq.exam_id = v_attempt.exam_id
    AND eq.deleted_at IS NULL
    AND (cardinality(v_attempt.assigned_question_ids) = 0 OR eq.id = ANY(v_attempt.assigned_question_ids));

  v_new_pct := ROUND((v_new_score::NUMERIC / v_total_points::NUMERIC) * 100, 2);
  v_new_passed := (v_attempt.status = 'submitted' AND (v_new_score::NUMERIC * 100) >= (v_total_points::NUMERIC * v_exam.pass_pct::NUMERIC));

  UPDATE public.exam_attempts
  SET score = v_new_score,
      score_percentage = v_new_pct,
      correct_answers_count = v_new_correct,
      passed = v_new_passed,
      grading_status = 'graded',
      graded_by = v_uid,
      graded_at = v_graded_now,
      claimed_by = NULL,
      claimed_at = NULL
  WHERE id = p_attempt_id;

  UPDATE public.exams e
  SET min_score = stats.min_s, avg_score = stats.avg_s, max_score = stats.max_s, completions_count = stats.comp_c
  FROM (
    SELECT
      COALESCE(MIN(score), 0)::NUMERIC(7, 2) AS min_s,
      COALESCE(ROUND(AVG(score), 2), 0)::NUMERIC(7, 2) AS avg_s,
      COALESCE(MAX(score), 0)::NUMERIC(7, 2) AS max_s,
      COUNT(*)::INT AS comp_c
    FROM public.exam_attempts
    WHERE exam_id = v_attempt.exam_id
      AND status IN ('submitted', 'expired_submitted')
      AND grading_status = 'graded'
  ) stats
  WHERE e.id = v_attempt.exam_id;

  INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
  VALUES (
    v_uid,
    CASE WHEN v_was_already_graded THEN 'ESSAY_ATTEMPT_REGRADED' ELSE 'ESSAY_ATTEMPT_GRADED' END,
    p_attempt_id,
    jsonb_build_object(
      'exam_id', v_attempt.exam_id,
      'student_id', v_attempt.student_id,
      'old_score', v_old_score,
      'new_score', v_new_score,
      'total_points', v_total_points,
      'score_percentage', v_new_pct,
      'old_passed', v_old_passed,
      'new_passed', v_new_passed
    )
  );

  IF NOT v_was_already_graded OR v_new_score IS DISTINCT FROM v_old_score OR v_new_passed IS DISTINCT FROM v_old_passed THEN
    v_notif_title := LEFT(
      CASE WHEN v_was_already_graded THEN 'تم تحديث درجتك في: ' || COALESCE(v_exam.title, 'الامتحان')
           ELSE 'تم تصحيح الأسئلة المقالية: ' || COALESCE(v_exam.title, 'الامتحان')
      END,
      190
    );
    v_notif_body := LEFT(
      CASE
        WHEN v_exam.exam_type = 'comprehensive' THEN
          CASE
            WHEN NOT public.can_student_view_exam_score(v_attempt.exam_id, 'graded') THEN
              'تم إتمام تصحيح الأسئلة المقالية في الامتحان الشامل، وستظهر نتيجتك النهائية ومراجعة الإجابات فور انتهاء موعد الامتحان.'
            WHEN public.can_student_reveal_exam_answers(v_attempt.student_id, v_attempt.exam_id) THEN
              format(
                'درجتك النهائية في الامتحان الشامل هي %s من %s (%s%%) — %s. يمكنك الآن فتح تبويب الامتحانات الشاملة في حسابك لمراجعة ملاحظات التصحيح.',
                trim(to_char(v_new_score, 'FM99990.##')),
                trim(to_char(v_total_points, 'FM99990.##')),
                trim(to_char(v_new_pct, 'FM990.##')),
                CASE WHEN v_new_passed THEN 'أداء ممتاز وموفق' ELSE 'تم إتمام تصحيح الامتحان الشامل' END
              )
            ELSE
              format(
                'درجتك النهائية في الامتحان الشامل هي %s من %s (%s%%). ستُتاح مراجعة الإجابات ونموذج الحل فور انتهاء موعد الامتحان.',
                trim(to_char(v_new_score, 'FM99990.##')),
                trim(to_char(v_total_points, 'FM99990.##')),
                trim(to_char(v_new_pct, 'FM990.##'))
              )
          END
        ELSE
          format(
            'درجتك النهائية هي %s من %s (%s%%) — %s. يمكنك الآن فتح مراجعة الإجابات لمراجعة ملاحظات التصحيح.',
            trim(to_char(v_new_score, 'FM99990.##')),
            trim(to_char(v_total_points, 'FM99990.##')),
            trim(to_char(v_new_pct, 'FM990.##')),
            CASE
              WHEN v_exam.exam_type = 'homework' THEN 'تم إتمام تصحيح الواجب بنجاح'
              WHEN v_new_passed THEN 'مبروك النجاح والاجتياز'
              ELSE 'لم تصل لنسبة الاجتياز المطلوبة ويمكنك إعادة الامتحان الآن'
            END
          )
      END,
      1900
    );

    INSERT INTO public.notifications (title, body, target_type, target_student_id)
    VALUES (v_notif_title, v_notif_body, 'student', v_attempt.student_id);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'attempt_id', p_attempt_id,
    'score', v_new_score,
    'total_points', v_total_points,
    'score_percentage', v_new_pct,
    'passed', v_new_passed,
    'grading_status', 'graded',
    'graded_at', v_graded_now,
    'was_regrade', v_was_already_graded,
    'obsolete_voice_paths', to_jsonb(COALESCE(v_obsolete_voices, '{}'::text[]))
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_publish_comprehensive_exam_notification(p_exam_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_exam RECORD;
  v_target_type TEXT;
  v_notif_id UUID;
  v_title TEXT;
  v_body TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.has_admin_permission('manage_exams') THEN
    RAISE EXCEPTION 'FORBIDDEN_EXAMS_ONLY';
  END IF;

  SELECT id, title, exam_type, is_published, target_grade_level, target_education_type,
         target_course_id, duration_minutes, reward_text, published_notified_at
  INTO v_exam
  FROM public.exams
  WHERE id = p_exam_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR v_exam.exam_type <> 'comprehensive' THEN
    RAISE EXCEPTION 'COMPREHENSIVE_EXAM_NOT_FOUND';
  END IF;

  IF COALESCE(v_exam.is_published, false) = false THEN
    RAISE EXCEPTION 'EXAM_NOT_PUBLISHED';
  END IF;

  IF v_exam.published_notified_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'sent', false,
      'already_notified', true,
      'published_notified_at', v_exam.published_notified_at
    );
  END IF;

  IF v_exam.target_course_id IS NOT NULL THEN
    v_target_type := 'course';
  ELSIF COALESCE(v_exam.target_grade_level, 'all') = 'all' THEN
    v_target_type := 'all';
  ELSE
    v_target_type := 'grade';
  END IF;

  v_title := LEFT('امتحان شامل جديد متاح الآن: ' || v_exam.title, 190);
  v_body := LEFT(
    'الامتحان الشامل (' || v_exam.title || ') متاح الآن بمدة ' || v_exam.duration_minutes::text || ' دقيقة.' ||
    CASE
      WHEN NULLIF(BTRIM(COALESCE(v_exam.reward_text, '')), '') IS NOT NULL
      THEN ' ' || BTRIM(v_exam.reward_text) || '.'
      ELSE ''
    END ||
    ' ادخل لوحة التحكم لبدء الامتحان.',
    1900
  );

  INSERT INTO public.notifications (title, body, target_type, target_grade_level, target_education_type, target_course_id)
  VALUES (
    v_title,
    v_body,
    v_target_type,
    CASE WHEN v_target_type = 'grade' THEN v_exam.target_grade_level ELSE NULL END,
    CASE WHEN v_target_type = 'grade' THEN COALESCE(v_exam.target_education_type, 'all') ELSE NULL END,
    CASE WHEN v_target_type = 'course' THEN v_exam.target_course_id ELSE NULL END
  )
  RETURNING id INTO v_notif_id;

  UPDATE public.exams
  SET published_notified_at = NOW()
  WHERE id = p_exam_id;

  INSERT INTO public.audit_logs (actor_id, action_type, target_id, details)
  VALUES (
    v_uid,
    'COMPREHENSIVE_EXAM_NOTIFIED',
    p_exam_id,
    jsonb_build_object('notification_id', v_notif_id, 'target_type', v_target_type, 'target_grade_level', v_exam.target_grade_level, 'target_education_type', v_exam.target_education_type)
  );

  RETURN jsonb_build_object(
    'sent', true,
    'already_notified', false,
    'notification_id', v_notif_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_comprehensive_leaderboard(
  p_exam_id UUID,
  p_grade_level TEXT DEFAULT NULL,
  p_governorate TEXT DEFAULT NULL,
  p_grading_status TEXT DEFAULT 'all',
  p_search TEXT DEFAULT NULL,
  p_limit INT DEFAULT 50,
  p_offset INT DEFAULT 0
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_grade TEXT := NULLIF(BTRIM(COALESCE(p_grade_level, '')), '');
  v_gov TEXT := NULLIF(BTRIM(COALESCE(p_governorate, '')), '');
  v_status TEXT := COALESCE(NULLIF(BTRIM(p_grading_status), ''), 'all');
  v_search TEXT := NULLIF(BTRIM(COALESCE(p_search, '')), '');
  v_limit INT := LEAST(200, GREATEST(1, COALESCE(p_limit, 50)));
  v_offset INT := GREATEST(0, COALESCE(p_offset, 0));
  v_exam RECORD;
  v_summary JSONB;
  v_total_filtered BIGINT := 0;
  v_items JSONB := '[]'::jsonb;
  v_governorates JSONB := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('manage_exams') THEN
    RAISE EXCEPTION 'FORBIDDEN_EXAMS_ONLY';
  END IF;

  SELECT id, title, target_grade_level, target_education_type, target_course_id,
         duration_minutes, pass_percentage, max_attempts, reward_text, starts_at, ends_at,
         is_published, hide_answers_until_end, hide_score_until_end, answers_released_manually
  INTO v_exam
  FROM public.exams
  WHERE id = p_exam_id AND exam_type = 'comprehensive' AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPREHENSIVE_EXAM_NOT_FOUND';
  END IF;

  WITH best_per_student AS (
    SELECT DISTINCT ON (ea.student_id)
      ea.id AS attempt_id,
      ea.student_id,
      ea.status,
      ea.grading_status,
      ea.score,
      ea.score_percentage,
      ea.passed,
      ea.total_questions,
      ea.solved_questions,
      ea.correct_answers_count,
      ea.started_at,
      ea.submitted_at,
      ea.graded_at,
      COALESCE((
        SELECT SUM(eq.points)
        FROM public.exam_questions eq
        WHERE eq.exam_id = ea.exam_id AND eq.deleted_at IS NULL
          AND (cardinality(ea.assigned_question_ids) = 0 OR eq.id = ANY(ea.assigned_question_ids))
      ), ea.total_questions)::NUMERIC(7, 2) AS total_points,
      CASE
        WHEN ea.submitted_at IS NOT NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (ea.submitted_at - ea.started_at))::INT)
        ELSE NULL
      END AS duration_seconds_taken,
      (
        SELECT COUNT(*)::INT FROM public.exam_attempts ea_c
        WHERE ea_c.exam_id = p_exam_id AND ea_c.student_id = ea.student_id
          AND ea_c.status IN ('submitted', 'expired_submitted')
      ) AS attempts_count
    FROM public.exam_attempts ea
    WHERE ea.exam_id = p_exam_id
      AND ea.status IN ('submitted', 'expired_submitted')
    ORDER BY
      ea.student_id,
      (ea.grading_status = 'graded') DESC,
      ea.score DESC,
      CASE WHEN ea.submitted_at IS NOT NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (ea.submitted_at - ea.started_at))::INT) ELSE 9999999 END ASC,
      ea.submitted_at ASC NULLS LAST
  ),
  ranked AS (
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY
          (b.grading_status = 'graded') DESC,
          b.score DESC,
          b.duration_seconds_taken ASC NULLS LAST,
          b.submitted_at ASC NULLS LAST,
          b.attempt_id ASC
      )::INT AS rank_position,
      b.*,
      COALESCE(p.full_name, 'طالب') AS student_name,
      COALESCE(p.phone, '') AS student_phone,
      COALESCE(p.parent_phone, '') AS parent_phone,
      COALESCE(p.grade_level, '1') AS grade_level,
      COALESCE(p.education_type, 'general') AS education_type,
      COALESCE(p.governorate, '') AS governorate
    FROM best_per_student b
    JOIN public.profiles p ON p.id = b.student_id
  ),
  filtered AS (
    SELECT * FROM ranked r
    WHERE (v_grade IS NULL OR v_grade = 'all' OR r.grade_level = v_grade)
      AND (v_gov IS NULL OR v_gov = 'all' OR r.governorate = v_gov)
      AND (
        v_status = 'all'
        OR (v_status = 'graded' AND r.grading_status = 'graded')
        OR (v_status = 'pending_review' AND r.grading_status = 'pending_review')
      )
      AND (
        v_search IS NULL
        OR r.student_name ILIKE '%' || v_search || '%'
        OR r.student_phone ILIKE '%' || v_search || '%'
        OR r.parent_phone ILIKE '%' || v_search || '%'
      )
  )
  SELECT
    jsonb_build_object(
      'total_participants', (SELECT COUNT(*)::INT FROM ranked),
      'graded_count', (SELECT COUNT(*) FILTER (WHERE grading_status = 'graded')::INT FROM ranked),
      'pending_count', (SELECT COUNT(*) FILTER (WHERE grading_status = 'pending_review')::INT FROM ranked),
      'passed_count', (SELECT COUNT(*) FILTER (WHERE grading_status = 'graded' AND passed = true)::INT FROM ranked),
      'max_score', COALESCE((SELECT MAX(score) FILTER (WHERE grading_status = 'graded') FROM ranked), 0),
      'avg_score', COALESCE((SELECT ROUND(AVG(score) FILTER (WHERE grading_status = 'graded'), 2) FROM ranked), 0),
      'avg_percentage', COALESCE((SELECT ROUND(AVG(score_percentage) FILTER (WHERE grading_status = 'graded'), 1) FROM ranked), 0)
    ),
    COALESCE((SELECT jsonb_agg(DISTINCT governorate ORDER BY governorate) FROM ranked WHERE governorate <> ''), '[]'::jsonb),
    (SELECT COUNT(*) FROM filtered),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'rank', f.rank_position,
        'attempt_id', f.attempt_id,
        'student_id', f.student_id,
        'student_name', f.student_name,
        'student_phone', f.student_phone,
        'parent_phone', f.parent_phone,
        'grade_level', f.grade_level,
        'education_type', f.education_type,
        'governorate', f.governorate,
        'grading_status', f.grading_status,
        'score', f.score,
        'total_points', f.total_points,
        'score_percentage', f.score_percentage,
        'passed', f.passed,
        'solved_questions', f.solved_questions,
        'total_questions', f.total_questions,
        'correct_answers_count', f.correct_answers_count,
        'duration_seconds_taken', f.duration_seconds_taken,
        'attempts_count', f.attempts_count,
        'submitted_at', f.submitted_at
      ))
      FROM (
        SELECT * FROM filtered
        ORDER BY rank_position ASC
        LIMIT v_limit OFFSET v_offset
      ) f
    ), '[]'::jsonb)
  INTO v_summary, v_governorates, v_total_filtered, v_items;

  RETURN jsonb_build_object(
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'title', v_exam.title,
      'target_grade_level', v_exam.target_grade_level,
      'target_education_type', v_exam.target_education_type,
      'duration_minutes', v_exam.duration_minutes,
      'pass_percentage', v_exam.pass_percentage,
      'reward_text', v_exam.reward_text,
      'starts_at', v_exam.starts_at,
      'ends_at', v_exam.ends_at,
      'is_published', v_exam.is_published,
      'answers_released_manually', v_exam.answers_released_manually
    ),
    'summary', v_summary,
    'governorates', v_governorates,
    'total', v_total_filtered,
    'items', v_items
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_user_auth_sessions(p_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  v_is_suspended BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;

  SELECT (deleted_at IS NOT NULL OR review_status = 'suspended')
  INTO v_is_suspended
  FROM public.profiles
  WHERE id = p_user_id;

  UPDATE public.profiles
  SET active_session_id = NULL,
      active_session_started_at = NULL
  WHERE id = p_user_id;

  UPDATE public.login_sessions
  SET is_active = false,
      revoked_at = NOW(),
      revoked_reason = CASE WHEN COALESCE(v_is_suspended, false) THEN 'suspended' ELSE 'admin_kick' END
  WHERE user_id = p_user_id
    AND is_active = true;

  BEGIN
    DELETE FROM auth.refresh_tokens WHERE user_id = p_user_id::text;
  EXCEPTION WHEN undefined_table THEN NULL;
  END;
  BEGIN
    DELETE FROM auth.sessions WHERE user_id = p_user_id;
  EXCEPTION WHEN undefined_table THEN NULL;
  END;
END;
$$;

-- 8. GRANTS
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT EXECUTE ON FUNCTION public.has_admin_permission(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_current_session_active(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_active_student_session() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_my_session_active() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_user(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_enrolled_in_course_or_bundle(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_student_view_exam_score(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_student_reveal_exam_answers(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_comprehensive_exams() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_comprehensive_exam_entry(UUID) TO anon, authenticated;
GRANT SELECT ON public.platform_settings, public.courses, public.modules, public.course_modules_map, public.lessons TO anon;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.login_sessions TO authenticated;
GRANT SELECT ON public.platform_settings, public.courses, public.modules, public.course_modules_map, public.lessons, public.exams TO authenticated;
GRANT SELECT ON public.exam_attempts, public.student_mistakes_bank, public.lesson_completions, public.daily_watch_logs TO authenticated;
GRANT SELECT, INSERT ON public.payment_receipts, public.forum_questions TO authenticated;
GRANT SELECT ON public.course_enrollments, public.student_invoices, public.manual_lesson_unlocks, public.notifications, public.audit_logs, public.code_redemption_attempts TO authenticated;

GRANT SELECT (id, lesson_id, title, item_type, video_provider, solution_kind, section_title, media_meta, exam_id, unlock_after_exam_id, duration_seconds, sort_order, created_at, deleted_at)
  ON public.lesson_items TO authenticated;
GRANT INSERT, UPDATE ON public.lesson_items TO authenticated;

GRANT SELECT (id, attempt_id, question_id, selected_option)
  ON public.exam_attempt_answers TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.courses, public.modules, public.lessons, public.exams, public.exam_questions, public.activation_codes, public.payment_receipts, public.course_enrollments, public.forum_questions, public.platform_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_modules_map, public.manual_lesson_unlocks, public.notifications TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_public_courses_catalog() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_courses_catalog() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_mistakes_bank() TO authenticated;
GRANT EXECUTE ON FUNCTION public.practice_resolve_mistake(UUID, CHAR(1)) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_dashboard_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_account_bundle() TO authenticated;
GRANT EXECUTE ON FUNCTION public.enroll_free_course(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_course_tree_with_locks(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_course_detail_bundle(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_authorized_lesson_item_content(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_lesson_items_with_paths(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_lesson_item(UUID, UUID, TEXT, public.lecture_item_type, TEXT, TEXT, UUID, UUID, INT, INT, TEXT, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_payment_receipts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_forum_questions() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_student_full_report(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_exam_attempt_details(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_essay_grading_queue(TEXT, TEXT, UUID, UUID, TEXT, INT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_claim_essay_attempt(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_claim_next_essay_attempt(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grade_exam_attempt(UUID, JSONB, TIMESTAMPTZ, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_publish_comprehensive_exam_notification(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_comprehensive_leaderboard(UUID, TEXT, TEXT, TEXT, TEXT, INT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_essay_draft_answer(UUID, UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_audit_logs_and_trash(INT, INT, BOOLEAN, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_old_audit_logs(INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.write_profile_status_audit_log(UUID, UUID, TEXT, TIMESTAMPTZ, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_lesson_watch_completion(UUID, UUID, INT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_or_resume_exam(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_exam_attempt(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_submitted_attempt(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_activation_code(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_student_active_session(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_login_session(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_logout_event() TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_login_session(TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_logout() TO authenticated;
