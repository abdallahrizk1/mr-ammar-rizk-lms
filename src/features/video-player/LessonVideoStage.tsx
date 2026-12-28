'use client';

import React, { memo } from 'react';
import { extractYouTubeVideoId, isYouTubeVideoProvider } from '@/lib/utils/youtube-url';
import { CrossPlatformHlsPlayer } from './CrossPlatformHlsPlayer';
import { YouTubeUnlistedPlayer } from './YouTubeUnlistedPlayer';

export interface LessonVideoStageProps {
  lessonId: string;
  itemId?: string;
  courseId?: string;
  sourceUrlOrId: string;
  videoProvider?: 'cloudflare_r2' | 'youtube_unlisted' | string;
  title?: string;
  preferredThumbnailUrl?: string | null;
  showWatermark?: boolean;
  isInitiallyCompleted?: boolean;
  onLessonComplete?: (lessonId: string, watchedSeconds?: number) => void;
  onRefreshManifest?: () => Promise<string | null>;
}

function LessonVideoStageInner({
  lessonId,
  itemId,
  courseId,
  sourceUrlOrId,
  videoProvider,
  title,
  preferredThumbnailUrl,
  showWatermark = false,
  isInitiallyCompleted = false,
  onLessonComplete,
  onRefreshManifest,
}: LessonVideoStageProps) {
  const isYouTube = isYouTubeVideoProvider(sourceUrlOrId, videoProvider);
  const ytVideoId = isYouTube ? extractYouTubeVideoId(sourceUrlOrId) : null;

  if (isYouTube && ytVideoId) {
    return (
      <YouTubeUnlistedPlayer
        key={`yt-${lessonId}-${ytVideoId}`}
        videoId={ytVideoId}
        lessonId={lessonId}
        courseId={courseId}
        title={title}
        preferredThumbnailUrl={preferredThumbnailUrl}
        isInitiallyCompleted={isInitiallyCompleted}
        onLessonComplete={onLessonComplete}
      />
    );
  }

  return (
    <CrossPlatformHlsPlayer
      key={`hls-${lessonId}`}
      lessonId={lessonId}
      itemId={itemId}
      courseId={courseId}
      manifestUrl={sourceUrlOrId}
      title={title}
      showWatermark={showWatermark}
      onLessonComplete={onLessonComplete}
      onRefreshManifest={onRefreshManifest}
    />
  );
}

export const LessonVideoStage = memo(LessonVideoStageInner);
