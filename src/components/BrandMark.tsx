export function BrandMark({ size = 34, title }: { size?: number; title?: string }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <rect width="64" height="64" rx="16" fill="#163C34" />
      <path d="M11 11h21v21a21 21 0 0 1-21 21Z" fill="#E4A72F" />
      <path d="M32 11h21v21H32Z" fill="#F4F2E9" />
      <path d="M32 32h21v21H32Z" fill="#9AA88F" />
      <path d="M11 32h21v21H11Z" fill="#D5624B" />
    </svg>
  );
}

export function BrandLockup({ subtitle = true, compact = false }: { subtitle?: boolean; compact?: boolean }) {
  return (
    <span className={`brand-lockup ${compact ? 'brand-lockup--compact' : ''}`}>
      <BrandMark size={compact ? 30 : 34} />
      <span className="brand-lockup__copy">
        <span className="brand-lockup__name">织格</span>
        {subtitle ? <span className="brand-lockup__sub">拼花工作室</span> : null}
      </span>
    </span>
  );
}
