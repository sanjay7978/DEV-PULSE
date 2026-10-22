import { BriefcaseBusiness, GraduationCap, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { requireWorkspacePage } from "@/lib/workspace";
import { hasRole } from "@/lib/workspace-rules";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { org } = await requireWorkspacePage((await params).slug);
  return { title: org.name };
}

export default async function WorkspaceOverviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { org, role } = await requireWorkspacePage((await params).slug);
  const memberCount = await prisma.membership.count({ where: { organizationId: org.id } });

  const steps = [
    {
      icon: UserPlus,
      title: "Invite your team",
      body: memberCount > 1 ? `${memberCount} people are in this workspace.` : "Hiring is a team sport. Invite the people who screen and interview with you.",
      action: hasRole(role, "admin") ? { href: `/w/${org.slug}/settings`, label: "Invite people" } : null,
    },
    {
      icon: BriefcaseBusiness,
      title: "Create a job or campus drive",
      body: "Coming next: post a role, paste its description, and get a pipeline board for it.",
      action: null,
    },
    {
      icon: GraduationCap,
      title: "Add students",
      body: "Coming soon: add candidates by hand, from a placement-cell CSV, or through an apply link, with GitHub, LeetCode and resume evidence collected automatically.",
      action: null,
    },
  ];

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold">Get started</h2>
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title}>
            <Card className="flex h-full flex-col gap-3 p-5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-full bg-primary-soft text-primary">
                  <step.icon aria-hidden="true" className="size-4" />
                </span>
                <span className="font-mono text-xs text-subtle-foreground">Step {index + 1}</span>
              </div>
              <h3 className="font-medium">{step.title}</h3>
              <p className="text-sm text-muted-foreground">{step.body}</p>
              {step.action && (
                <Button asChild variant="outline" size="sm" className="mt-auto self-start">
                  <Link href={step.action.href}>{step.action.label}</Link>
                </Button>
              )}
            </Card>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        Meanwhile, the GitHub tools work as before:{" "}
        <Link href="/dashboard" className="underline underline-offset-2 hover:text-foreground">
          analyze a profile
        </Link>{" "}
        or{" "}
        <Link href="/shortlist" className="underline underline-offset-2 hover:text-foreground">
          rank a shortlist
        </Link>
        .
      </p>
    </div>
  );
}
