export function TrelloIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="Trello"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>Trello</title>
      <rect height="16" rx="2" width="18" x="3" y="4" />
      <rect height="9" rx="1" width="4.5" x="6.5" y="7" />
      <rect height="6" rx="1" width="4.5" x="13" y="7" />
    </svg>
  );
}
