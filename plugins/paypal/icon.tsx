export function PaypalIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-label="PayPal"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>PayPal</title>
      <path d="M7 20 9.5 4h5.2c2.4 0 3.8 1.3 3.4 3.6-.4 2.4-2.1 3.6-4.6 3.6h-2.4" />
      <path d="M11 20l2.4-8.8h2.3c2.3 0 3.7-1.2 4-3.4" />
    </svg>
  );
}
