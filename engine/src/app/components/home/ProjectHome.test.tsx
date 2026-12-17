import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProjectHome } from "./ProjectHome";

describe("ProjectHome", () => {
  it("renders only real local-project actions, with no fake discovery or marketplace content", () => {
    const html = renderToStaticMarkup(
      <ProjectHome
        projects={[{ id: "real-project", name: "Real Project", updatedAt: 0 }]}
        onCreateProject={vi.fn()}
        onOpenProject={vi.fn()}
        onRenameProject={vi.fn()}
        onDeleteProject={vi.fn()}
      />,
    );

    // Assert against elements that are ALWAYS rendered (the old "Your projects"
    // / "Home settings" strings were removed in a UI refresh).
    // SECURITY (laporan semakan): Collaboration DITUTUP penuh (COLLAB_ENABLED=false)
    // — tiada entry point "Join as Client" mahupun "Collaborate" di homepage.
    expect(html).not.toContain("Join as Client");
    expect(html).toContain("Real Project");
    // Auto-save footer removed per user request (2026-08).
    expect(html).not.toContain("Auto-save enabled");
    expect(html).not.toContain("Projects stored locally in your browser");
    expect(html).toContain("Search projects");
    // No fake discovery / marketplace content.
    expect(html).not.toContain("Discover games");
    expect(html).not.toContain("Browse games");
    expect(html).not.toContain("Featured");
    // Hosting moved to the editor — the homepage must NOT offer "Collaborate".
    expect(html).not.toContain("Collaborate");
  });
});
