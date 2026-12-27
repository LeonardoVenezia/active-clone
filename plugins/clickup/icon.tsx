export function ClickupIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="ClickUp"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>ClickUp</title>
      <path d="m4 15 8-6 8 6" />
      <path d="m4 20 8-5 8 5" />
      <circle cx="12" cy="5" r="2" />
    </svg>
  );
}
