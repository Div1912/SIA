import { NAME } from '../name'

/** A price tag, drawn with one line like the rest of the icons. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="8" strokeLinejoin="round" aria-hidden>
      <path d="M50 6 88 36V94H12V36Z" />
      <circle cx="50" cy="38" r="6" />
    </svg>
  )
}

export const Logo = ({ size = 20 }: { size?: number }) => (
  <span className="flex items-center gap-2.5">
    <Mark size={size} />
    <span className="text-[15px] font-semibold tracking-tight">{NAME}</span>
  </span>
)
