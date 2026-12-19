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
  examName: string;
  totalQuestions: number;
  totalPoints?: number;
  score: number;
  percentage: number;
  gradingStatus?: 'graded' | 'pending_review';
  solvedCount: number;
  correctCount: number;
  startTime: string;
  endTime: string;
  questions: ExamQuestion[];
  studentAnswers: Record<string, number>;
}

export interface StudentMistakeItem {
  id: string;
  category: 'quiz' | 'homework';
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
