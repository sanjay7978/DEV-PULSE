"use client";

import { labelClass } from "@/components/hiring/form-styles";
import { Input } from "@/components/ui/input";

export interface CandidateFormValues {
  name: string;
  githubUsername: string;
  email: string;
  college: string;
  graduationYear: string;
  leetcodeUsername: string;
  codeforcesHandle: string;
}

export const EMPTY_CANDIDATE: CandidateFormValues = { name: "", githubUsername: "", email: "", college: "", graduationYear: "", leetcodeUsername: "", codeforcesHandle: "" };

/** The candidate inputs, shared by "Add candidate" and the profile's edit form. */
export function CandidateFields({ idPrefix, values, onChange, disabled }: { idPrefix: string; values: CandidateFormValues; onChange: (values: CandidateFormValues) => void; disabled?: boolean }) {
  const field = (key: keyof CandidateFormValues, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div>
      <label htmlFor={`${idPrefix}-${key}`} className={labelClass}>
        {label}
      </label>
      <Input id={`${idPrefix}-${key}`} className="mt-2 h-10" value={values[key]} onChange={(event) => onChange({ ...values, [key]: event.target.value })} disabled={disabled} {...props} />
    </div>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {field("name", "Name", { required: true, maxLength: 120, placeholder: "Priya Sharma", autoComplete: "off" })}
      {field("githubUsername", "GitHub username", { maxLength: 100, placeholder: "priya-dev or github.com/priya-dev", autoComplete: "off", spellCheck: false })}
      {field("email", "Email", { type: "email", maxLength: 254, placeholder: "priya@college.edu", autoComplete: "off" })}
      {field("college", "College", { maxLength: 160, placeholder: "Optional", autoComplete: "off" })}
      {field("graduationYear", "Graduation year", { inputMode: "numeric", maxLength: 4, placeholder: "2027", autoComplete: "off" })}
      {field("leetcodeUsername", "LeetCode username", { maxLength: 100, placeholder: "Optional, or leetcode.com/u/… link", autoComplete: "off", spellCheck: false })}
      {field("codeforcesHandle", "Codeforces handle", { maxLength: 100, placeholder: "Optional, or codeforces.com/profile/… link", autoComplete: "off", spellCheck: false })}
    </div>
  );
}
