import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { PRIMARY, RING, WORDMARK_PATH } from "@/components/clarix/logo-geometry";

/**
 * The link-preview card (D047, BUILD-PLAN 2.2, docs/BRAND.md → Files): `navy-900` ground, the primary
 * logo on navy top-left, the landing headline in `display` 600 white, and a meter ring bottom-right
 * at 6% white. Rendered once at build time; every route inherits it unless it sets its own.
 */

export const alt = "Clarix: every cooperative you belong to, one clear picture.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The landing hero's headline (public-site blueprint 2.1), one sentence per line. */
const HEADLINE = ["Every cooperative you belong to.", "One clear picture."];

const NAVY_900 = "#0B1220";
const EMERALD_500 = "#0F9F74";
const CIRCUMFERENCE = 2 * Math.PI * RING.radius;
const ARC = `${(CIRCUMFERENCE * 2) / 3} ${CIRCUMFERENCE}`;

/** The primary logo, `on-navy` tone, as the same SVG the `Logo` component draws. */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PRIMARY.width} ${PRIMARY.height}">
<circle cx="${PRIMARY.ringCx}" cy="${PRIMARY.ringCy}" r="${RING.radius}" fill="none" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="${RING.stroke}"/>
<circle cx="${PRIMARY.ringCx}" cy="${PRIMARY.ringCy}" r="${RING.radius}" fill="none" stroke="${EMERALD_500}" stroke-width="${RING.stroke}" stroke-linecap="round" stroke-dasharray="${ARC}" transform="rotate(-90 ${PRIMARY.ringCx} ${PRIMARY.ringCy})"/>
<path transform="translate(${PRIMARY.wordX} ${PRIMARY.wordY})" fill="#FFFFFF" d="${WORDMARK_PATH}"/>
</svg>`;

/** The submark in mono white (track at 40%), the whole of it at 6%. */
const RING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${RING.diameter} ${RING.diameter}">
<g opacity="0.06">
<circle cx="${RING.diameter / 2}" cy="${RING.diameter / 2}" r="${RING.radius}" fill="none" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="${RING.stroke}"/>
<circle cx="${RING.diameter / 2}" cy="${RING.diameter / 2}" r="${RING.radius}" fill="none" stroke="#FFFFFF" stroke-width="${RING.stroke}" stroke-linecap="round" stroke-dasharray="${ARC}" transform="rotate(-90 ${RING.diameter / 2} ${RING.diameter / 2})"/>
</g>
</svg>`;

const dataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

const LOGO_HEIGHT = 48;
const LOGO_WIDTH = Math.round((LOGO_HEIGHT * PRIMARY.width) / PRIMARY.height);
const RING_SIZE = 560;

export default async function OpenGraphImage() {
  // ImageResponse reads TTF, OTF or WOFF, not WOFF2: the same Figtree 600 the app bundles (D050).
  const figtree600 = await readFile(join(process.cwd(), "src/app/fonts/Figtree-600.woff"));

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
          padding: 80,
          background: NAVY_900,
          fontFamily: "Figtree",
        }}
      >
        <img
          src={dataUri(RING_SVG)}
          width={RING_SIZE}
          height={RING_SIZE}
          alt=""
          style={{ position: "absolute", right: -120, bottom: -160 }}
        />
        <img src={dataUri(LOGO_SVG)} width={LOGO_WIDTH} height={LOGO_HEIGHT} alt="" />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            color: "#FFFFFF",
            // The `display` style at its desktop size (DESIGN_SYSTEM.md §4): 60px, 600, -0.03em, 1.05.
            fontSize: 60,
            fontWeight: 600,
            lineHeight: 1.05,
            letterSpacing: "-0.03em",
          }}
        >
          {HEADLINE.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "Figtree", data: figtree600, style: "normal", weight: 600 }],
    },
  );
}
