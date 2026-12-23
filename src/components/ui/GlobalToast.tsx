interface Props {
  text: string;
  kind: "info" | "success" | "error";
  /** Optional action button on the right (v17 — for paste-link import prompt etc.) */
  action?: {
    label: string;
    onClick: () => void;
  };
  /** Optional click handler on the whole toast (e.g. dismiss + act) */
  onClick?: () => void;
}

export function GlobalToast({ text, kind, action, onClick }: Props) {
  const clickable = !!onClick || !!action;
  return (
    <div
      onClick={onClick}
      className={`fixed top-12 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2 rounded-full text-[13px] font-medium text-white shadow-2xl toast-pop ${
        clickable ? "cursor-pointer" : ""
      }`}
      style={{
        background:
          kind === "success" ? "#34C759" :
          kind === "error" ? "#FF3B30" :
          "rgba(28,28,30,0.92)",
        boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
      }}
    >
      <span>{text}</span>
      {action && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            action.onClick();
          }}
          className="px-2.5 py-0.5 rounded-full text-[12px] font-semibold hover:brightness-110"
          style={{
            background: "rgba(255,255,255,0.22)",
            color: "white",
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
