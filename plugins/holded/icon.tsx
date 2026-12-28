export function HoldedIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="Holded"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>Holded</title>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9 8v8M15 8v8M9 12h6" />
    </svg>
  );
}
