# PRD — BAHITH | بحث

> وثيقة متطلبات المنتج. الحالة: **Phase 1 منفّذة**. آخر تحديث: 2026-12-02.

## 1. الرؤية

منصة سحابية لإدارة مكتب خدمات طلابية وأكاديمية وبحث علمي لطلبة الجامعات والدراسات العليا في العراق، تجمع:

1. **لوحة إدارة خاصة (Admin Dashboard)** لإدارة المكتب: العملاء، الطلبات، المالية، الموظفين، الملفات، المكتبة البحثية، التقارير.
2. **بوابة الطالب العامة (Student Portal)** لطلب الخدمات المدفوعة ومتابعتها والوصول إلى أدوات البحث العلمي والذكاء الاصطناعي.

الواجهتان تعملان على قاعدة بيانات واحدة (Supabase PostgreSQL) مع عزل صارم للبيانات عبر RLS والتحقق على الخادم.

## 2. المستخدمون والأدوار

| الدور | الكود | الوصف |
|---|---|---|
| Super Admin | `super_admin` | مالك النظام، كل الصلاحيات، إدارة الأدوار والإعدادات |
| Office Manager | `office_manager` | إدارة المكتب اليومية، كل الوحدات التشغيلية والمالية عدا إدارة الأدوار العليا |
| Employee | `employee` | تنفيذ الطلبات والمهام المسندة إليه، قراءة العملاء |
| Accountant | `accountant` | الفواتير والمدفوعات والمصروفات والتقارير المالية |
| Academic Specialist | `academic_specialist` | التنفيذ الأكاديمي، المكتبة البحثية، مراجعة الجودة |
| Student | `student` | عميل البوابة: يطلب الخدمات ويتابع طلباته فقط |
| Researcher | `researcher` | مستخدم أدوات البحث والاشتراكات، ويمكنه طلب الخدمات |

مصفوفة الصلاحيات التفصيلية في [`SECURITY.md`](./SECURITY.md#rbac-matrix) ومُعرّفة في الكود `src/lib/auth/permissions.ts` وفي قاعدة البيانات (جدول `role_permissions`).

## 3. المتطلبات الوظيفية (حسب الوحدة)

### 3.1 لوحة الإدارة
- **Dashboard**: إجمالي العملاء، الطلبات، الإيرادات، المصروفات، الأرباح، المتبقي، الطلبات المتأخرة، مخططات أداء.
- **Customers**: CRUD + أرشفة، بيانات الاتصال، الجامعة، القسم، المرحلة الدراسية، سجل المعاملات، الملفات، ملاحظات داخلية (غير مرئية للطالب).
- **Orders**: رقم تلقائي `ORD-YYYY-000001`، نوع الخدمة، التواريخ، الموظف المسؤول، الأولوية، التفاصيل، السعر، العربون، المتبقي (محسوب)، نسبة الإنجاز، سجل الحالات.
  - الحالات: `new → quotation → awaiting_payment → in_progress → under_review → revision → ready_for_delivery → completed` و`cancelled`. الانتقالات المسموحة مُعرّفة في قاعدة البيانات والكود.
- **Finance**: فواتير، مدفوعات (idempotent، غير قابلة للحذف، تصحيح عبر قيد عكسي)، عربون، مصروفات، مستحقات، رواتب، كشوف حساب، تقارير.
- **Employees**: مهام، توزيع الطلبات، إنتاجية، تقييم داخلي.
- **Documents**: PDF/DOCX/XLSX/صور، إصدارات متعددة، تصنيف، بحث في البيانات الوصفية، أرشفة، تنزيل عبر Signed URLs.
- **Research Library**: مصادر داخلية (`internal`) منفصلة عن المصادر العامة (`public`).
- **Calendar**, **Reports** (PDF/Excel), **Data Migration** (Excel/CSV مع معاينة وكشف تكرار).

### 3.2 بوابة الطالب
Landing, Login/Register, Dashboard, Services Catalog/Details, Request Form, Price Calculator, Quotations, Order Tracking, Order Chat, Files, Invoices/Payments, Research Search, Workspace, Saved References, AI Tools, Plans, Notifications, Profile, Help Center.

**الرحلة الأساسية:** طلب خدمة ← رفع ملفات ← استلام عرض سعر ← الموافقة ← دفع العربون (تحقق خادمي) ← متابعة التنفيذ ← طلب تعديل ← استلام الملفات النهائية.

### 3.3 محرك البحث الأكاديمي
تكامل OpenAlex, Crossref, Semantic Scholar, Unpaywall, PubMed عبر Adapters. إزالة التكرار (DOI ثم عنوان مُطبّع)، Pagination، Cache، Rate limit، معالجة أخطاء. **لا اختلاق لأي مرجع أو DOI**، ولا تجاوز لقيود الوصول.

### 3.4 مساعد البحث بالذكاء الاصطناعي
طبقة `AIProvider` مجرّدة (Claude أولًا). أدوات تدريجية (تلخيص، أسئلة بحث، فجوات، ترجمة، تدقيق، كلمات مفتاحية، مراجعة أدبيات، منهجية، تحقق مراجع، Chat with PDF، توليد استشهادات، مخطط بحث). RAG مع أرقام الصفحات. تتبّع الاستخدام وحدود لكل خطة. دعم النزاهة الأكاديمية.

### 3.5 التوثيق والاستشهاد
APA 7, MLA, Harvard, Chicago, IEEE, Vancouver عبر CSL؛ تصدير BibTeX/RIS/CSV.

### 3.6 المدفوعات والاشتراكات
واجهة `PaymentProvider` (ZainCash, Qi Card, Vee Pay, Bank Transfer, Manual). تحقق توقيع Webhooks وحالة الدفع على الخادم فقط. خطط Free/Researcher/Pro قابلة للتعديل من الإدارة.

## 4. المتطلبات غير الوظيفية
- العربية افتراضية (RTL)، الإنجليزية (LTR)، الكردية قابلة للإضافة (هيكل جاهز).
- العملة IQD، المنطقة الزمنية `Asia/Baghdad`.
- وضع ليلي/نهاري، Responsive، Accessibility (WCAG 2.1 AA كهدف).
- الخطوط: IBM Plex Sans Arabic للعربية، Inter للإنجليزية.
- الألوان: Primary `#0F172A`، Secondary `#0D9488`، Accent `#D4AF37`، Background `#F1F5F9`.
- جاهزية تعدد المكاتب (Multi-Tenancy): كل جدول تشغيلي يحمل `office_id`.
- الأمان: انظر [`SECURITY.md`](./SECURITY.md).

## 5. خارج النطاق الحالي
- الدفع الحقيقي بمفاتيح إنتاج (Adapters بوضع اختبار معلن فقط حتى موافقة المالك).
- النشر إلى الإنتاج دون موافقة المالك.

## 6. معايير القبول لكل مرحلة
- كل زر مرتبط بوظيفة حقيقية؛ الوحدات غير المنفذة تظهر معطّلة مع وسم المرحلة.
- كل CRUD مرتبط بقاعدة البيانات مع RLS.
- Loading / Empty / Error states.
- `npm run lint && npm run typecheck && npm test && npm run test:db && npm run build` ناجحة.
