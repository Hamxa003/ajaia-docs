import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const BackIcon = () => (
  <Icon>
    <path d="M16 10H4M9 5l-5 5 5 5" />
  </Icon>
);

export const LockIcon = () => (
  <Icon>
    <path d="M5.5 9h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM7 9V6.5a3 3 0 0 1 6 0V9" />
  </Icon>
);

export const GlobeIcon = () => (
  <Icon>
    <path d="M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M3 10h14M10 3c2.2 2 3 4.4 3 7s-.8 5-3 7c-2.2-2-3-4.4-3-7s.8-5 3-7" />
  </Icon>
);

export const HistoryIcon = () => (
  <Icon>
    <path d="M3.5 4v3.5H7M3.8 7.5a7 7 0 1 1-.7 3.5M10 6.5V10l2.5 1.5" />
  </Icon>
);

export const TrashIcon = () => (
  <Icon>
    <path d="M3.5 5.5h13M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5 5.5l.7 10a1.5 1.5 0 0 0 1.5 1.5h5.6a1.5 1.5 0 0 0 1.5-1.5l.7-10M8.5 9v4.5M11.5 9v4.5" />
  </Icon>
);

export const UndoIcon = ({ redo = false }: { redo?: boolean }) => (
  <Icon>
    <path
      d="M7 4 3.5 7.5 7 11M3.5 7.5H12a4 4 0 0 1 0 8H8"
      transform={redo ? "matrix(-1 0 0 1 20 0)" : undefined}
    />
  </Icon>
);
