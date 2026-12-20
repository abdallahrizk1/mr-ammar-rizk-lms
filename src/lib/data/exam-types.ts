export interface ExamQuestion {
  id: string;
  questionNumber: number;
  questionType?: 'mcq' | 'essay';
  essayInputMode?: 'text_only' | 'image_only' | 'both';
  questionText: string;
  diagramTitle?: string;
  imageUrl?: string | null;
  points?: number;
  choices: [string, string, string, string];
  correctChoiceIndex?: number;
  explanation?: string;
}

export interface ExamResultSummary {
  id: string;
  examId?: string;
  examName: string;
  rewardText?: string | null;
  totalQuestions: number;
  totalPoints?: number;
  score: number | null;
  percentage: number | null;
  scoreHidden?: boolean;
  canRevealAnswers?: boolean;
  gradingStatus?: 'graded' | 'pending_review';
  solvedCount: number;
  correctCount: number | null;
  startTime: string;
  endTime: string;
  questions: ExamQuestion[];
  studentAnswers: Record<string, number>;
}

export interface StudentMistakeItem {
  id: string;
  examId?: string;
  category: 'quiz' | 'homework' | 'comprehensive';
  sourceTitle: string;
  questionId: string;
  questionText: string;
  diagramTitle?: string;
  imageUrl?: string | null;
  choices: [string, string, string, string];
  studentChoiceIndex: number;
  studentOption?: string | null;
  correctChoiceIndex?: number | null;
  correctOption?: string | null;
  canRevealCorrect?: boolean;
  explanation?: string;
}

export interface WatchHistoryItem {
  id: string;
  videoTitle: string;
  courseTitle: string;
  watchDuration: string;
  watchDate: string;
}
