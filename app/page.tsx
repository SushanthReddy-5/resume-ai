"use client";

import React, {
  ChangeEvent,
  ReactNode,
  useEffect,
  useState,
} from "react";
import Script from "next/script";
import { createClient } from "../utils/supabase/client";

type AnalysisResult = {
  atsScore: number;
  matchingSkills: string[];
  missingSkills: string[];
  importantKeywords: string[];
  responsibilities: string[];
  tailoredResume: string;
};

const supabase = createClient();

function cleanText(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/\*\*/g, "")
    .replace(/CEHV13/gi, "CEH V13")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function SkillChip({
  children,
  missing = false,
}: {
  children: ReactNode;
  missing?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium ${
        missing
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : "border-emerald-200 bg-emerald-50 text-emerald-700"
      }`}
    >
      {missing ? "+" : "✓"} {children}
    </span>
  );
}

function KeywordChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 shadow-sm">
      {children}
    </span>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h4 className="mb-3 border-b border-slate-200 pb-2 text-sm font-bold tracking-wide text-slate-900">
      {children}
    </h4>
  );
}

function ResumeContent({ resume }: { resume: string }) {
  const text = cleanText(resume);

  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const headings = new Set([
    "PROFESSIONAL SUMMARY",
    "SUMMARY",
    "SKILLS",
    "TECHNICAL SKILLS",
    "PROJECTS",
    "CERTIFICATIONS",
    "EDUCATION",
    "EXPERIENCE",
    "INTERNSHIPS",
  ]);

  let candidateName = "SUSHANTH REDDY";
  let candidateTitle = "Cybersecurity | Ethical Hacking | Security Analysis";

  let startIndex = 0;

  if (
    lines[0] &&
    !headings.has(lines[0].toUpperCase()) &&
    lines[0].length < 60
