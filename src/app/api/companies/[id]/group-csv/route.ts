import { audit, getCurrentUser } from "@/lib/auth";
import { getAccessibleCompany, getCampaign, loadMembers } from "@/lib/data";
import { canViewGroupAnalysis } from "@/lib/policy";
import { analyzeCompany } from "@/lib/stresscheck/analysis";
import { csvResponse } from "@/lib/csv";

export async function GET(req: Request, { params }: RouteContext<"/api/companies/[id]/group-csv">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const company = await getAccessibleCompany(user, id);
  if (!canViewGroupAnalysis(user, id)) return new Response("Not Found", { status: 404 });
  const campaign = await getCampaign(id, new URL(req.url).searchParams.get("campaign"));
  if (!campaign) return new Response("Not Found", { status: 404 });

  const { overall, byDept } = analyzeCompany(await loadMembers(id, campaign.id), campaign.questionnaire);
  const groups = [overall, ...byDept];
  const rows: (string | number | null)[][] = [
    [`${company.name} ${campaign.name} 集団分析結果`],
    ["※受検者10人未満の集団は個人特定防止のため集計値を出力しません"],
    [],
    ["集団", "受検者数", "高ストレス者数", "仕事の量的負担", "仕事のコントロール", "上司の支援", "同僚の支援", "健康リスク(量-コントロール)", "健康リスク(職場の支援)", "総合健康リスク"],
    ...groups.map((g) => {
      const c = g.charts.MIXED;
      if (g.suppressed || !c) return [g.label, g.n, "", "", "", "", "", "", "", ""];
      return [g.label, g.n, g.highStress, c.means.quantity.toFixed(1), c.means.control.toFixed(1), c.means.supervisor.toFixed(1), c.means.coworker.toFixed(1), c.riskQuantityControl, c.riskSupport, c.riskTotal];
    }),
    [],
    ["尺度別平均評価点（5段階）", ...groups.map((g) => g.label)],
    ...overall.scaleMeans.map((s, i) => [
      s.name,
      ...groups.map((g) => (g.suppressed ? "" : g.scaleMeans[i]?.mean.toFixed(2) ?? "")),
    ]),
  ];
  if (campaign.questionnaire === "BJSQ80") {
    rows.push([], ["80項目版 追加尺度（偏差値・全国標準値比較）", ...groups.map((g) => g.label)]);
    for (const [i, s] of overall.newScales.entries()) {
      rows.push([s.name, ...groups.map((g) => (g.suppressed ? "" : g.newScales[i]?.tScore.toFixed(1) ?? ""))]);
    }
  }
  await audit(user.id, "EXPORT_GROUP_CSV", { companyId: id, targetType: "Campaign", targetId: campaign.id });
  return csvResponse(`集団分析_${company.name}_${campaign.name}.csv`, rows);
}
