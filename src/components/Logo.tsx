/* شعار التطبيق — حزمة أوراق مطبوعة على الأخضر */
export function Logo({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label="شعار مخزن المطبوعات">
      <defs>
        <linearGradient id="lg-brand" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#12633F" />
          <stop offset="100%" stopColor="#0B3D26" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill="url(#lg-brand)" />
      {/* الورقة الخلفية */}
      <rect x="25" y="12" width="24" height="30" rx="4" fill="#FFFFFF" opacity=".35" transform="rotate(8 37 27)" />
      {/* الورقة الأمامية */}
      <rect x="16" y="17" width="28" height="34" rx="4.5" fill="#FFFFFF" />
      <rect x="22" y="25" width="16" height="3" rx="1.5" fill="#0F5132" opacity=".75" />
      <rect x="22" y="32" width="16" height="3" rx="1.5" fill="#0F5132" opacity=".55" />
      <rect x="22" y="39" width="9" height="3" rx="1.5" fill="#0F5132" opacity=".35" />
      {/* شريط ذهبي */}
      <path d="M16 46.5h28V49a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2v-2.5z" fill="#C9A227" />
    </svg>
  )
}
