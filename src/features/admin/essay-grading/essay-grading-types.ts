export interface EssayExamBucket {
  exam_id: string;
  exam_title: string;
  exam_type: 'quiz' | 'homework' | 'comprehensive';
  lesson_title: string;
  course_id: string | null;
  course_title: string;
  grade_level: string;
  pending_count: number;
  graded_count: number;
}

export interface EssayQueueItem {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  exam_type: 'quiz' | 'homework' | 'comprehensive';
  lesson_title: string;
  course_id: string | null;
  course_title: string;
  student_id: string;
  student_name: string;
  student_phone: string;
  grade_level: string;
  status: string;
  grading_status: 'pending_review' | 'graded';
  score: number;
  total_points: number;
  score_percentage: number;
  passed: boolean;
  essay_count: number;
  ungraded_essay_count: number;
  submitted_at: string | null;
  graded_at: string | null;
  graded_by_name: string;
  claimed_by: string | null;
  claimed_by_name: string;
  claimed_at: string | null;
  is_locked_by_other: boolean;
}

export interface EssayGradingQuestionItem {
  question_id: string;
  question_type: 'mcq' | 'essay';
  essay_input_mode?: 'text_only' | 'image_only' | 'both';
  image_url: string | null;
  question_text: string | null;
  selected_option: string | null;
  correct_option: string | null;
  is_correct: boolean;
  essay_text: string | null;
  essay_image_r2_paths: string[];
  awarded_points: number | null;
  teacher_feedback: string | null;
  teacher_voice_r2_path: string | null;
  is_graded: boolean;
  model_answer_text: string | null;
  model_answer_image_r2_path: string | null;
  points: number;
}

export interface EssayGradingAttemptDetails {
  attempt: {
    id: string;
    exam_id: string;
    student_id: string;
    status: string;
    grading_status: 'pending_review' | 'graded';
    graded_at: string | null;
    score: number;
    total_points: number;
    score_percentage: number;
    passed: boolean;
    total_questions: number;
    solved_questions: number;
    correct_answers_count: number;
    started_at: string;
    submitted_at: string | null;
  };
  student: {
    id: string;
    full_name: string;
    phone: string;
    grade_level: string;
  };
  exam: {
    id: string;
    title: string;
    exam_type: 'quiz' | 'homework' | 'comprehensive';
    pass_percentage: number;
    duration_minutes: number;
    unlock_next_while_grading?: boolean;
  };
  questions: EssayGradingQuestionItem[];
}

export interface EssayGradeDraftRow {
  awardedPoints: string;
  feedback: string;
  voicePath: string | null;
  voicePreviewUrl?: string;
}
