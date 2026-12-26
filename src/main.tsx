import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App'

// تسجيل خدمة العمل حتى يفتح التطبيق من غير نت ويقبل التثبيت
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
      .then((reg) => reg.update()).catch(() => { /* تجاهل */ })
    // ملاحظة: مفيش إعادة تحميل تلقائية عند تغيير خدمة العمل — الريفريش بيحدّث البيانات في مكانها
    // وإعادة التحميل بتعمل وميض يقفل الشاشة على المستخدم.
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
