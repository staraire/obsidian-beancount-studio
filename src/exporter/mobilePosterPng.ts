/**
 * Render self-contained poster HTML into a PNG byte array inside a browser/WebView
 * without requiring Node.js, Electron, or an external headless browser.
 *
 * Uses an offscreen iframe to lay out and measure exact poster height, serializes
 * the document to XHTML, wraps it in an SVG <foreignObject>, draws it onto a
 * high-DPI <canvas>, and encodes it as PNG.
 */
export async function renderHtmlToPngBytes(
  html: string,
  width: number,
  estimatedHeight: number
): Promise<Uint8Array> {
  const safeWidth = Math.max(320, Math.min(Math.round(width), 2048));
  const initialHeight = Math.max(400, Math.min(Math.round(estimatedHeight), 10000));

  const docRef = typeof activeDocument !== "undefined" ? activeDocument : document;
  const iframe = docRef.body.createEl("iframe", {
    cls: "bcs-offscreen-poster-iframe",
  });
  iframe.setAttribute("sandbox", "allow-same-origin");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.width = `${safeWidth}px`;
  iframe.style.height = `${initialHeight}px`;

  try {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      iframe.addEventListener("load", () => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(done);
        });
      });
      iframe.srcdoc = html;
      window.setTimeout(done, 1500);
    });

    const doc = iframe.contentDocument;
    if (!doc || !doc.documentElement) {
      throw new Error("Poster iframe document is unavailable");
    }

    // Wait for fonts and all inline/data-URI images to load and decode
    try {
      if (doc.fonts) {
        await Promise.race([
          doc.fonts.ready,
          new Promise<void>((r) => window.setTimeout(r, 1200)),
        ]);
      }
      const imgs = Array.from(doc.images || []);
      await Promise.all(
        imgs.map(async (im) => {
          if (!im.complete) {
            await new Promise<void>((r) => {
              im.addEventListener("load", () => r(), { once: true });
              im.addEventListener("error", () => r(), { once: true });
              window.setTimeout(r, 1500);
            });
          }
          if (typeof im.decode === "function") {
            try {
              await im.decode();
            } catch {
              // Ignore decode errors on fallback images
            }
          }
        })
      );
    } catch {
      // Proceed to measure height even if font/image wait fails
    }

    const mainEl = doc.querySelector("main");
    const rawHeight = Math.ceil(
      mainEl?.getBoundingClientRect().height ||
        doc.documentElement.scrollHeight ||
        initialHeight
    );
    const measuredHeight = Math.max(400, Math.min(rawHeight, 10000));
    iframe.style.height = `${measuredHeight}px`;

    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => resolve());
    });

    const serialized = new XMLSerializer().serializeToString(doc.documentElement);
    const svgMarkup = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${safeWidth}" height="${measuredHeight}" viewBox="0 0 ${safeWidth} ${measuredHeight}">`,
      `<foreignObject x="0" y="0" width="100%" height="100%">`,
      serialized,
      `</foreignObject>`,
      `</svg>`,
    ].join("");

    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error("Failed to rasterize poster SVG in WebView"));
      el.src = dataUrl;
    });

    const maxPixels = 14_000_000;
    const maxCanvasHeight = 8192;
    const targetScale = measuredHeight > 4500 ? 1.5 : 2;
    const scaleByPixels = Math.sqrt(maxPixels / (safeWidth * measuredHeight));
    const scaleByHeight = maxCanvasHeight / measuredHeight;
    const scale = Math.max(1, Math.min(targetScale, scaleByPixels, scaleByHeight));
    const canvas = docRef.createElement("canvas");
    canvas.width = Math.round(safeWidth * scale);
    canvas.height = Math.round(measuredHeight * scale);

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable");
    }
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, safeWidth, measuredHeight);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b && b.size > 0) resolve(b);
          else reject(new Error("Generated PNG blob is empty"));
        },
        "image/png",
        1
      );
    });

    const buffer = await blob.arrayBuffer();
    return new Uint8Array(buffer);
  } finally {
    iframe.remove();
  }
}
