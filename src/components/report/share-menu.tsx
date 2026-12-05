"use client";

import { BadgeCheck, BriefcaseBusiness, LayoutTemplate, Link2, Share2 } from "lucide-react";
import { openRecruiterLink } from "@/components/brief/recruiter-links";
import { ActionMenu } from "@/components/ui/action-menu";
import { openEmbedBadge } from "./embed-badge";
import { openReadmeCards } from "./readme-cards";
import { copyShareLink } from "./share-button";

/** The hero's one "Share" button: the link, the README badge and the README cards. The dialogs are mounted next to it. */
export function ShareMenu({ path, recruiter = false }: { path: string; /** Signed in: offer the private recruiter link. */ recruiter?: boolean }) {
  return (
    <ActionMenu
      label="Share"
      testId="share-menu"
      icon={<Share2 aria-hidden="true" className="size-4" />}
      items={[
        { id: "copy-link", label: "Copy share link", hint: "Anyone with the link can open this report.", icon: <Link2 aria-hidden="true" />, onSelect: () => void copyShareLink(path) },
        { id: "embed-badge", label: "Embed badge", hint: "A score badge for any README.", icon: <BadgeCheck aria-hidden="true" />, onSelect: openEmbedBadge },
        { id: "readme-cards", label: "README cards", hint: "Animated stats, streak and skills cards.", icon: <LayoutTemplate aria-hidden="true" />, onSelect: openReadmeCards },
        ...(recruiter
          ? [{ id: "recruiter-link", label: "Recruiter link", hint: "A private one-page brief to send with an application.", icon: <BriefcaseBusiness aria-hidden="true" />, onSelect: () => openRecruiterLink() }]
          : []),
      ]}
    />
  );
}
