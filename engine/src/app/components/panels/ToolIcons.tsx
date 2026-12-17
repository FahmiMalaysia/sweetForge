/**
 * ToolIcons — custom editor transform-tool icons.
 * Vectorized from the designer's 2x2 icon sheet (pointer / move /
 * rotate / scale). Fill uses currentColor so buttons tint them on
 * hover / active exactly like the lucide icons they replace.
 */
import React from "react";

export function IconFree({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.38 21.84 18.56 20.29 18.60 20.07 13.95 13.41 14.38 13.14 18.38 12.14 19.60 11.64 5.51 2.71 4.40 2.16 4.52 3.65 7.90 19.85 8.17 19.84 11.50 15.17 16.06 21.62 16.38 21.84Z" fillRule="evenodd" clipRule="evenodd" />
    </svg>
  );
}


export function IconPos({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M11.94 21.84 12.47 21.34 15.13 17.91 15.04 17.78 12.92 17.75 12.82 17.58 12.86 12.85 17.65 12.83 17.70 14.97 17.81 15.20 21.69 12.03 21.40 11.63 17.81 8.73 17.65 11.12 12.92 11.16 12.82 11.06 12.83 6.32 15.14 6.16 12.80 3.06 11.94 2.16 8.80 6.16 11.18 6.32 11.12 11.14 6.39 11.16 6.25 11.06 6.22 8.93 6.06 8.81 2.47 11.73 2.31 12.03 6.06 15.14 6.24 14.97 6.24 13.01 6.39 12.80 11.12 12.81 11.19 17.58 10.96 17.75 9.00 17.75 8.85 17.91 11.94 21.84Z" fillRule="evenodd" clipRule="evenodd" />
    </svg>
  );
}


export function IconRotate({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.18 16.54 20.71 15.10 20.91 12.93 20.70 11.26 20.04 9.43 18.69 7.43 17.18 6.09 15.34 5.08 12.86 4.42 12.79 2.26 12.68 2.16 9.13 5.09 8.92 5.42 12.68 8.62 12.80 8.43 12.82 6.42 12.85 6.26 13.01 6.23 14.95 6.76 16.96 8.09 17.60 8.76 18.38 9.93 19.04 11.59 19.21 13.43 18.74 15.93 19.85 16.47 20.18 16.54ZM13.13 21.77 13.25 21.43 13.01 20.16 10.34 19.98 9.18 19.60 7.51 18.67 6.17 17.36 5.45 16.26 4.80 14.43 4.79 11.93 5.07 10.93 3.84 10.35 3.50 10.36 3.09 11.93 3.14 14.76 3.81 16.76 5.15 18.77 6.84 20.26 8.84 21.31 11.34 21.84 13.13 21.77Z" fillRule="evenodd" clipRule="evenodd" />
    </svg>
  );
}


export function IconScale({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.58 21.69 21.78 19.31 21.84 19.14 18.58 16.68 18.47 16.89 18.45 18.28 18.24 18.47 8.92 18.45 8.81 16.89 12.20 13.43 13.75 14.82 14.44 14.25 14.71 13.79 13.49 12.58 13.40 12.23 18.93 6.68 20.66 8.26 21.55 3.60 21.55 2.91 16.40 3.95 17.73 5.33 17.82 5.50 17.72 5.77 12.32 11.20 12.11 11.20 10.64 9.84 10.05 10.34 9.69 10.85 10.99 12.16 11.08 12.41 7.88 15.60 5.64 15.65 5.35 15.51 5.35 5.85 5.47 5.67 6.85 5.65 7.03 5.50 4.83 2.57 4.60 2.31 4.43 2.40 2.16 5.50 2.36 5.63 3.74 5.67 3.83 5.85 3.83 15.51 3.74 15.64 2.70 15.66 2.60 15.86 2.70 21.51 8.57 21.51 8.80 21.38 8.92 19.95 17.55 19.94 18.42 20.00 18.47 21.56 18.58 21.69ZM7.30 20.00 4.08 20.04 4.08 17.18 6.85 17.13 7.32 17.24 7.30 20.00Z" fillRule="evenodd" clipRule="evenodd" />
    </svg>
  );
}
