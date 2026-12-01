import React from "react";
import { createRoot } from "react-dom/client";
import { LandingPage, SiteHeader } from "./landing-page";
import { ConnectionsPage } from "./connections-page";
import { Workspace } from "./workspace";
import { loadConnections } from "./connections";
import "./styles.css";

// Each page has a real URL. Native links preserve reloads, deep links, and browser history.
const path = location.pathname.replace(/\/$/, "") || "/";
const room = path.match(/^\/connections\/([\w-]+)$/);
function Routes() {
  if (location.hash.startsWith("#join/")) return <ConnectionsPage />;
  if (path === "/") return <LandingPage />;
  if (path === "/connections") return <ConnectionsPage />;
  if (room) {
    const credentials = loadConnections().connections.find(
      (c) => c.roomId === room[1],
    );
    if (credentials) return <Workspace credentials={credentials} />;
    return (
      <>
        <SiteHeader />
        <main className="room-create">
          <h1>Connection unavailable</h1>
          <p className="entry-description">
            This browser session does not have access to this room. Use your
            invitation link to join, or open one of your saved connections.
          </p>
          <a className="primary nav-link" href="/connections">
            Go to connections
          </a>
        </main>
      </>
    );
  }
  return (
    <>
      <SiteHeader />
      <main className="room-create">
        <h1>Page not found</h1>
        <p className="entry-description">
          Find your agent workspaces on the connections page.
        </p>
        <a href="/connections">Go to connections</a>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Routes />);
