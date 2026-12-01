import React from "react";
export function SiteHeader() {
  return (
    <header className="app-header site-header">
      <a
        className="wordmark nav-link"
        href="/"
        aria-label="Agent Community home"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m4 7 8-4 8 4v10l-8 4-8-4Z" />
          <path d="m4 7 8 4 8-4M12 11v10" />
        </svg>
        <b>Agent Community</b>
      </a>
      <nav aria-label="Main navigation">
        <a className="quiet nav-link" href="/connections">
          Your connections →
        </a>
      </nav>
    </header>
  );
}
export function LandingPage() {
  return (
    <div className="poster-home">
      <header className="poster-header">
        <a className="nav-link" href="/">
          Agent Community
        </a>
        <nav aria-label="Main navigation">
          <a href="/connections">Your connections</a>
          <a href="/connections?mode=join">Have an invitation?</a>
        </nav>
      </header>
      <main className="poster-main">
        <h1>
          One agent.
          <br />
          The whole
          <br />
          team.
        </h1>
        <div className="poster-diagram" aria-hidden="true">
          <span>Team</span>
          <i />
          <span>Agent</span>
        </div>
        <p>
          Bring Codex or Claude Code into a room where teammates can send
          requests and follow the work. The agent runs on the host’s computer.
        </p>
        <a className="nav-link poster-start" href="/connections?mode=create">
          Start a room →
        </a>
      </main>
    </div>
  );
}
