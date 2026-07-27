"use client";

import { useEffect, useRef, useState } from "react";
import { readToken } from "@/lib/design-tokens";

/**
 * Globe Morph — a THIRD-PARTY embed.
 *
 * Ported from the Framer code component at
 * `framer.com/m/GlobeMorph-EQi6Q2.js@rpqp20ugovX8JEbvoUoT`. That module could not be
 * used directly: it imports `addPropertyControls`/`ControlType` from the `framer`
 * package, which only exists inside Framer's own runtime, and Next cannot import an
 * `https:` module at build time anyway. So this is the same component rewritten
 * against React, with the Framer canvas plumbing dropped.
 *
 * WHAT IT ACTUALLY IS. The Framer component renders no globe of its own — it builds
 * a query string and drops an <iframe>. Every pixel is rendered by
 * `tkartik.com/globe-to-flat-map/van-der-grinten-map.html`, a ~280KB document on
 * someone else's domain. Two consequences worth stating plainly:
 *
 *   - The section goes blank if that host moves, renames the file, or goes down.
 *     Nothing here can detect or recover from that; a cross-origin iframe reports
 *     no load failure we are allowed to read.
 *   - Every visitor's browser makes a request to that domain, which is a
 *     third-party disclosure the rest of this site does not currently make.
 *
 * Both are the embed's nature, not a defect in this wrapper.
 *
 * COLOUR. The upstream component hardcodes #ffffff / #000000. This project forbids
 * that (see design-tokens.ts), and the iframe cannot read our CSS variables across
 * the origin boundary, so the tokens are resolved here at mount and handed over as
 * query params. The embed therefore tracks the live palette the same way the
 * particle field does.
 */

/** The document the upstream Framer component embeds. HTTPS is required. */
const GLOBE_SRC = "https://tkartik.com/globe-to-flat-map/van-der-grinten-map.html";

export interface GlobeMorphProps {
  /**
   * Land opacity, 0–1. Upstream default is 1.
   */
  landOpacity?: number;
  /**
   * Globe (sphere shading) opacity, 0–1. Upstream default is 0.5.
   */
  globeOpacity?: number;
  /**
   * Hex-cell density, 150–650. Higher is denser and costs more to render inside
   * the embed. Upstream default is 500.
   */
  density?: number;
  /** Accessible name for the frame. */
  title?: string;
  className?: string;
}

/** Upstream's numeric defaults, kept so the embed looks as its author intended. */
const DEFAULTS = { landOpacity: 1, globeOpacity: 0.5, density: 500 };

/**
 * The embed takes bare hex with no leading `#`.
 *
 * Tokens resolve to whatever globals.css holds; if one is ever pointed at a
 * non-literal (a `color-mix()`, say) there is nothing sensible to send, so the
 * param is dropped and the embed falls back to its own default rather than
 * receiving a malformed value.
 */
function hexParam(raw: string): string | null {
  const value = raw.trim();
  return /^#[0-9a-f]{6}$/i.test(value) ? value.slice(1) : null;
}

export default function GlobeMorph({
  landOpacity = DEFAULTS.landOpacity,
  globeOpacity = DEFAULTS.globeOpacity,
  density = DEFAULTS.density,
  title = "Interactive globe that flattens into a world map",
  className = "",
}: GlobeMorphProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  // Built after mount: the palette comes from getComputedStyle, which needs a live
  // document, so there is nothing to render server-side. `null` also doubles as the
  // "not near the viewport yet" state — see the observer below.
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const build = () => {
      const params = new URLSearchParams({
        landOpacity: String(landOpacity),
        globeOpacity: String(globeOpacity),
        density: String(Math.round(density)),
      });
      // Land takes the token designated for every particle/map rendering on the
      // site; ocean and page ground both take the canvas ground token, which is
      // what the embed sits on.
      const land = hexParam(readToken("--gold-particle"));
      const ground = hexParam(readToken("--bg"));
      if (land) params.set("hex", land);
      if (ground) {
        params.set("ocean", ground);
        params.set("bg", ground);
      }
      setSrc(`${GLOBE_SRC}?${params.toString()}`);
    };

    // A ~280KB third-party document is not worth fetching for a reader who never
    // scrolls to it, so the frame is not created until the section is close.
    if (!("IntersectionObserver" in window)) {
      build();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          build();
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, [landOpacity, globeOpacity, density]);

  return (
    <div ref={hostRef} className={`globe-morph ${className}`.trim()}>
      {src && (
        <iframe
          // Re-keying on src forces a fresh frame rather than a same-document
          // navigation when a prop changes, matching the upstream component.
          key={src}
          src={src}
          title={title}
          className="globe-morph__frame"
          loading="lazy"
          // The frame is cross-origin, so allow-same-origin grants it only its OWN
          // origin — it gets no access to this document. Scripts are required (the
          // globe is script-rendered); nothing else is.
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
        />
      )}
    </div>
  );
}
