-- ============================================================================
-- Seed Idempotent Test Exams & Homeworks (Arabic Biology Image-First Questions)
-- آمن لإعادة التشغيل عدة مرات بدون تكرار (Idempotent)
-- ============================================================================

DO $$
DECLARE
  v_demo_lesson_1 UUID := '568f1cfd-98a6-48cf-9472-5dd08fca1260';
  v_demo_lesson_2 UUID := '129b502e-3f0a-468b-a426-5c2570d135b9';
  v_ch1_lesson_2  UUID := '58e71e10-d902-437f-9320-5654e4a722ee';
  v_ch1_lesson_4  UUID := '26e7afc0-7e04-49e1-b7fa-7b221ce84385';

  v_q1_id  UUID := 'e0000001-0001-4000-8000-000000000001';
  v_hw1_id UUID := 'e0000001-0002-4000-8000-000000000002';
  v_q2_id  UUID := 'e0000002-0001-4000-8000-000000000001';
  v_hw2_id UUID := 'e0000002-0002-4000-8000-000000000002';
  v_q4_id  UUID := 'e0000004-0001-4000-8000-000000000001';
  v_hw4_id UUID := 'e0000004-0002-4000-8000-000000000002';

  v_live_hw2_id UUID := '334a2760-1059-4e10-bb8b-b6a1f118c5a2';
