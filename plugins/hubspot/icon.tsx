export function HubspotIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="HubSpot"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>HubSpot</title>
      <circle cx="8" cy="16" r="3" />
      <circle cx="17" cy="8" r="2.5" />
      <path d="M10.5 14.5 15 10" />
      <path d="M8 5v8" />
    </svg>
  );
}
