// Inline SVG icon set ported from the prototype (stroke icons, currentColor).

const PATHS: Record<string, string> = {
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  external: '<path d="M14 4h6v6m0-6L10 14m-1-9H5v14h14v-4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3v4l10 10v4M17 3v4L7 17v4"/>',
  wallet: '<path d="M19 7H5a2 2 0 0 1 0-4h13v4M4 7v13h16V7m-1 5h-5v4h5"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6z"/><path d="m8 11 3 3 5-5"/>',
  bot: '<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 3v4M2 11v5m20-5v5M8 12h.01M16 12h.01M8 16h8"/>',
  file: '<path d="M5 3h9l5 5v13H5zm9 0v6h5M8 13h8m-8 4h5"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  alert: '<path d="m12 3 10 18H2zM12 9v5m0 3h.01"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="1"/><path d="M16 8V3H3v13h5"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[name] ?? PATHS.file }}
    />
  );
}

// The guild doorway + hourglass mark (independent project branding).
export function Logo() {
  return (
    <svg viewBox="0 0 34 40" fill="none" aria-hidden="true">
      <path
        d="M3 37V15L17 4l14 11v22H3Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M10 37V20a7 7 0 0 1 14 0v17M12 21h10M12 31h10m-9-10v3l8 7m0-10v3l-8 7"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path d="M0 37h34M17 0v6" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
