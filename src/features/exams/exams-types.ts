export interface EssayAnswerDraft {
  text: string;
  imageKeys: string[];
}

export interface ExamState {
  answers: Record<string, number>; // questionId -> choiceIndex
  essayAnswers?: Record<string, EssayAnswerDraft>;
  flagged: Record<string, boolean>; // questionId -> isFlagged
  remainingSeconds: number;
  isSubmitted: boolean;
}

export interface ExamSubmissionResult {
  attemptId?: string;
  totalQuestions: number;
  solvedCount: number;
  correctCount: number;
  score: number | null;
  totalPoints?: number;
  percentage: number | null;
  isPassed: boolean;
  scoreHidden?: boolean;
  gradingStatus?: 'graded' | 'pending_review';
  pendingEssayCount?: number;
  mcqScore?: number | null;
  mcqTotalPoints?: number;
  essayTotalPoints?: number;
  unlockNextWhileGrading?: boolean;
  passingScorePercent?: number;
  examType?: 'quiz' | 'homework' | 'comprehensive';
  lessonRequiredPassPercentage?: number;
}
