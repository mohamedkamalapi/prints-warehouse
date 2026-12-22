#!/usr/bin/env bash
# بناء التطبيق ورفعه على فرع gh-pages
set -e
[ -f .env ] || { echo "ملف .env غير موجود — انسخ .env.example وضع بيانات سوبابيز"; exit 1; }
set -a; . ./.env; set +a
npm run build
cd dist
git init -q 2>/dev/null || true
git add -A
git commit -q -m "deploy $(date +%Y-%m-%dT%H:%M)" || true
git push -f "$(cd .. && git remote get-url origin 2>/dev/null || echo "$DEPLOY_REMOTE")" HEAD:gh-pages
cd ..
echo "تم النشر على فرع gh-pages"
