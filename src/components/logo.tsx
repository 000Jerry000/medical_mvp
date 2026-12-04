import { useId } from "react";

/**
 * サービスのロゴマーク: 揺れる波形（ストレス）がチェックマーク（確認・安心）へつながる意匠。
 * 色はブランドカラー（globals.css の brand-*）。favicon は src/app/icon.svg と同じ図形。
 */
export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  // 同じページに複数配置してもグラデーション ID が衝突しないようにする
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2a8c80" />
          <stop offset="1" stopColor="#1a5c54" />
        </linearGradient>
        <linearGradient id={`${id}st`} x1="13" y1="0" x2="22" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#acd8d2" />
          <stop offset="1" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="12" fill={`url(#${id}bg)`} />
      <path
        d="M8.5 24.5C11.5 17.5 15.5 17.5 18.5 24.5L23 31L39.5 15"
        fill="none"
        stroke={`url(#${id}st)`}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** ロゴマーク＋サービス名。compact では英字の副題を省く（ヘッダー用） */
export function Logo({ compact = false, hideNameOnMobile = false }: { compact?: boolean; hideNameOnMobile?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark className={compact ? "h-8 w-8 shrink-0" : "h-10 w-10 shrink-0"} />
      <span className={`${hideNameOnMobile ? "hidden sm:block" : "block"} leading-tight`}>
        <span className="block font-bold text-brand-900">ストレスチェック クラウド</span>
        {!compact && <span className="block text-[10px] font-semibold tracking-[0.2em] text-brand-600">STRESS CHECK CLOUD</span>}
      </span>
    </span>
  );
}
