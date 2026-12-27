export function PayuIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="PayU"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>PayU</title>
      <rect fill="#A6C307" height="20" rx="4" width="20" x="2" y="2" />
      <path
        d="M8 16.5v-9h3.2a2.8 2.8 0 0 1 0 5.6H8"
        stroke="#1F2A00"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
      />
    </svg>
  );
}
