-- =============================================================================
-- BAHITH — DEVELOPMENT SEED DATA ONLY
-- Applied by `supabase db reset` (local) and `npm run test:db`.
-- Never run against production. Production reference data (roles, permissions,
-- default office, default settings, default plans) lives in migrations.
-- =============================================================================

-- Dev convenience: do not force TOTP for staff locally. Production keeps the
-- migration default (true). Change from Admin → Settings.
update public.settings set value = 'false'
 where office_id = '00000000-0000-4000-8000-000000000001' and key = 'security.admin_mfa_required';

insert into public.universities (id, name_ar, name_en, city) values
  ('10000000-0000-4000-8000-000000000001', 'جامعة بغداد', 'University of Baghdad', 'بغداد'),
  ('10000000-0000-4000-8000-000000000002', 'الجامعة المستنصرية', 'Mustansiriyah University', 'بغداد'),
  ('10000000-0000-4000-8000-000000000003', 'الجامعة التكنولوجية', 'University of Technology', 'بغداد'),
  ('10000000-0000-4000-8000-000000000004', 'جامعة البصرة', 'University of Basrah', 'البصرة'),
  ('10000000-0000-4000-8000-000000000005', 'جامعة الموصل', 'University of Mosul', 'الموصل'),
  ('10000000-0000-4000-8000-000000000006', 'جامعة الكوفة', 'University of Kufa', 'النجف')
on conflict do nothing;

insert into public.departments (university_id, college, name_ar, name_en) values
  ('10000000-0000-4000-8000-000000000001', 'كلية التربية', 'قسم علوم القرآن', 'Quranic Sciences'),
  ('10000000-0000-4000-8000-000000000001', 'كلية الإدارة والاقتصاد', 'قسم إدارة الأعمال', 'Business Administration'),
  ('10000000-0000-4000-8000-000000000001', 'كلية الهندسة', 'قسم الهندسة المدنية', 'Civil Engineering'),
  ('10000000-0000-4000-8000-000000000002', 'كلية العلوم', 'قسم علوم الحاسوب', 'Computer Science'),
  ('10000000-0000-4000-8000-000000000002', 'كلية الآداب', 'قسم اللغة الإنكليزية', 'English Language'),
  ('10000000-0000-4000-8000-000000000003', 'هندسة الحاسوب', 'قسم هندسة البرمجيات', 'Software Engineering'),
  ('10000000-0000-4000-8000-000000000004', 'كلية الطب', 'فرع الصحة العامة', 'Public Health')
on conflict do nothing;

insert into public.services (slug, category, name_ar, name_en, description_ar, description_en, pricing_unit, base_price, estimated_days, sort_order)
values
  ('research-proposal', 'research', 'إعداد خطة بحث', 'Research proposal', 'مساعدة في صياغة خطة البحث ومشكلته وأهدافه ومنهجيته.', 'Support drafting the research plan, problem, objectives and methodology.', 'fixed', 150000, 7, 1),
  ('literature-review', 'research', 'تنظيم مراجعة الأدبيات', 'Literature review organization', 'جمع وتنظيم الدراسات السابقة من مصادر موثوقة.', 'Collecting and organizing prior studies from reliable sources.', 'per_page', 7000, 10, 2),
  ('statistical-analysis', 'analysis', 'التحليل الإحصائي', 'Statistical analysis', 'تحليل البيانات باستخدام SPSS أو R وتفسير النتائج.', 'Data analysis with SPSS or R and interpretation.', 'fixed', 200000, 7, 3),
  ('proofreading', 'language', 'التدقيق اللغوي', 'Proofreading', 'تدقيق لغوي وأكاديمي للنصوص العربية والإنجليزية.', 'Academic proofreading for Arabic and English texts.', 'per_page', 2000, 3, 4),
  ('academic-translation', 'language', 'الترجمة الأكاديمية', 'Academic translation', 'ترجمة أكاديمية متخصصة بين العربية والإنجليزية.', 'Specialized academic translation Arabic ⇄ English.', 'per_page', 5000, 5, 5),
  ('formatting-citations', 'formatting', 'التنسيق والتوثيق', 'Formatting & citations', 'تنسيق الرسالة وفق دليل الجامعة وتوثيق المراجع بنمط APA أو غيره.', 'Thesis formatting per university guide and reference styling.', 'fixed', 75000, 3, 6),
  ('presentation-design', 'design', 'تصميم عرض تقديمي', 'Presentation design', 'تصميم عرض تقديمي لمناقشة الرسالة أو السمنار.', 'Slides for defense or seminar.', 'fixed', 50000, 2, 7),
  ('printing-binding', 'office', 'الطباعة والتجليد', 'Printing & binding', 'طباعة وتجليد الرسائل والبحوث.', 'Printing and binding.', 'per_page', 250, 1, 8)
on conflict do nothing;

insert into public.service_prices (service_id, academic_level, unit_price, min_price)
select s.id, lvl.level::public.academic_level, s.base_price * lvl.mult, s.base_price
  from public.services s
 cross join (values ('bachelor', 1.0), ('master', 1.5), ('phd', 2.0)) as lvl(level, mult)
 where s.slug in ('research-proposal', 'statistical-analysis', 'literature-review');
