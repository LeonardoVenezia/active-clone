export function FacturamaIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="Facturama logo"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>Facturama</title>
      <path d="M6 3h9l4 4v14H6z" strokeLinejoin="round" />
      <path d="M15 3v4h4" strokeLinejoin="round" />
      <path d="M9 11h6M9 15h6M9 7h2" strokeLinecap="round" />
    </svg>
  );
}
