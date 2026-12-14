export default function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <circle cx="20" cy="20" r="15.5" stroke="currentColor" strokeOpacity="0.35" />
      <circle cx="20" cy="20" r="3.2" stroke="currentColor" />
      <path d="M20 1.5v7M20 31.5v7M1.5 20h7M31.5 20h7" stroke="currentColor" strokeLinecap="round" />
      <path
        d="M27.5 12.5l4-4M12.5 12.5l-4-4M27.5 27.5l4 4M12.5 27.5l-4 4"
        stroke="currentColor"
        strokeOpacity="0.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
