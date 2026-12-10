'use client';

import React, { useState, useCallback } from 'react';
import { CourseBuilder } from './CourseBuilder';
import { ModuleAndLectureManager } from './ModuleAndLectureManager';
import { LessonItemManager } from './LessonItemManager';
import type { AdminCourse, AdminLesson } from './admin-types';

export function AdminCoursesWorkspace() {
  const [selectedCourse, setSelectedCourse] = useState<AdminCourse | null>(null);
  const [selectedLesson, setSelectedLesson] = useState<AdminLesson | null>(null);

  const handleSelectCourse = useCallback((course: AdminCourse) => {
    setSelectedCourse((prevCourse) => {
      if (prevCourse?.id !== course.id) {
        setSelectedLesson(null);
      }
      return course;
    });
  }, []);

  const handleCourseDeleted = useCallback((deletedId: string) => {
    setSelectedCourse((prevCourse) => {
      if (prevCourse?.id === deletedId) {
        setSelectedLesson(null);
        return null;
      }
      return prevCourse;
    });
  }, []);

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
          باني الكورسات والمناهج الدراسية 🧬
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-teal-200/70">
          إضافة وتسمية الكورسات، تنظيم الأبواب، ربط الكورس الشامل، وإدارة عناصر المحاضرات
        </p>
      </div>

      <CourseBuilder
        selectedCourseId={selectedCourse?.id}
        onSelectCourse={handleSelectCourse}
        onCourseDeleted={handleCourseDeleted}
      />

      {selectedCourse && (
        <div className="pt-4 border-t border-slate-200 dark:border-teal-500/20">
          <ModuleAndLectureManager
            course={selectedCourse}
            selectedLessonId={selectedLesson?.id}
            onSelectLesson={(lesson) => setSelectedLesson(lesson)}
          />
        </div>
      )}

      {selectedLesson && (
        <div className="pt-4 border-t border-slate-200 dark:border-teal-500/20">
          <LessonItemManager lesson={selectedLesson} courseId={selectedCourse?.id} />
        </div>
      )}
    </div>
  );
}
