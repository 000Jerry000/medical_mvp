import "server-only";
import type { Browser } from "puppeteer-core";

/**
 * サーバー側 PDF 生成（ヘッドレス Chrome）。
 * 有効化: PDF_RENDERER=chrome と CHROME_PATH（例: /usr/bin/chromium）。無効時は画面の「印刷」で PDF 保存する。
 */
export function isServerPdfEnabled() {
  return process.env.PDF_RENDERER === "chrome" && !!process.env.CHROME_PATH;
}

const g = globalThis as { __pdfBrowser?: Promise<Browser> };

async function browser(): Promise<Browser> {
  if (!g.__pdfBrowser) {
    const { default: puppeteer } = await import("puppeteer-core");
    g.__pdfBrowser = puppeteer
      .launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"] })
      .then((b) => {
        b.on("disconnected", () => (g.__pdfBrowser = undefined));
        return b;
      })
      .catch((e) => {
        g.__pdfBrowser = undefined;
        throw e;
      });
  }
  return g.__pdfBrowser;
}

/** 自サーバーのページを、リクエストした本人の Cookie で開いて PDF にする（本人が閲覧できる内容しか出力されない） */
export async function renderPdf(url: string, cookie: string): Promise<Uint8Array> {
  const page = await (await browser()).newPage();
  try {
    await page.setExtraHTTPHeaders({ cookie });
    const res = await page.goto(url, { waitUntil: "networkidle0", timeout: 30_000 });
    if (!res || res.status() !== 200 || !new URL(page.url()).pathname.startsWith(new URL(url).pathname)) {
      throw new Error(`PDF_SOURCE_${res?.status() ?? "NO_RESPONSE"}`);
    }
    return await page.pdf({ format: "A4", printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "10mm", right: "10mm" } });
  } finally {
    await page.close();
  }
}
