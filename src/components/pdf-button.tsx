import { isServerPdfEnabled } from "@/server/pdf";
import { PrintButton } from "./print-button";

/** サーバー側 PDF 生成が有効ならダウンロードリンク、無効ならブラウザ印刷ボタン */
export function PdfButton({ path, query }: { path: string; query?: string }) {
  if (!isServerPdfEnabled()) return <PrintButton />;
  const href = `/api/pdf?path=${encodeURIComponent(path)}${query ? `&q=${encodeURIComponent(query)}` : ""}`;
  return (
    <span className="no-print inline-flex gap-2">
      <a
        href={href}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
        download
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3" />
        </svg>
        PDFをダウンロード
      </a>
      <PrintButton label="印刷" />
    </span>
  );
}
