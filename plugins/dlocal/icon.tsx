export function DlocalIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="dLocal"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>dLocal</title>
      <rect fill="#0B1220" height="20" rx="4" width="20" x="2" y="2" />
      <path
        d="M7 8v8M11 12h6M14 9l3 3-3 3"
        stroke="#5BE49B"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}
