// Small inline icons, sized by font-size (1em) and coloured by currentColor.

export function DryIcon({ className }) {
  // A raindrop with a line through it.
  return (
    <svg className={className} viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
      <path
        d="M12 3.2c-.3 0-.6.2-.8.4C9.6 5.8 6 10.6 6 14a6 6 0 0 0 12 0c0-3.4-3.6-8.2-5.2-10.4a1 1 0 0 0-.8-.4Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function HeatIcon({ className }) {
  // A thermometer.
  return (
    <svg className={className} viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
      <path
        d="M10 4.5a2 2 0 1 1 4 0v9.3a4 4 0 1 1-4 0Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="17" r="1.8" fill="currentColor" />
      <path d="M12 15V9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function TypeIcon({ type, className }) {
  return type === "dry" ? <DryIcon className={className} /> : <HeatIcon className={className} />;
}

export function CheckIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
      <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
