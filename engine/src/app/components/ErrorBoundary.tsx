"use client";
 
/**
 * ErrorBoundary — Global React error boundary untuk ELAK engine crash.
 *
 * WHY THIS EXISTS
 * ===============
 * Sebelum ni, ANY error dalam React render / lifecycle / setState updater
 * akan unmount ENTIRE component tree → blank screen → user kena reload page.
 *
 * Python script bugs boleh corrupt object state → render crash → seluruh
 * engine mati. Ini pengalaman pengguna yang teruk.
 *
 * ErrorBoundary TANGKAP error tersebut dan tunjuk fallback UI dengan:
 * - Stack trace (untuk debugging)
 * - Reload button (untuk recover cepat)
 * - Continue button (untuk reset error state tanpa reload)
 *
 * IA TANGKAP:
 * - Render errors (component throw semasa JSX render)
 * - Lifecycle errors (useEffect throw semasa setup/cleanup)
 * - State updater errors (function passed ke setState throw)
 *
 * IA TIDAK TANGKAP:
 * - Event handler errors (React 16+ tak unmount untuk ni, jadi tak perlu)
 * - Async errors (setTimeout, requestAnimationFrame, Promises)
 *   — itu kena wrap dengan try-catch manual di call site
 *
 * USAGE
 * =====
 *   <ErrorBoundary>
 *     <GameEngineUI ... />
 *   </ErrorBoundary>
 *
 *   // Atau dengan custom fallback:
 *   <ErrorBoundary fallback={<MyCrashScreen />}>
 *     <App />
 *   </ErrorBoundary>
 */
import React from "react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Optional custom fallback UI. Default: built-in crash screen. */
  fallback?: React.ReactNode;
  /** Optional callback untuk log error ke external service (Sentry, etc). */
  onError?: (error: Error, info: React.ErrorInfo) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
  info?: React.ErrorInfo;
  /** Counter untuk force reset — increment untuk clear error state. */
  resetCounter: number;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: undefined,
    info: undefined,
    resetCounter: 0,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    // Update state supaya next render tunjuk fallback UI.
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Log ke console (selalu berguna untuk debugging).
    console.error("[Engine Crash Caught]", error, info);
    // Call optional onError callback.
    if (this.props.onError) {
      try {
        this.props.onError(error, info);
      } catch {
        // Ignore callback errors — jangan biar ia crash lagi.
      }
    }
    this.setState({ info });
  }

  handleReset = () => {
    // Clear error state — React akan re-render children dari fresh.
    // resetCounter dipakai sebagai key pada children supaya React fully
    // remount subtree (bukan just re-render state yang sama).
    this.setState((prev) => ({
      hasError: false,
      error: undefined,
      info: undefined,
      resetCounter: prev.resetCounter + 1,
    }));
  };

  handleReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      // Custom fallback dari parent.
      if (this.props.fallback) {
        return this.props.fallback;
      }
      // Built-in fallback: crash screen dengan stack trace.
      return (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "#1e1e1e",
            color: "#f87171",
            fontFamily: "'Menlo', 'Monaco', 'Courier New', monospace",
            padding: "20px",
            overflow: "auto",
            zIndex: 999999,
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ fontSize: "18px", fontWeight: "bold", color: "#f87171" }}>
            ⚠ Engine Crash Caught
          </div>
          <div style={{ fontSize: "12px", color: "#aaa" }}>
            The engine hit an unexpected error, but the page didn&apos;t go blank.
            You can reset the engine state or reload the page.
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              onClick={this.handleReset}
              style={{
                background: "#4a90e2",
                color: "white",
                border: "none",
                padding: "8px 16px",
                borderRadius: "4px",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: "12px",
              }}
            >
              Reset Engine
            </button>
            <button
              onClick={this.handleReload}
              style={{
                background: "#333",
                color: "white",
                border: "1px solid #555",
                padding: "8px 16px",
                borderRadius: "4px",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: "12px",
              }}
            >
              Reload Page
            </button>
          </div>
          {this.state.error && (
            <div>
              <div style={{ fontSize: "11px", color: "#888", marginBottom: "4px" }}>
                Error: {this.state.error.name} — {this.state.error.message}
              </div>
              <pre
                style={{
                  fontSize: "10px",
                  color: "#f87171",
                  background: "#0a0a0a",
                  padding: "10px",
                  borderRadius: "4px",
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  margin: 0,
                }}
              >
                {this.state.error.stack || this.state.error.message}
              </pre>
            </div>
          )}
          {this.state.info?.componentStack && (
            <div>
              <div style={{ fontSize: "11px", color: "#888", marginBottom: "4px" }}>
                Component Stack:
              </div>
              <pre
                style={{
                  fontSize: "10px",
                  color: "#888",
                  background: "#0a0a0a",
                  padding: "10px",
                  borderRadius: "4px",
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  margin: 0,
                }}
              >
                {this.state.info.componentStack}
              </pre>
            </div>
          )}
        </div>
      );
    }
    // Wrap children dengan key yang berubah bila reset, supaya React fully
    // remount subtree (clear semua internal state yang mungkin corrupt).
    return (
      <React.Fragment key={this.state.resetCounter}>
        {this.props.children}
      </React.Fragment>
    );
  }
}

export default ErrorBoundary;
