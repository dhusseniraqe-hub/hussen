# ROADMAP — خارطة التنفيذ

كل مرحلة مستقلة وتنتهي بـ: Lint + Type Check + Unit Tests + DB/RLS Tests + Production Build + تحديث التوثيق.

| المرحلة | النطاق | الحالة |
|---|---|---|
| **Phase 1** | Project setup, architecture, full DB schema + RLS, authentication, roles, admin layout | ✅ منفّذة |
| Phase 2 | Customers, Orders, Services, Employees, Tasks (CRUD كامل) | ⏳ التالية |
| Phase 3 | Invoices, Payments, Expenses, Documents, Reports, Data Migration | ⏳ |
| Phase 4 | Student Portal, Service Requests, Quotations, Order Tracking, Chat (Realtime) | ⏳ |
| Phase 5 | Academic Search (OpenAlex/Crossref/S2/Unpaywall/PubMed), Reference Management, CSL | ⏳ |
| Phase 6 | AI Tools, RAG (pgvector), Subscriptions & usage limits | ⏳ |
| Phase 7 | Security review, E2E coverage, performance, Vercel deployment (بموافقة المالك) | ⏳ |

## Phase 1 — ما تم تسليمه

- [x] Next.js 16 App Router + TypeScript strict + Tailwind v4 + مكونات shadcn/ui (Radix).
- [x] i18n مخصص (عربي افتراضي RTL، إنجليزي LTR، هيكل كردي جاهز) مع اختبار تطابق المفاتيح.
- [x] الوضع الليلي/النهاري، خطوط IBM Plex Sans Arabic + Inter، ألوان الهوية.
- [x] **مخطط قاعدة البيانات الكامل** لكل الوحدات (31 جدولًا) مع FK وConstraints وIndexes وRLS وتريغرات (ترقيم تلقائي، سجل حالات، تدقيق، تحديث أرصدة الفواتير).
- [x] RBAC على 3 مستويات: Proxy (توجيه) + Server (`requirePermission`) + Database (RLS `has_permission`).
- [x] المصادقة: تسجيل، دخول، نسيت كلمة المرور، إعادة التعيين، تأكيد البريد، تسجيل الخروج.
- [x] Admin MFA (TOTP): تسجيل وتحقق، وإلزام AAL2 للوصول للوحة الإدارة.
- [x] Admin Layout: Sidebar قابل للطي، Command Palette (Ctrl/⌘+K)، Global Search حقيقي، تبديل اللغة والثيم.
- [x] صفحات Phase 1 العاملة: Dashboard (مؤشرات حقيقية من DB)، Users & Roles، Settings، Audit Log، Profile.
- [x] بوابة الطالب: Landing + Portal Home + Profile (البقية Phase 4).
- [x] PWA manifest + Service Worker أساسي.
- [x] اختبارات: Vitest (وحدات) + اختبارات قاعدة بيانات حقيقية لـ RLS/المدفوعات/العزل + Playwright (صفحات عامة وحماية المسارات).

## Phase 2 — الخطة
1. Customers: قائمة بفلترة وPagination خادمية، نموذج RHF+Zod، أرشفة، ملاحظات داخلية، ربط بحساب طالب.
2. Services + Service Prices: كتالوج وتسعير بحسب المرحلة الدراسية/عدد الصفحات/الاستعجال.
3. Orders: إنشاء/تعديل، آلة الحالات، سجل الحالات، الإسناد، نسبة الإنجاز.
4. Employees + Tasks: ملفات الموظفين، المهام، لوحة الإنتاجية.
5. اختبارات: CRUD + RLS لكل وحدة + E2E لمسار إنشاء الطلب.
