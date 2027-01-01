/** Soft blue and lilac waves, drawn as plain shapes so phones stay cool and it prints clean. */
const LAYERS = [
  { d: 'M-80 90C220 130 420 210 760 250S1250 150 1520 120V620H-80Z', c: 'lilac', o: 0.95, t: -3 },
  { d: 'M-80 300C160 250 430 240 700 300S1180 420 1520 330V760H-80Z', c: 'sky', o: 0.9, t: -11 },
  { d: 'M-80 520C240 430 480 380 800 420S1130 400 1220 380 1400 340 1520 360V820H-80Z', c: 'crest', o: 0.95, t: -19 },
  { d: 'M-80 600C240 600 520 680 760 760S1040 850 1120 870 1400 800 1520 720V940H-80Z', c: 'sky', o: 1, t: -7 },
  { d: 'M-80 800C260 770 560 830 860 860S1300 880 1520 800V960H-80Z', c: 'crest', o: 0.75, t: -15 },
]

/** still: sits inside a frame instead of behind the whole page. */
export function Wave({ still }: { still?: boolean }) {
  return (
    <div aria-hidden className={`no-print pointer-events-none inset-0 overflow-hidden ${still ? 'absolute' : 'fixed'}`} style={{ background: 'linear-gradient(115deg, var(--color-sky), var(--color-lilac) 45%, var(--color-sky) 80%)' }}>
      <svg className="absolute inset-0 size-full" viewBox="0 0 1440 900" preserveAspectRatio="none">
        <defs>
          {LAYERS.map((l, i) => (
            <linearGradient key={i} id={`w${i}`} x1="0" y1="0" x2="0.12" y2="1">
              <stop offset="0" stopColor={`var(--color-${l.c})`} stopOpacity={l.o} />
              <stop offset="0.45" stopColor={`var(--color-${l.c})`} stopOpacity={l.o * 0.55} />
              <stop offset="1" stopColor={`var(--color-${l.c})`} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {LAYERS.map((l, i) => <path key={i} className="drift" style={{ animationDelay: `${l.t}s` }} d={l.d} fill={`url(#w${i})`} />)}
      </svg>
    </div>
  )
}
