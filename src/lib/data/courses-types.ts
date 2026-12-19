export interface LectureSectionItem {
  id: string;
  itemType: 'video' | 'pdf' | 'quiz' | 'homework' | 'solution_video' | 'solution_pdf';
  title: string;
  videoProvider?: 'cloudflare_r2' | 'youtube_unlisted';
  solutionKind?: 'quiz' | 'homework' | null;
  duration?: string;
  durationSec?: number;
  pagesCount?: number;
  isItemUnlocked?: boolean;
  examId?: string;
  examMeta?: {
    description?: string;
    questionsCount: number;
    totalPoints?: number;
    durationMinutes: number;
    passingScorePercent: number;
    unlockNextWhileGrading?: boolean;
    hasEssayQuestions?: boolean;
    hasPendingReview?: boolean;
    pendingAttemptId?: string;
    isSubmitted: boolean;
    isPassed: boolean;
    studentScore?: number;
    bestPercentage?: number;
    maxAttempts?: number | null;
    studentAttemptsCount?: number;
    bestAttemptId?: string;
  };
}

export interface LectureSection {
  title: string;
  items: LectureSectionItem[];
}

export interface LectureMaterials {
  id: string;
  order: number;
  title: string;
  description: string;
  isUnlocked: boolean;
  publishAt?: string | null;
  requiredPassPercentage?: number;
  sections?: LectureSection[];
  video: {
    title: string;
    duration: string;
    durationSec: number;
    hlsUrl: string;
    videoProvider?: 'cloudflare_r2' | 'youtube_unlisted';
    thumbnailUrl?: string;
  };
  pdf: {
    title: string;
    pagesCount: number;
    fileUrl: string;
    downloadUrl: string;
  };
  extraVideos?: Array<{
    id: string;
    title: string;
    duration: string;
    durationSec: number;
    hlsUrl: string;
    videoProvider?: 'cloudflare_r2' | 'youtube_unlisted';
  }>;
  extraPdfs?: Array<{
    id: string;
    title: string;
    pagesCount: number;
    fileUrl: string;
  }>;
  quiz: {
    id: string;
    title: string;
    description: string;
    questionsCount: number;
    totalPoints?: number;
    durationMinutes: number;
    lowestScore: number;
    avgScore: number;
    highestScore: number;
    attemptsCount: number;
    completionsCount: number;
    passingScorePercent: number;
    unlockNextWhileGrading?: boolean;
    hasEssayQuestions?: boolean;
    hasPendingReview?: boolean;
    pendingAttemptId?: string;
    isSubmitted?: boolean;
    isPassed: boolean;
    studentScore?: number;
    bestPercentage?: number;
    maxAttempts?: number | null;
    studentAttemptsCount?: number;
    bestAttemptId?: string;
  };
  homework: {
    id: string;
    title: string;
    description: string;
    questionsCount: number;
    totalPoints?: number;
    durationMinutes?: number;
    totalGrade: number;
    passingScorePercent?: number;
    hasEssayQuestions?: boolean;
    hasPendingReview?: boolean;
    pendingAttemptId?: string;
    isSubmitted: boolean;
    isPassed?: boolean;
    studentScore?: number;
    bestPercentage?: number;
    maxAttempts?: number | null;
    studentAttemptsCount?: number;
    bestAttemptId?: string;
  };
  solution: {
    quizVideoTitle: string;
    quizVideoUrl: string;
    quizVideoProvider?: 'cloudflare_r2' | 'youtube_unlisted';
    quizPdfTitle: string;
    quizPdfUrl: string;
    quizSolutionUnlocked?: boolean;
    homeworkVideoTitle: string;
    homeworkVideoUrl: string;
    homeworkVideoProvider?: 'cloudflare_r2' | 'youtube_unlisted';
    homeworkPdfTitle: string;
    homeworkPdfUrl: string;
    homeworkSolutionUnlocked?: boolean;
  };
}

export interface CourseModule {
  id: string;
  title: string;
  lectures: LectureMaterials[];
}

export interface CourseItem {
  id: string;
  title: string;
  tagline: string;
  description: string;
  grade: string;
  price: number;
  priceFormatted: string;
  isComprehensive?: boolean;
  isEnrolled: boolean;
  isFree?: boolean;
  hasContentAccess?: boolean;
  hiddenInMyCourses?: boolean;
  isTemporary?: boolean;
  isSuggested?: boolean;
  progress: number;
  bannerImage: string;
  lecturesCount: number;
  modules: CourseModule[];
}
