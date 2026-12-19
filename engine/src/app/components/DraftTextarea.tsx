"use client";

import { useEffect, useRef, useState } from "react";

/** Keep multi-line editor input local while the parent accepts only valid drafts. */
export function DraftTextarea({
  value,
  onChange,
  className,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  ariaLabel: string;
}) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (document.activeElement !== ref.current) setDraft(value);
  }, [value]);

  return (
    <textarea
      ref={ref}
      aria-label={ariaLabel}
      aria-invalid={draft !== value || undefined}
      value={draft}
      placeholder={placeholder}
      className={className}
      onChange={(event) => {
        const next = event.currentTarget.value;
        setDraft(next);
        onChange(next);
      }}
    />
  );
}
