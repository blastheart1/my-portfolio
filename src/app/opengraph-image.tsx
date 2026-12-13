import { readFile } from "node:fs/promises";
import path from "node:path";

import { ImageResponse } from "next/og";
import sharp from "sharp";

import { OgCard, OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og-card";
import { ROLE_TITLE, SITE_DOMAIN } from "@/lib/site";

/**
 * The site-level card: what a link to the homepage looks like when it is
 * pasted into a chat or a post.
 *
 * It shows the hero, because that is what the link opens on: the astronaut
 * over cloud, the name set the way the page sets it, and the role line the
 * title, JSON-LD and llms.txt all use. Routes with their own card (/work,
 * /blog) are unaffected.
 *
 * The artwork is read from /public/og, PNG copies of the hero images, since
 * the renderer cannot decode the AVIF originals and an image that fetches
 * from a CDN at build time is an image that can fail to build. If the files
 * cannot be read the plain card is drawn instead: a preview without the
 * astronaut is better than no preview.
 */

export const alt = `Antonio Luis Santos — ${ROLE_TITLE}`;
export const size = OG_SIZE;
// JPEG, not the shared card's PNG. The photographic artwork made the PNG
// about 560 KB, and previews built on a phone rather than by a crawler
// (WhatsApp, encrypted Messenger chats) drop images past roughly 300 KB.
export const contentType = "image/jpeg";
/** Stay well under what phone-side previews accept. */
export const MAX_BYTES = 300_000;

/** Re-encodes the rendered card as JPEG. Falls back to the PNG if that fails. */
async function asJpeg(rendered: ImageResponse): Promise<Response> {
  const png = Buffer.from(await rendered.arrayBuffer());
  try {
    const jpeg = await sharp(png).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
    return new Response(new Uint8Array(jpeg), { headers: { "content-type": contentType } });
  } catch (error) {
    console.error("[og] could not re-encode the card, serving the PNG:", error);
    return new Response(new Uint8Array(png), { headers: { "content-type": OG_CONTENT_TYPE } });
  }
}

const NAME = "Antonio Luis Santos";

async function dataUrl(file: string): Promise<string> {
  const bytes = await readFile(path.join(process.cwd(), "public", "og", file));
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

export default async function Image(): Promise<Response> {
  let art: { astronaut: string; cloud: string } | null = null;
  try {
    art = { astronaut: await dataUrl("astronaut.png"), cloud: await dataUrl("cloud.png") };
  } catch (error) {
    console.error("[og] hero artwork unavailable, drawing the plain card:", error);
  }

  if (!art) {
    return new ImageResponse(
      <OgCard eyebrow="~/portfolio $ whoami" title={NAME} subtitle={ROLE_TITLE} />,
      size
    );
  }

  return asJpeg(new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          overflow: "hidden",
          background: "linear-gradient(180deg, #050b0a 0%, #0d1a18 42%, #3d4a48 100%)",
          fontFamily: "system-ui, -apple-system, sans-serif",
          color: "#fff",
        }}
      >
        {/* Cloud behind the figure, as on the page. */}
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={art.cloud} width={1500} height={721} style={{ position: "absolute", left: -150, bottom: -430, opacity: 0.9 }} />
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={art.astronaut} width={340} height={559} style={{ position: "absolute", right: 110, top: 50 }} />
        {/* Cloud in front, so the figure sits in the scene rather than on it. */}
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={art.cloud} width={1100} height={529} style={{ position: "absolute", right: -360, bottom: -360, opacity: 0.75 }} />

        <div style={{ display: "flex", flexDirection: "column", padding: "64px 72px", width: 800 }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 5, color: "rgba(255,255,255,0.7)" }}>
            {SITE_DOMAIN.toUpperCase()}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 30,
              fontSize: 104,
              fontWeight: 300,
              lineHeight: 0.92,
              letterSpacing: -2,
              textTransform: "uppercase",
            }}
          >
            <span>Antonio</span>
            <span>Luis Santos</span>
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 34,
              fontSize: 25,
              letterSpacing: 3,
              whiteSpace: "nowrap",
              textShadow: "0 2px 12px rgba(0,0,0,0.75)",
              textTransform: "uppercase",
              color: "rgba(255,255,255,0.88)",
            }}
          >
            {ROLE_TITLE}
          </div>
        </div>
      </div>
    ),
    size
  ));
}
