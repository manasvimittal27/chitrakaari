/** Decorative inline SVG (no network request): a simple folk-art lotus inside a dotted border. */
export function RangoliMotif({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" className={className}>
      <circle
        cx="100"
        cy="100"
        r="92"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="2 8"
        strokeLinecap="round"
      />
      <circle cx="100" cy="100" r="78" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          d="M100 100 C 88 78, 88 52, 100 34 C 112 52, 112 78, 100 100 Z"
          fill="var(--turmeric)"
          fillOpacity="0.85"
          stroke="currentColor"
          strokeWidth="1.5"
          transform={`rotate(${i * 45} 100 100)`}
        />
      ))}
      <circle
        cx="100"
        cy="100"
        r="14"
        fill="var(--primary)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="100" cy="100" r="5" fill="var(--background)" />
    </svg>
  );
}
