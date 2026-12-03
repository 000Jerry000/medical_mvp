import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decryptJson } from "@/lib/crypto";
import { getSections, type Answers } from "@/lib/stresscheck/questionnaires";
import { QuestionnaireForm } from "./questionnaire-form";
import { isAnswerable } from "@/lib/campaign";

export const metadata: Metadata = { title: "受検" };

export default async function CheckPage({ params }: PageProps<"/employee/check/[campaignId]">) {
  const { campaignId } = await params;
  const user = await requireRole("EMPLOYEE");
  const employee = await prisma.employee.findUniqueOrThrow({ where: { userId: user.id } });

  // 境界: 個人専用 URL の対象となっている自社の実施回以外は存在しないものとして扱う
  if (campaignId !== user.campaignId) notFound();
  const campaign = await prisma.campaign.findFirst({ where: { id: campaignId, companyId: employee.companyId } });
  if (!campaign) notFound();

  let response = await prisma.response.findUnique({
    where: { campaignId_employeeId: { campaignId, employeeId: employee.id } },
  });
  if (response?.status === "SUBMITTED") redirect(`/employee/result/${response.id}`);
  if (!isAnswerable(campaign)) redirect("/employee");

  if (!response) {
    response = await prisma.response.create({
      data: { campaignId, employeeId: employee.id, companyId: employee.companyId },
    });
  }

  const answers = decryptJson<Answers>(response.answersEnc) ?? {};

  return (
    <QuestionnaireForm
      responseId={response.id}
      campaignName={campaign.name}
      sections={getSections(campaign.questionnaire)}
      initialAnswers={answers}
    />
  );
}
