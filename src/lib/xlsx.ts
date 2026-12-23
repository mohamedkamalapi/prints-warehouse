// تحميل مكتبة Excel عند الحاجة فقط (مش جزء من الحزمة الأساسية)
export async function getXLSX() {
  return await import('xlsx')
}
