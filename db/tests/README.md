# اختبار محلي للـSQL (بدون سوبابيز)

يشغّل `01_schema.sql` و`02_seed.sql` على Postgres محلي (WASM) للتأكد أن الجداول والدوال والسياسات سليمة قبل رفعها على سوبابيز.

```bash
npm i -D @electric-sql/pglite
node db/tests/pgtest-seed.mjs     # ينشئ الجداول + البيانات التجريبية
node db/tests/pgtest-logic.mjs    # يعتمد/يلغي مستندات ويتحقق من الأرصدة
node db/tests/pgtest-rls.mjs      # يتحقق من سياسات RLS لكل دور
```

> في الاختبار المحلي نُعرّف `auth.uid()` و`crypt()` و`gen_salt()` بدائل، لأن سوبابيز يوفّرها أصلًا.
