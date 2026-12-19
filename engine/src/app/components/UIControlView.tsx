"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import type { UIControlConfig } from "@/lib/types";

/** Renders a single raw UI primitive; appearance comes only from its config. */
export function UIControlView({
  config,
  onChange,
  interactive = true,
}: {
  config: UIControlConfig;
  onChange?: (value: string | boolean) => void;
  interactive?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [value, setValue] = useState<string | boolean>(config.value);
  const [open, setOpen] = useState(false);
  const change = (next: string | boolean) => { setValue(next); onChange?.(next); };
  const options = config.options || [];
  const style: CSSProperties = {
    boxSizing: "border-box",
    width: "100%",
    height: "100%",
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: config.contentGap ?? 8,
    overflow: "visible",
    padding: config.padding,
    color: config.textColor,
    background: hovered ? config.hoverColor : config.backgroundColor,
    border: `${Math.max(0, config.borderWidth)}px solid ${config.borderColor}`,
    borderRadius: config.cornerRadius,
    opacity: config.opacity,
    fontFamily: config.fontFamily,
    fontSize: config.fontSize,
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
      <div style={style} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        {config.label && <span style={{ flex: 1 }}>{config.label}</span>}
        <button type="button" role="switch" aria-checked={checked} disabled={!interactive || !!config.disabled}
          onClick={() => change(!checked)}
          style={{ width: config.toggleWidth ?? 34, height: config.toggleHeight ?? 20, padding: config.toggleInset ?? 2, border: 0, borderRadius: config.toggleRadius ?? 99, background: checked ? config.accentColor : config.disabledColor, cursor: interactive ? "pointer" : "default" }}>
          <span style={{ display: "block", width: config.toggleKnobSize ?? 16, height: config.toggleKnobSize ?? 16, borderRadius: config.toggleRadius ?? 99, background: config.knobColor || config.textColor, transform: checked ? `translateX(${Math.max(0, (config.toggleWidth ?? 34) - (config.toggleKnobSize ?? 16) - 2 * (config.toggleInset ?? 2))}px)` : "translateX(0)", transition: "transform 120ms" }} />
        </button>
      </div>
    );
  }

  if (config.kind === "text_input") {
    const inputStyle: CSSProperties = { ...childStyle, flex: 1, width: "100%", height: "100%", color: config.textColor };
    return (
      <div style={{ ...style, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <input aria-label={config.label || "Text input"} disabled={!interactive || !!config.disabled} value={String(value ?? "")}
          placeholder={config.placeholder} onChange={(e) => change(e.target.value)}
          className="ui-control-input" style={{ ...inputStyle, "--ui-placeholder-color": config.placeholderColor || config.textColor } as CSSProperties} />
      </div>
    );
  }

  if (config.kind === "dropdown") {
    const selected = options.find((option) => option.value === String(value)) || options[0];
    return (
      <div style={{ ...style, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <button type="button" aria-haspopup="listbox" aria-expanded={open} disabled={!interactive || !!config.disabled}
          onClick={() => setOpen((v) => !v)}
          style={{ ...childStyle, width: "100%", height: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "left", color: config.textColor, cursor: "pointer" }}>
          <span>{selected?.label || config.placeholder || config.label}</span><span aria-hidden="true">▾</span>
        </button>
        {open && <div role="listbox" style={{ position: "absolute", zIndex: 2000, left: -config.borderWidth, right: -config.borderWidth, top: "100%", maxHeight: 220, overflowY: "auto", background: config.menuBackgroundColor || config.backgroundColor, color: config.menuTextColor || config.textColor, border: `${Math.max(0, config.borderWidth)}px solid ${config.borderColor}`, borderRadius: config.cornerRadius }}>
          {options.map((option) => <button key={option.value} type="button" role="option" aria-selected={option.value === String(value)}
            onClick={() => { change(option.value); setOpen(false); }}
            style={{ display: "block", width: "100%", padding: config.padding, border: 0, textAlign: "left", color: config.menuTextColor || config.textColor, background: option.value === String(value) ? config.activeColor : config.menuBackgroundColor || config.backgroundColor, fontFamily: config.fontFamily, fontSize: config.fontSize, cursor: "pointer" }}>{option.label}</button>)}
        </div>}
      </div>
    );
  }

  if (config.kind === "tab") {
    const current = String(value ?? options[0]?.value ?? "");
    return (
      <div role="tablist" style={{ ...style, padding: 2, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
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
    <div style={style} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <span>{config.label}</span>
      {interactive && <div role="tooltip" style={{ position: "absolute", left: "50%", bottom: "calc(100% + 6px)", transform: "translateX(-50%)", whiteSpace: "normal", width: "max-content", maxWidth: 240, padding: config.padding, color: config.textColor, background: open || hovered ? config.backgroundColor : "transparent", border: `${config.borderWidth}px solid ${config.borderColor}`, borderRadius: config.cornerRadius, opacity: hovered ? config.opacity : 0, pointerEvents: "none", zIndex: 1000, fontFamily: config.fontFamily, fontSize: config.fontSize }}>{config.placeholder || config.label}</div>}
    </div>
  );
}
