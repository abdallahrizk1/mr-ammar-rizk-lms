export interface ExamState {
  answers: Record<string, number>; // questionId -> choiceIndex
  flagged: Record<string, boolean>; // questionId -> isFlagged
  remainingSeconds: number;
  isSubmitted: boolean;
}

export interface ExamSubmissionResult {
  attemptId?: string;
  totalQuestions: number;
  solvedCount: number;
  correctCount: number;
  score: number;
  totalPoints?: number;
  percentage: number;
  isPassed: boolean;
  passingScorePercent?: number;
  examType?: 'quiz' | 'homework';
  lessonRequiredPassPercentage?: number;
}
