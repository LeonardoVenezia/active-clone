export function KommoIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="Kommo logo"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>Kommo</title>
      <path d="M12 3 3 8v8l9 5 9-5V8l-9-5Z" strokeLinejoin="round" />
      <path d="M8 15V9l4 3 4-3v6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
