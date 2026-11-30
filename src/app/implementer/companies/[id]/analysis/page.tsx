import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { AnalysisPage } from "@/components/analysis-page";

export const metadata: Metadata = { title: "集団分析" };

export default async function Page({ params, searchParams }: PageProps<"/implementer/companies/[id]/analysis">) {
  const user = await requireRole("IMPLEMENTER");
  const { id } = await params;
  return (
    <>
      <Link href={`/implementer/companies/${id}`} className="no-print mb-2 inline-block text-sm text-brand-700 hover:underline">
        ← 受検結果一覧
      </Link>
      <AnalysisPage user={user} companyId={id} searchParams={await searchParams} basePath={`/implementer/companies/${id}/analysis`} />
    </>
  );
}
