import { useEffect, useRef, useState } from "react";

interface Props {
  title: string;
  message?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

export function PromptDialog({
  title,
  message,
  placeholder,
  defaultValue = "",
  confirmText = "确定",
  cancelText = "取消",
  onConfirm,
  onCancel,
}: Props) {
  const [value, setValue] = useState(defaultValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const submit = () => {
    if (value.trim()) onConfirm(value.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={onCancel}
    >
      <div
        className="modal-pop w-[420px] rounded-2xl p-5 shadow-2xl"
        style={{ background: "var(--bg-primary)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-[16px] font-semibold mb-1">{title}</h3>
        {message && (
          <p className="text-[12px] opacity-70 mb-3">{message}</p>
        )}
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder={placeholder}
          className="w-full h-10 px-3 rounded-lg outline-none text-[14px] mb-4"
          style={{ background: "var(--bg-input)", color: "var(--fg-primary)" }}
        />
        <div className="flex gap-2 justify-end">
          <button
            onClick={onCancel}
            className="h-8 px-4 text-[13px] rounded-md"
            style={{
              background: "var(--bg-subtle)",
              color: "inherit",
            }}
          >
            {cancelText}
          </button>
          <button
            onClick={submit}
            disabled={!value.trim()}
            className="h-8 px-4 text-[13px] font-medium rounded-md text-white disabled:opacity-40"
            style={{ background: "#007AFF" }}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
