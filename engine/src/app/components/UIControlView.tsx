"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import type { UIControlConfig } from "@/lib/types";
import * as Popover from "@radix-ui/react-popover";

function num(raw: unknown, fallback: number): number {
  return raw === "" || raw == null || !Number.isFinite(Number(raw)) ? fallback : Number(raw);
}

/** Renders a single raw UI primitive; appearance comes only from its config. */
export function UIControlView({
  config,
  onChange,
  onSubmit,
  onFocus,
  onBlur,
  interactive = true,
}: {
  config: UIControlConfig;
  onChange?: (value: string | boolean) => void;
  onSubmit?: (value: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  interactive?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [localState, setLocalState] = useState<{ base: string | boolean; current: string | boolean }>({
    base: config.value,
    current: config.value,
  });
  const [open, setOpen] = useState(false);

  // Follow authored Initial value / Initial ON whenever config.value changes,
  // without needing a synchronous setState inside useEffect.
  const displayedValue = !interactive
    ? config.value
    : (Object.is(localState.base, config.value) ? localState.current : config.value);
  const change = (next: string | boolean) => {
    setLocalState({ base: config.value, current: next });
    onChange?.(next);
  };
  const options = config.options || [];
  const cornerRadius = Math.max(0, num(config.cornerRadius, 4));
  const borderWidth = Math.max(0, num(config.borderWidth, 1));
  const padding = Math.max(0, num(config.padding, 8));
  const fontSize = Math.max(1, num(config.fontSize, 14));
  const opacity = Math.max(0, Math.min(1, num(config.opacity, 1)));
  const align = config.textAlign || "center";

  const style: CSSProperties = {
    boxSizing: "border-box",
    width: "100%",
    height: "100%",
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: Math.max(0, num(config.contentGap, 8)),
    overflow: "visible",
    padding,
    color: config.textColor,
    background: hovered ? config.hoverColor : config.backgroundColor,
    border: `${borderWidth}px solid ${config.borderColor}`,
    borderRadius: cornerRadius,
    opacity,
    fontFamily: config.fontFamily || "sans-serif",
    fontSize,
    fontWeight: config.fontWeight || "400",
    textAlign: align,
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
    const checked = Boolean(displayedValue);
    const toggleWidth = Math.max(0, num(config.toggleWidth, 34));
    const toggleHeight = Math.max(0, num(config.toggleHeight, 20));
    const knobSize = Math.max(0, num(config.toggleKnobSize, 16));
    const toggleInset = Math.max(0, num(config.toggleInset, 2));
    const toggleRadius = Math.max(0, num(config.toggleRadius, 99));
    const travel = Math.max(0, toggleWidth - knobSize - 2 * toggleInset);
    return (
      <div className="game-ui-control" style={style} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        {config.label && <span style={{ flex: 1, minWidth: 0, textAlign: config.textAlign || "left" }}>{config.label}</span>}
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          disabled={!interactive || !!config.disabled}
          onClick={() => change(!checked)}
          onFocus={() => interactive && onFocus?.()}
          onBlur={() => interactive && onBlur?.()}
          style={{
            boxSizing: "border-box",
            display: "flex",
            alignItems: "center",
            flex: "none",
            width: toggleWidth,
            height: toggleHeight,
            padding: toggleInset,
            border: 0,
            borderRadius: toggleRadius,
            background: checked ? config.accentColor : config.disabledColor,
            cursor: interactive && !config.disabled ? "pointer" : "default",
          }}
        >
          <span
            style={{
              display: "block",
              flex: "none",
              width: knobSize,
              height: knobSize,
              borderRadius: toggleRadius,
              background: config.knobColor || config.textColor,
              transform: checked ? `translateX(${travel}px)` : "translateX(0)",
              transition: "transform 120ms",
            }}
          />
        </button>
      </div>
    );
  }

  if (config.kind === "text_input") {
    const inputStyle: CSSProperties = { ...childStyle, flex: 1, width: "100%", height: "100%", color: config.textColor, textAlign: align };
    return (
      <div className="game-ui-control" style={{ ...style, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <input
          aria-label={config.label || "Text input"}
          disabled={!interactive || !!config.disabled}
          value={String(displayedValue ?? "")}
          placeholder={config.placeholder}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              onSubmit?.(e.currentTarget.value);
            }
          }}
          onFocus={() => interactive && onFocus?.()}
          onBlur={() => interactive && onBlur?.()}
          className="ui-control-input"
          style={{ ...inputStyle, "--ui-placeholder-color": config.placeholderColor || config.textColor } as CSSProperties}
        />
      </div>
    );
  }

  if (config.kind === "dropdown") {
    const selected = options.find((option) => option.value === String(displayedValue)) || (config.placeholder ? undefined : options[0]);
    return (
      <div className="game-ui-control" style={{ ...style, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={open}
              disabled={!interactive || !!config.disabled}
              onFocus={() => interactive && onFocus?.()}
              onBlur={() => interactive && onBlur?.()}
              style={{
                ...childStyle,
                width: "100%",
                height: "100%",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                textAlign: config.textAlign || "left",
                color: selected ? config.textColor : (config.placeholderColor || config.textColor),
                cursor: interactive && !config.disabled ? "pointer" : "default",
              }}
            >
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {selected?.label || config.placeholder || config.label}
              </span>
              <span aria-hidden="true" style={{ flex: "none", marginLeft: 4 }}>▾</span>
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              role="listbox"
              side="bottom"
              align="start"
              sideOffset={4}
              collisionPadding={8}
              onPointerDown={stop}
              style={{
                zIndex: 2147483000,
                width: "var(--radix-popover-trigger-width)",
                maxWidth: "calc(100vw - 16px)",
                maxHeight: "min(240px, calc(100dvh - 16px))",
                overflowY: "auto",
                overscrollBehavior: "contain",
                background: config.menuBackgroundColor || config.backgroundColor,
                color: config.menuTextColor || config.textColor,
                border: `${borderWidth}px solid ${config.borderColor}`,
                borderRadius: cornerRadius,
                boxShadow: "0 8px 28px rgba(0,0,0,.45)",
              }}
            >
              {options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={option.value === String(displayedValue)}
                  onClick={() => {
                    change(option.value);
                    setOpen(false);
                  }}
                  style={{
                    display: "block",
                    width: "100%",
                    padding,
                    border: 0,
                    textAlign: config.textAlign || "left",
                    color: config.menuTextColor || config.textColor,
                    background: option.value === String(displayedValue) ? config.activeColor : (config.menuBackgroundColor || config.backgroundColor),
                    fontFamily: config.fontFamily || "sans-serif",
                    fontSize,
                    fontWeight: config.fontWeight || "400",
                    cursor: config.disabled ? "default" : "pointer",
                  }}
                >
                  {option.label}
                </button>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    );
  }

  if (config.kind === "tab") {
    const current = String(displayedValue ?? options[0]?.value ?? "");
    const indicatorSize = Math.max(0, num(config.tabIndicatorSize, 2));
    return (
      <div role="tablist" className="game-ui-control" style={{ ...style, padding: 2, justifyContent: "stretch" }} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        {options.map((option) => {
          const active = option.value === current;
          return (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={!interactive || !!config.disabled}
              onClick={() => change(option.value)}
              onFocus={() => interactive && onFocus?.()}
              onBlur={() => interactive && onBlur?.()}
              style={{
                ...childStyle,
                flex: 1,
                height: "100%",
                padding: `0 ${padding}px`,
                border: 0,
                borderBottom: `${indicatorSize}px solid ${active ? config.accentColor : "transparent"}`,
                borderRadius: Math.max(0, cornerRadius - 2),
                background: active ? config.activeColor : "transparent",
                textAlign: align,
                cursor: interactive && !config.disabled ? "pointer" : "default",
              }}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="game-ui-control" style={style} onPointerDown={stop} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <span>{config.label}</span>
      {interactive && (
        <div
          role="tooltip"
          style={{
            position: "absolute",
            left: "50%",
            bottom: "calc(100% + 6px)",
            transform: "translateX(-50%)",
            whiteSpace: "normal",
            width: "max-content",
            maxWidth: 240,
            padding,
            color: config.textColor,
            background: open || hovered ? config.backgroundColor : "transparent",
            border: `${borderWidth}px solid ${config.borderColor}`,
            borderRadius: cornerRadius,
            opacity: hovered ? opacity : 0,
            pointerEvents: "none",
            zIndex: 1000,
            fontFamily: config.fontFamily || "sans-serif",
            fontSize,
            fontWeight: config.fontWeight || "400",
            textAlign: align,
          }}
        >
          {config.placeholder || config.label}
        </div>
      )}
    </div>
  );
}