BEGIN
  -- 0. Bootstrap fallback course/module/demo lessons only on an empty DB (e.g. local test/staging)
  IF NOT EXISTS (SELECT 1 FROM public.lessons LIMIT 1) THEN
    INSERT INTO public.courses (id, title, description, price, is_free, is_published)
    VALUES (
      'df7de1db-415e-4196-baf4-42d127d3b3a2',
      'الكورس التجريبي المجاني — الدعامة والحركة (Test)',
      'كورس مجاني يحتوي على محاضرات واختبارات تجريبية للتأكد من عمل محرك الامتحانات.',
      0, true, true
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.modules (id, title, description)
    VALUES (
      '96708fd6-4f45-4548-89e5-8c6903fce5a6',
      'الباب الأول: الدعامة والحركة في الكائنات الحية (محاضرات الفيديو التجريبية)',
      'وحدة تجريبية شاملة بالشرح والكويز والواجب المصور'
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.course_modules_map (course_id, module_id, sort_order)
    VALUES ('df7de1db-415e-4196-baf4-42d127d3b3a2', '96708fd6-4f45-4548-89e5-8c6903fce5a6', 1)
    ON CONFLICT (course_id, module_id) DO NOTHING;

    INSERT INTO public.lessons (id, module_id, title, description, sort_order, required_pass_percentage)
    VALUES
      (v_demo_lesson_1, '96708fd6-4f45-4548-89e5-8c6903fce5a6', 'المحاضرة التجريبية (1): الدعامة في النبات', 'شرح الدعامة الفسيولوجية والتركيبية', 1, 50),
      (v_demo_lesson_2, '96708fd6-4f45-4548-89e5-8c6903fce5a6', 'المحاضرة التجريبية (2): الهيكل العظمي في الإنسان', 'شرح العمود الفقري والقفص الصدري والمفاصل', 2, 50)
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- 1. Seed Test Quiz + Test Homework for Demo Lesson 1 (568f1cfd-...)
  IF EXISTS (SELECT 1 FROM public.lessons WHERE id = v_demo_lesson_1 AND deleted_at IS NULL) THEN
    INSERT INTO public.exams (id, lesson_id, title, description, exam_type, duration_minutes, pass_percentage)
    VALUES (
      v_q1_id,
      v_demo_lesson_1,
      'كويز تجريبي (Test): الدعامة الفسيولوجية والتركيبية',
      'اختبار تجريبي (Test) من 4 أسئلة مصورة برسومات أحياء لقياس فهم الدعامة في النبات.',
      'quiz',
      15,
      50
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option, points, sort_order) VALUES
      ('f0000001-0001-4000-8000-000000000001', v_q1_id, '/images/questions/bio-q1.svg', 'تأثير الماء المقطر على ضغط الامتلاء والضغط الأسموزي للخلية النباتية', 'b', 1, 1),
      ('f0000001-0001-4000-8000-000000000002', v_q1_id, '/images/questions/bio-q2.svg', 'المادة المترسبة على السطح الخارجي لبشرة النبات لتقليل فقد الماء', 'c', 1, 2),
      ('f0000001-0001-4000-8000-000000000003', v_q1_id, '/images/questions/bio-q3.svg', 'ترتيب الفقرة العنقية المنصفة والفقرة المتصلة بالضلع العائم الثاني', 'a', 1, 3),
      ('f0000001-0001-4000-8000-000000000004', v_q1_id, '/images/questions/bio-q4.svg', 'العرض المباشر لتمزق وتر أخيل عند مفصل الكاحل', 'b', 1, 4)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.lesson_items (id, lesson_id, title, item_type, exam_id, duration_seconds, sort_order)
    VALUES ('10000001-0001-4000-8000-000000000001', v_demo_lesson_1, 'كويز تجريبي (Test): الدعامة الفسيولوجية والتركيبية', 'quiz', v_q1_id, 0, 3)
    ON CONFLICT (id) DO UPDATE SET exam_id = EXCLUDED.exam_id, lesson_id = EXCLUDED.lesson_id, deleted_at = NULL;

    INSERT INTO public.exams (id, lesson_id, title, description, exam_type, duration_minutes, pass_percentage)
    VALUES (
      v_hw1_id,
      v_demo_lesson_1,
      'واجب تجريبي (Test): تطبيقات الدعامة والهيكل العظمي',
      'واجب تجريبي (Test) من 4 أسئلة مصورة لتدريب الطالب على حل الواجبات ومراجعة الإجابات.',
      'homework',
      30,
      50
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option, points, sort_order) VALUES
      ('f0000001-0002-4000-8000-000000000001', v_hw1_id, '/images/questions/bio-hw1.svg', 'عدد العظام الكلي المكون للقفص الصدري في الإنسان البالغ', 'c', 1, 1),
      ('f0000001-0002-4000-8000-000000000002', v_hw1_id, '/images/questions/bio-hw2.svg', 'المناطق التي يقل طولها وقد تختفي أثناء الانقباض العضلي التام', 'b', 1, 2),
      ('f0000001-0002-4000-8000-000000000003', v_hw1_id, '/images/questions/bio-q1.svg', 'سلوك الفجوة العصارية في الماء المقطر', 'b', 1, 3),
      ('f0000001-0002-4000-8000-000000000004', v_hw1_id, '/images/questions/bio-q3.svg', 'أرقام الفقرات العنقية والظهرية في العمود الفقري', 'a', 1, 4)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.lesson_items (id, lesson_id, title, item_type, exam_id, duration_seconds, sort_order)
    VALUES ('10000001-0002-4000-8000-000000000002', v_demo_lesson_1, 'واجب تجريبي (Test): تطبيقات الدعامة والهيكل العظمي', 'homework', v_hw1_id, 0, 4)
    ON CONFLICT (id) DO UPDATE SET exam_id = EXCLUDED.exam_id, lesson_id = EXCLUDED.lesson_id, deleted_at = NULL;
  END IF;

  -- 2. Seed Test Quiz + Test Homework for Demo Lesson 2 (129b502e-...)
  IF EXISTS (SELECT 1 FROM public.lessons WHERE id = v_demo_lesson_2 AND deleted_at IS NULL) THEN
    INSERT INTO public.exams (id, lesson_id, title, description, exam_type, duration_minutes, pass_percentage)
    VALUES (
      v_q2_id,
      v_demo_lesson_2,
      'كويز تجريبي (Test): الهيكل العظمي والمفاصل',
      'كويز تجريبي (Test) لقياس فهم العمود الفقري والأوتار والمفاصل.',
      'quiz',
      15,
      50
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option, points, sort_order) VALUES
      ('f0000002-0001-4000-8000-000000000001', v_q2_id, '/images/questions/bio-q3.svg', 'تحديد الفقرة العنقية المنصفة والفقرة المتصلة بالضلع العائم الثاني', 'a', 1, 1),
      ('f0000002-0001-4000-8000-000000000002', v_q2_id, '/images/questions/bio-q4.svg', 'النتيجة المباشرة لتمزق وتر أخيل', 'b', 1, 2),
      ('f0000002-0001-4000-8000-000000000003', v_q2_id, '/images/questions/bio-hw1.svg', 'حساب مجموع عظام القفص الصدري', 'c', 1, 3)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.lesson_items (id, lesson_id, title, item_type, exam_id, duration_seconds, sort_order)
    VALUES ('10000002-0001-4000-8000-000000000001', v_demo_lesson_2, 'كويز تجريبي (Test): الهيكل العظمي والمفاصل', 'quiz', v_q2_id, 0, 3)
    ON CONFLICT (id) DO UPDATE SET exam_id = EXCLUDED.exam_id, lesson_id = EXCLUDED.lesson_id, deleted_at = NULL;

    INSERT INTO public.exams (id, lesson_id, title, description, exam_type, duration_minutes, pass_percentage)
    VALUES (
      v_hw2_id,
      v_demo_lesson_2,
      'واجب تجريبي (Test): الانقباض العضلي والقفص الصدري',
      'واجب تجريبي (Test) على الانقباض العضلي والهيكل المحوري.',
      'homework',
      30,
      50
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option, points, sort_order) VALUES
      ('f0000002-0002-4000-8000-000000000001', v_hw2_id, '/images/questions/bio-hw1.svg', 'إجمالي عظام القفص الصدري', 'c', 1, 1),
      ('f0000002-0002-4000-8000-000000000002', v_hw2_id, '/images/questions/bio-hw2.svg', 'تغيرات مناطق الساركومير أثناء الانقباض التام', 'b', 1, 2),
      ('f0000002-0002-4000-8000-000000000003', v_hw2_id, '/images/questions/bio-q2.svg', 'طبقة الكيوتين والدعامة التركيبية', 'c', 1, 3)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.lesson_items (id, lesson_id, title, item_type, exam_id, duration_seconds, sort_order)
    VALUES ('10000002-0002-4000-8000-000000000002', v_demo_lesson_2, 'واجب تجريبي (Test): الانقباض العضلي والقفص الصدري', 'homework', v_hw2_id, 0, 4)
    ON CONFLICT (id) DO UPDATE SET exam_id = EXCLUDED.exam_id, lesson_id = EXCLUDED.lesson_id, deleted_at = NULL;
  END IF;

  -- 3. Repair mis-attached Lesson 2 / Lesson 4 items & populate empty HW (334a2760-...) on live DB
  IF EXISTS (SELECT 1 FROM public.lessons WHERE id = v_ch1_lesson_2 AND deleted_at IS NULL) THEN
    UPDATE public.lesson_items
    SET lesson_id = v_ch1_lesson_2
    WHERE id IN ('b9088902-4475-45dc-96b4-6d4d2800547c', '89f85ec1-feba-4cd6-8ce0-615f1386583e')
      AND lesson_id <> v_ch1_lesson_2;
  END IF;

  IF EXISTS (SELECT 1 FROM public.exams WHERE id = v_live_hw2_id AND deleted_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.exam_questions WHERE exam_id = v_live_hw2_id AND deleted_at IS NULL) THEN
    INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option, points, sort_order) VALUES
      ('f0000003-0002-4000-8000-000000000001', v_live_hw2_id, '/images/questions/bio-q3.svg', 'فقرات العمود الفقري والضلع العائم الثاني', 'a', 1, 1),
      ('f0000003-0002-4000-8000-000000000002', v_live_hw2_id, '/images/questions/bio-hw1.svg', 'العدد الكلي لعظام القفص الصدري', 'c', 1, 2),
      ('f0000003-0002-4000-8000-000000000003', v_live_hw2_id, '/images/questions/bio-q4.svg', 'تمزق وتر أخيل في مفصل الكاحل', 'b', 1, 3)
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF EXISTS (SELECT 1 FROM public.lessons WHERE id = v_ch1_lesson_4 AND deleted_at IS NULL) THEN
    IF NOT EXISTS (SELECT 1 FROM public.exams WHERE lesson_id = v_ch1_lesson_4 AND exam_type = 'quiz' AND deleted_at IS NULL) THEN
      INSERT INTO public.exams (id, lesson_id, title, description, exam_type, duration_minutes, pass_percentage)
      VALUES (v_q4_id, v_ch1_lesson_4, 'كويز تجريبي (Test): مراجعة الحركة في الإنسان', 'اختبار تجريبي (Test) على الانقباض العضلي والوحدة الحركية.', 'quiz', 15, 50)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option, points, sort_order) VALUES
        ('f0000004-0001-4000-8000-000000000001', v_q4_id, '/images/questions/bio-hw2.svg', 'تغيرات المنطقة شبه المضيئة H أثناء الانقباض', 'b', 1, 1),
        ('f0000004-0001-4000-8000-000000000002', v_q4_id, '/images/questions/bio-q4.svg', 'دور وتر أخيل والعضلة التوأمية', 'b', 1, 2),
        ('f0000004-0001-4000-8000-000000000003', v_q4_id, '/images/questions/bio-q3.svg', 'ترقيم الفقرات العنقية والظهرية', 'a', 1, 3)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.lesson_items (id, lesson_id, title, item_type, exam_id, duration_seconds, sort_order)
      VALUES ('10000004-0001-4000-8000-000000000001', v_ch1_lesson_4, 'كويز تجريبي (Test): مراجعة الحركة في الإنسان', 'quiz', v_q4_id, 0, 2)
      ON CONFLICT (id) DO UPDATE SET exam_id = EXCLUDED.exam_id, lesson_id = EXCLUDED.lesson_id, deleted_at = NULL;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.exams WHERE lesson_id = v_ch1_lesson_4 AND exam_type = 'homework' AND deleted_at IS NULL) THEN
      INSERT INTO public.exams (id, lesson_id, title, description, exam_type, duration_minutes, pass_percentage)
      VALUES (v_hw4_id, v_ch1_lesson_4, 'واجب تجريبي (Test): تدريبات شاملة على الدعامة والحركة', 'واجب تجريبي (Test) شامل على الباب الأول.', 'homework', 30, 50)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.exam_questions (id, exam_id, image_url, question_text, correct_option, points, sort_order) VALUES
        ('f0000004-0002-4000-8000-000000000001', v_hw4_id, '/images/questions/bio-q1.svg', 'الضغط الأسموزي وضغط الامتلاء في الخلية النباتية', 'b', 1, 1),
        ('f0000004-0002-4000-8000-000000000002', v_hw4_id, '/images/questions/bio-q2.svg', 'الدعامة التركيبية بالكيوتين', 'c', 1, 2),
        ('f0000004-0002-4000-8000-000000000003', v_hw4_id, '/images/questions/bio-hw1.svg', 'مجموع عظام القفص الصدري', 'c', 1, 3)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.lesson_items (id, lesson_id, title, item_type, exam_id, duration_seconds, sort_order)
      VALUES ('10000004-0002-4000-8000-000000000002', v_ch1_lesson_4, 'واجب تجريبي (Test): تدريبات شاملة على الدعامة والحركة', 'homework', v_hw4_id, 0, 3)
      ON CONFLICT (id) DO UPDATE SET exam_id = EXCLUDED.exam_id, lesson_id = EXCLUDED.lesson_id, deleted_at = NULL;
    END IF;
  END IF;

  -- 4. Upgrade legacy placeholder image_url ('/images/teacher-circle.png') to matching real question SVGs
  UPDATE public.exam_questions SET image_url = '/images/questions/bio-q1.svg' WHERE id IN ('5d621704-d8ae-469d-b721-b3f73da8ba4e', '422dfefb-1dc5-411b-960d-3e6e3acb3f3a') AND image_url = '/images/teacher-circle.png';
  UPDATE public.exam_questions SET image_url = '/images/questions/bio-q4.svg' WHERE id IN ('ff059ce2-1b51-479e-a0f1-4325610628b6', 'b5627040-9999-4a33-82fe-2c7c4497fcbf') AND image_url = '/images/teacher-circle.png';
  UPDATE public.exam_questions SET image_url = '/images/questions/bio-q2.svg' WHERE id IN ('83d30c28-4e58-4095-83d3-1dea387b36db', 'ff80321e-62f1-4fac-be50-afcdaf8f5dcd') AND image_url = '/images/teacher-circle.png';
  UPDATE public.exam_questions SET image_url = '/images/questions/bio-hw2.svg' WHERE id IN ('9c857d8a-5cc2-455a-b5bc-01b53f597df1', '1d3e442b-6933-4b8c-a3df-80b81f42b2f6') AND image_url = '/images/teacher-circle.png';
  UPDATE public.exam_questions SET image_url = '/images/questions/bio-hw1.svg' WHERE id = '7df84e45-6430-4ee8-959e-1911a020929d' AND image_url = '/images/teacher-circle.png';
END $$;
