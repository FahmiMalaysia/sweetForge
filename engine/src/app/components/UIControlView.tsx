"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import type { UIControlConfig } from "@/lib/types";
import * as Popover from "@radix-ui/react-popover";

/** Renders a single raw UI primitive; appearance comes only from its config. */
export function UIControlView({
  config,
  onChange,
  onFocus,
  onBlur,
  onSubmit,
  interactive = true,
}: {
  config: UIControlConfig;
  onChange?: (value: string | boolean) => void;
  /** Runtime script events (v2.0.14) — ui_focus / ui_blur / ui_submit. */
  onFocus?: () => void;
  onBlur?: () => void;
  /** Text input confirmed (Enter key). */
  onSubmit?: () => void;
  interactive?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [value, setValue] = useState<string | boolean>(config.value);
  const [open, setOpen] = useState(false);
  const change = (next: string | boolean) => { setValue(next); onChange?.(next); };
  const options = config.options || [];
  const numeric = (raw: unknown, fallback: number) => raw === "" || raw == null || !Number.isFinite(Number(raw)) ? fallback : Number(raw);
  const style: CSSProperties = {
    boxSizing: "border-box",
    width: "100%",
    height: "100%",
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: numeric(config.contentGap, 8),
    overflow: "visible",
    padding: numeric(config.padding, 8),
    color: config.textColor,
    background: hovered ? config.hoverColor : config.backgroundColor,
    border: `${Math.max(0, numeric(config.borderWidth, 1))}px solid ${config.borderColor}`,
    borderRadius: Math.max(0, numeric(config.cornerRadius, 4)),
    opacity: Math.max(0, Math.min(1, numeric(config.opacity, 1))),
    fontFamily: config.fontFamily,
    fontSize: Math.max(1, numeric(config.fontSize, 14)),
    fontWeight: config.fontWeight || "400",
    textAlign: config.textAlign || "center",
    lineHeight: 1.2,
    cursor: interactive ? "pointer" : "default",
    position: "relative",
    pointerEvents: interactive ? "auto" : "none",
  };
  const childStyle: CSSProperties = {
    boxSizing: "border-box",
    minWidth: 0,
    color: config.textColor,
    font: "inherit",
    background: "transparent",
    border: 0,
    outline: 0,
  };
  const onEnter = () => interactive && setHovered(true);
  const onLeave = () => setHovered(false);
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

  if (config.kind === "toggle") {
    const checked = Boolean(value);
    return (
      <div className="game-ui-control" style={style} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        {config.label && <span style={{ flex: 1 }}>{config.label}</span>}
        <button type="button" role="switch" aria-checked={checked} disabled={!interactive || !!config.disabled}
          onClick={() => change(!checked)}
          style={{ width: numeric(config.toggleWidth, 34), height: numeric(config.toggleHeight, 20), padding: numeric(config.toggleInset, 2), border: 0, borderRadius: numeric(config.toggleRadius, 99), background: checked ? config.accentColor : config.disabledColor, cursor: interactive ? "pointer" : "default" }}>
          <span style={{ display: "block", width: numeric(config.toggleKnobSize, 16), height: numeric(config.toggleKnobSize, 16), borderRadius: numeric(config.toggleRadius, 99), background: config.knobColor || config.textColor, transform: checked ? `translateX(${Math.max(0, numeric(config.toggleWidth, 34) - numeric(config.toggleKnobSize, 16) - 2 * numeric(config.toggleInset, 2))}px)` : "translateX(0)", transition: "transform 120ms" }} />
        </button>
      </div>
    );
  }

  if (config.kind === "text_input") {
    const inputStyle: CSSProperties = { ...childStyle, flex: 1, width: "100%", height: "100%", color: config.textColor };
    return (
      <div className="game-ui-control" style={{ ...style, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <input aria-label={config.label || "Text input"} disabled={!interactive || !!config.disabled} value={String(value ?? "")}
          placeholder={config.placeholder} onChange={(e) => change(e.target.value)}
          onFocus={() => { if (interactive) onFocus?.(); }}
          onBlur={() => { if (interactive) onBlur?.(); }}
          onKeyDown={(e) => { if (interactive && (e.key === "Enter" || e.key === "Done")) { e.preventDefault(); onSubmit?.(); onBlur?.(); (e.target as HTMLInputElement).blur(); } }}
          className="ui-control-input" style={{ ...inputStyle, "--ui-placeholder-color": config.placeholderColor || config.textColor } as CSSProperties} />
      </div>
    );
  }

  if (config.kind === "dropdown") {
    const selected = options.find((option) => option.value === String(value)) || options[0];
    return (
      <div className="game-ui-control" style={{ ...style, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger asChild>
            <button type="button" aria-haspopup="listbox" aria-expanded={open} disabled={!interactive || !!config.disabled}
              style={{ ...childStyle, width: "100%", height: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "left", color: config.textColor, cursor: interactive && !config.disabled ? "pointer" : "default" }}>
              <span>{selected?.label || config.placeholder || config.label}</span><span aria-hidden="true">▾</span>
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content role="listbox" side="bottom" align="start" sideOffset={4} collisionPadding={8}
              onPointerDown={stop}
              style={{ zIndex: 2147483000, width: "var(--radix-popover-trigger-width)", maxWidth: "calc(100vw - 16px)", maxHeight: "min(240px, calc(100dvh - 16px))", overflowY: "auto", overscrollBehavior: "contain", background: config.menuBackgroundColor || config.backgroundColor, color: config.menuTextColor || config.textColor, border: `${Math.max(0, numeric(config.borderWidth, 1))}px solid ${config.borderColor}`, borderRadius: numeric(config.cornerRadius, 4), boxShadow: "0 8px 28px rgba(0,0,0,.45)" }}>
              {options.map((option) => <button key={option.value} type="button" role="option" aria-selected={option.value === String(value)}
                onClick={() => { change(option.value); setOpen(false); }}
                style={{ display: "block", width: "100%", padding: numeric(config.padding, 8), border: 0, textAlign: config.textAlign || "left", color: config.menuTextColor || config.textColor, background: option.value === String(value) ? config.activeColor : config.menuBackgroundColor || config.backgroundColor, fontFamily: config.fontFamily, fontSize: numeric(config.fontSize, 14), fontWeight: config.fontWeight || "400", cursor: config.disabled ? "default" : "pointer" }}>{option.label}</button>)}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    );
  }

  if (config.kind === "tab") {
    const current = String(value ?? options[0]?.value ?? "");
    return (
      <div role="tablist" className="game-ui-control" style={{ ...style, padding: 2, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        {options.map((option) => {
          const active = option.value === current;
          return <button key={option.value} type="button" role="tab" aria-selected={active} disabled={!interactive || !!config.disabled}
            onClick={() => change(option.value)}
            style={{ ...childStyle, flex: 1, height: "100%", padding: config.padding, border: 0, borderRadius: Math.max(0, config.cornerRadius - 2), background: active ? config.activeColor : "transparent", cursor: interactive ? "pointer" : "default" }}>
            {option.label}
          </button>;
        })}
      </div>
    );
  }

  return (
    <div className="game-ui-control" style={style} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <span>{config.label}</span>
      {interactive && <div role="tooltip" style={{ position: "absolute", left: "50%", bottom: "calc(100% + 6px)", transform: "translateX(-50%)", whiteSpace: "normal", width: "max-content", maxWidth: 240, padding: config.padding, color: config.textColor, background: open || hovered ? config.backgroundColor : "transparent", border: `${config.borderWidth}px solid ${config.borderColor}`, borderRadius: config.cornerRadius, opacity: hovered ? config.opacity : 0, pointerEvents: "none", zIndex: 1000, fontFamily: config.fontFamily, fontSize: config.fontSize }}>{config.placeholder || config.label}</div>}
    </div>
  );
}
