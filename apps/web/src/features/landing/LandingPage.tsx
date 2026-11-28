import * as React from "react";
import { Link, Navigate } from "react-router-dom";
import {
  Code2,
  Terminal,
  BookOpen,
  Bot,
  FileCheck2,
  Calendar,
  ArrowRight,
  CheckCircle2,
  Zap,
  Sparkles,
  Copy,
  Check,
  Flame,
} from "lucide-react";
import { useAuth } from "@/features/auth/auth.context";

type PreviewTab = "coding" | "cs" | "ats" | "roadmap" | "mentor";
type CodeLanguage = "Java" | "Python" | "C++" | "JavaScript";

const CODE_SNIPPETS: Record<CodeLanguage, string> = {
  Java: `class Solution {
    public int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> map = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int complement = target - nums[i];
            if (map.containsKey(complement)) {
                return new int[] { map.get(complement), i };
            }
            map.put(nums[i], i);
        }
        return new int[] {};
    }
}`,
  Python: `class Solution:
    def twoSum(self, nums: list[int], target: int) -> list[int]:
        seen = {}
        for i, num in enumerate(nums):
            complement = target - num
            if complement in seen:
                return [seen[complement], i]
            seen[num] = i
        return []`,
  "C++": `class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        unordered_map<int, int> seen;
        for (int i = 0; i < (int)nums.size(); ++i) {
            int comp = target - nums[i];
            if (seen.count(comp)) return {seen[comp], i};
            seen[nums[i]] = i;
        }
        return {};
    }
};`,
  JavaScript: `var twoSum = function(nums, target) {
    const map = new Map();
    for (let i = 0; i < nums.length; i++) {
        const comp = target - nums[i];
        if (map.has(comp)) return [map.get(comp), i];
        map.set(nums[i], i);
    }
    return [];
};`,
};

interface MentorQA {
  question: string;
  badge: string;
  title: string;
  content: string[];
  callout: string;
}

const MENTOR_PREVIEWS: Record<string, MentorQA> = {
  deadlock: {
    question: "Explain Deadlock with an analogy",
    badge: "OS • Coffman Conditions",
    title: "Everyday Analogy: The Single-Lane Bridge",
    content: [
      "Think of two cars meeting in the middle of a 1-lane narrow mountain bridge:",
      "• Mutual Exclusion: Only one vehicle fits on the crossing at once.",
      "• Hold & Wait: Car A holds its bridge segment while waiting for Car B to reverse.",
      "• No Preemption: Neither driver can forcibly tow the other car away.",
      "• Circular Wait: Car A waits for Car B; Car B stubbornly waits for Car A.",
    ],
    callout: "💡 Prevent ANY ONE condition (e.g. timeout or reverse protocol) and deadlock is broken.",
  },
  binarySearch: {
    question: "Why did my binary search loop fail?",
    badge: "DSA • Edge Cases",
    title: "Classic Bug: Integer Overflow & Midpoint Update",
    content: [
      "Two most common reasons binary search loops fail or freeze:",
      "1. Off-by-one pointer jump: Always use `left = mid + 1` or `right = mid - 1`. Setting `left = mid` causes infinite loops on 2-element arrays.",
      "2. Integer overflow: Use `mid = left + (right - left) / 2` instead of `(left + right) / 2` to avoid 32-bit integer overflow.",
      "3. Loop condition: Use `while (left <= right)` when searching for an exact value, or `while (left < right)` for lower-bound/upper-bound bisect.",
    ],
    callout: "🔍 Quick fix: Trace an array of length 2 ([1, 3], target 3) to verify termination.",
  },
  behavioral: {
    question: "How to answer 'Tell me about yourself'?",
    badge: "HR & Behavioral • STAR Framework",
    title: "The Present-Past-Future Structure",
    content: [
      "Deliver a 90-second structured pitch in three distinct acts:",
      "1. Present: Who you are right now (degree, primary tech stack like Java/React, and recent production-grade project).",
      "2. Past: 1 concrete story where you solved a real engineering constraint (e.g. reduced API response latency by 40% with caching).",
      "3. Future: Why this exact company and role align with where you want to deepen your distributed systems skills.",
    ],
    callout: "🎯 Pro-tip: Never recite your resume line-by-line; highlight impact and metrics.",
  },
};

const CS_TOPICS: Record<
  string,
  { subject: string; title: string; badge: string; concept: string; trap: string; interviewQ: string }
> = {
  OS: {
    subject: "OPERATING SYSTEMS",
    title: "Topic #04: Process vs Thread & Context Switching",
    badge: "MUST_KNOW • Zero-Background",
    concept:
      "A Process is an isolated running program with its own virtual address space (PCB, stack, heap, code). A Thread is a lightweight execution unit sharing the process heap and file descriptors.",
    trap: "Thread switching is orders-of-magnitude faster because it does NOT invalidate CPU TLB caches. Process switching forces full MMU page table cache invalidation.",
    interviewQ:
      "Q: Why can race conditions occur between threads but not between independent processes without IPC?",
  },
  DBMS: {
    subject: "DATABASE MANAGEMENT SYSTEMS",
    title: "Topic #05: ACID Properties & Transaction Isolation Levels",
    badge: "CORE • Placement Essential",
    concept:
      "Atomicity (all or nothing), Consistency (preserves schema invariants), Isolation (concurrent transactions execute without interfering), Durability (committed writes survive system crashes via WAL).",
    trap: "Read Committed prevents Dirty Reads, but allows Non-Repeatable Reads. Repeatable Read prevents Non-Repeatable Reads, but allows Phantom Reads in standard SQL.",
    interviewQ:
      "Q: How does Write-Ahead Logging (WAL) guarantee Durability during sudden power loss?",
  },
  "System Design": {
    subject: "HIGH-LEVEL SYSTEM DESIGN",
    title: "Topic #03: Scalable Caching & Cache Invalidation",
    badge: "HLD • SDE-1 Ready",
    concept:
      "Caches (Redis / Memcached) sit between API servers and databases to serve hot data at sub-millisecond latencies. Cache patterns: Cache-Aside, Write-Through, Write-Back.",
    trap: "Cache Stampede / Thundering Herd occurs when a hot cache key expires and thousands of concurrent requests slam the primary database simultaneously. Mitigate with distributed mutexes.",
    interviewQ:
      "Q: How would you design cache invalidation for a high-traffic e-commerce product inventory page?",
  },
  HR: {
    subject: "BEHAVIORAL & HR PREPARATION",
    title: "Topic #01: Tell Me About Yourself & Project Defense",
    badge: "MUST_KNOW • STAR Framework",
    concept:
      "Situation (context and scale), Task (your specific engineering responsibility), Action (technical decisions and trade-offs you made), Result (measurable business or performance metrics).",
    trap: "Focusing solely on team accomplishments ('we built') without clearly defining your individual technical contributions ('I architected the database schema and indexing strategy').",
    interviewQ:
      "Q: Tell me about a time you had a technical disagreement with a teammate. How did you resolve it?",
  },
};

export function LandingPage() {
  const { isAuthenticated, isInitializing } = useAuth();
  const [activeTab, setActiveTab] = React.useState<PreviewTab>("coding");
  const [selectedLanguage, setSelectedLanguage] = React.useState<CodeLanguage>("Java");
  const [activeMentorChip, setActiveMentorChip] = React.useState<string>("deadlock");
  const [selectedCsSubject, setSelectedCsSubject] = React.useState<string>("OS");
  const [copiedCode, setCopiedCode] = React.useState(false);

  // Interactive roadmap checkboxes state
  const [roadmapTasks, setRoadmapTasks] = React.useState<Record<string, boolean>>({
    t1: true,
    t2: true,
    t3: true,
    t4: false,
    t5: false,
  });

  const toggleRoadmapTask = (id: string) => {
    setRoadmapTasks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // If user is already authenticated, redirect to /dashboard
  if (!isInitializing && isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleCopyCode = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const completedCount = Object.values(roadmapTasks).filter(Boolean).length;
  const progressPercent = Math.round((completedCount / Object.keys(roadmapTasks).length) * 100);

  return (
    <div className="min-h-screen bg-[#0F0F11] text-[#E4E4E7] font-sans selection:bg-[#10B981]/20 selection:text-[#10B981] relative">
      {/* Subtle Background Radial Mesh & Engineering Grid */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-15%,rgba(16,185,129,0.12),rgba(15,15,17,0))] pointer-events-none" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#2424290a_1px,transparent_1px),linear-gradient(to_bottom,#2424290a_1px,transparent_1px)] bg-[size:3.5rem_3.5rem] pointer-events-none" />

      {/* 1. Sticky Navigation Bar */}
      <header className="sticky top-0 z-50 border-b border-[#242429] bg-[#0F0F11]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Brand Logo & Wordmark */}
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#10B981] text-[#0F0F11] shadow-xs group-hover:bg-[#059669] transition-colors">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4"
                stroke="currentColor"
                strokeWidth="2.5"
                aria-hidden="true"
              >
                <path
                  d="M5 6h14M12 6v12M8 14l4 4 4-4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold tracking-tight text-white group-hover:text-[#10B981] transition-colors">
                TechQuery AI
              </span>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#71717A]">
                Placement Studio
              </span>
            </div>
          </Link>

          {/* Desktop Center Links */}
          <nav className="hidden md:flex items-center gap-6">
            <a
              href="#workbench"
              className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors"
            >
              Workbench Tour
            </a>
            <a
              href="#modules"
              className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors"
            >
              All 6 Modules
            </a>
          </nav>

          {/* Right Action CTAs */}
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="text-xs font-medium text-[#D4D4D8] hover:text-white px-3.5 py-1.5 rounded-md hover:bg-[#151518] border border-transparent hover:border-[#242429] transition-colors"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#10B981] hover:bg-[#059669] text-[#0F0F11] px-3.5 py-1.5 rounded-lg transition-all shadow-xs"
            >
              Start Free Prep
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* SECTION 1: 360° Fresher Hero & Interactive 5-Tab Live Workbench Preview */}
      <section id="workbench" className="relative overflow-hidden pt-12 pb-16 sm:pt-20 sm:pb-24 border-b border-[#242429]/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="flex flex-col items-center text-center">
            {/* 360° All-Rounder Fresher Placement Badge */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-[#242429] bg-[#151518] text-[#10B981] text-xs font-mono mb-6 shadow-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
              <span>360° All-Rounder Placement Workbench for Freshers</span>
            </div>

            {/* Main Headline */}
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white max-w-4xl leading-[1.12]">
              Everything You Need to Crack Your First Tech Offer—
              <span className="text-[#10B981]">In One Studio</span>.
            </h1>

            {/* Subheadline */}
            <p className="mt-5 text-sm sm:text-base lg:text-lg text-[#A1A1AA] max-w-3xl leading-relaxed">
              Practice 520 curated DSA problems, run code in a 102-problem IDE &amp; timed OAs, learn 210
              beginner-to-interview CS &amp; HR topics, audit your resume against JDs, follow adaptive AI roadmaps,
              and clear doubts with a 1-on-1 AI Mentor.
            </p>

            {/* CTA Buttons */}
            <div className="mt-8 flex flex-col sm:flex-row items-center gap-3.5 w-full sm:w-auto">
              <Link
                to="/register"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#0F0F11] font-semibold text-sm transition-all shadow-md hover:shadow-[#10B981]/25"
              >
                Launch Free Workbench
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#151518] hover:bg-[#1E1E22] text-[#E4E4E7] border border-[#242429] hover:border-[#3F3F46] font-medium text-sm transition-all"
              >
                Sign In to Account
              </Link>
            </div>

            {/* Compact Inline Metric Pills */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5 text-xs font-mono text-[#D4D4D8]">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#242429] bg-[#151518]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                <strong className="text-white">520</strong> DSA Problems
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#242429] bg-[#151518]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                <strong className="text-white">102</strong> Runnable IDE Problems
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#242429] bg-[#151518]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                <strong className="text-white">210</strong> CS &amp; HR Topics
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#242429] bg-[#151518]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                ATS Match &amp; AI Roadmaps
              </span>
            </div>
          </div>

          {/* Interactive 5-Tab Live Workbench Mockup with 2-Row Non-Clipping Header */}
          <div className="mt-12 max-w-5xl mx-auto rounded-2xl border border-[#242429] bg-[#151518] shadow-2xl overflow-hidden">
            {/* ROW 1: Window Traffic Lights & Address Bar */}
            <div className="flex items-center justify-between border-b border-[#242429] bg-[#121215] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="h-2.5 w-2.5 rounded-full bg-[#EF4444]/80" />
                  <div className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]/80" />
                  <div className="h-2.5 w-2.5 rounded-full bg-[#10B981]/80" />
                </div>
                <span className="ml-2 text-[11px] font-mono text-[#71717A]">
                  workbench.techquery.ai
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono text-[#10B981]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
                <span>Live Interactive Demo</span>
              </div>
            </div>

            {/* ROW 2: Dedicated Segmented Tab Bar Row (Zero-Clipping on Desktop & Mobile) */}
            <div className="flex items-center gap-1.5 border-b border-[#242429] bg-[#151518] px-3 py-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab("coding")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all shrink-0 ${
                  activeTab === "coding"
                    ? "bg-[#242429] text-[#10B981] font-semibold border border-[#3F3F46] shadow-xs"
                    : "text-[#A1A1AA] hover:text-white hover:bg-[#1A1A1E]"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                DSA &amp; Coding IDE
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("cs")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all shrink-0 ${
                  activeTab === "cs"
                    ? "bg-[#242429] text-[#10B981] font-semibold border border-[#3F3F46] shadow-xs"
                    : "text-[#A1A1AA] hover:text-white hover:bg-[#1A1A1E]"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                CS &amp; HR Studio
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("ats")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all shrink-0 ${
                  activeTab === "ats"
                    ? "bg-[#242429] text-[#10B981] font-semibold border border-[#3F3F46] shadow-xs"
                    : "text-[#A1A1AA] hover:text-white hover:bg-[#1A1A1E]"
                }`}
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                ATS &amp; JD Match
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("roadmap")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all shrink-0 ${
                  activeTab === "roadmap"
                    ? "bg-[#242429] text-[#10B981] font-semibold border border-[#3F3F46] shadow-xs"
                    : "text-[#A1A1AA] hover:text-white hover:bg-[#1A1A1E]"
                }`}
              >
                <Calendar className="h-3.5 w-3.5" />
                AI Roadmap
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("mentor")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all shrink-0 ${
                  activeTab === "mentor"
                    ? "bg-[#242429] text-[#10B981] font-semibold border border-[#3F3F46] shadow-xs"
                    : "text-[#A1A1AA] hover:text-white hover:bg-[#1A1A1E]"
                }`}
              >
                <Bot className="h-3.5 w-3.5" />
                AI Mentor
              </button>
            </div>

            {/* TAB 1: DSA & Coding IDE (DEFAULT ACTIVE TAB) */}
            {activeTab === "coding" && (
              <div className="p-4 sm:p-6 bg-[#0F0F11] space-y-4">
                {/* Editor Top Bar with Language Tabs & Copy Button */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#242429] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#10B981]/20 text-[#10B981] font-mono text-xs font-bold">
                      EASY
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-white font-mono">
                      Problem #01: Two Sum
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Multi-Language Switcher */}
                    <div className="flex items-center rounded-lg border border-[#242429] bg-[#121215] p-0.5 text-xs font-mono">
                      {(["Java", "Python", "C++", "JavaScript"] as CodeLanguage[]).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setSelectedLanguage(lang)}
                          className={`px-2.5 py-1 rounded-md transition-colors ${
                            selectedLanguage === lang
                              ? "bg-[#242429] text-[#10B981] font-semibold"
                              : "text-[#A1A1AA] hover:text-white"
                          }`}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyCode(CODE_SNIPPETS[selectedLanguage])}
                      className="p-1.5 rounded-md border border-[#242429] bg-[#151518] text-[#A1A1AA] hover:text-white hover:border-[#3F3F46] transition-colors"
                      title="Copy snippet"
                    >
                      {copiedCode ? (
                        <Check className="h-3.5 w-3.5 text-[#10B981]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Code Window */}
                <div className="rounded-xl border border-[#242429] bg-[#121215] p-4 font-mono text-xs leading-relaxed text-[#D4D4D8] overflow-x-auto">
                  <pre className="text-[#10B981]">
                    <code>{CODE_SNIPPETS[selectedLanguage]}</code>
                  </pre>
                </div>

                {/* Real-time Telemetry & Test Case Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30 font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      20/20 Test Cases Passed (ACCEPTED)
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-[#71717A]">
                    <span>Runtime: <strong className="text-white">1.4 ms</strong></span>
                    <span>Memory: <strong className="text-white">42.1 MB</strong></span>
                    <span className="text-[#10B981]">Beats 94.2%</span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: CS & HR Studio */}
            {activeTab === "cs" && (
              <div className="p-4 sm:p-6 bg-[#0F0F11] space-y-4">
                {/* 8-Subject Pill Switcher */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none border-b border-[#242429]">
                  {Object.keys(CS_TOPICS).map((subjKey) => (
                    <button
                      key={subjKey}
                      type="button"
                      onClick={() => setSelectedCsSubject(subjKey)}
                      className={`px-3 py-1 rounded-md text-xs font-mono transition-colors shrink-0 ${
                        selectedCsSubject === subjKey
                          ? "bg-[#242429] text-[#10B981] font-semibold border border-[#3F3F46]"
                          : "text-[#A1A1AA] hover:text-white hover:bg-[#151518]"
                      }`}
                    >
                      {CS_TOPICS[subjKey].subject}
                    </button>
                  ))}
                </div>

                {/* Topic Progression Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-white font-bold text-sm">
                    {CS_TOPICS[selectedCsSubject].title}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#10B981]/20 text-[#10B981] font-semibold text-[11px]">
                    {CS_TOPICS[selectedCsSubject].badge}
                  </span>
                </div>

                {/* Concept and Trap Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="rounded-lg border border-[#242429] bg-[#151518] p-3.5 space-y-2">
                    <h4 className="text-xs font-bold text-white font-mono flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                      Day 1 Core Concept
                    </h4>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      {CS_TOPICS[selectedCsSubject].concept}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#242429] bg-[#151518] p-3.5 space-y-2">
                    <h4 className="text-xs font-bold text-white font-mono flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                      Interview Trap &amp; Optimization
                    </h4>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      {CS_TOPICS[selectedCsSubject].trap}
                    </p>
                  </div>
                </div>

                {/* Actual Interview Question */}
                <div className="rounded-lg border border-[#242429] bg-[#121215] p-3.5 text-xs">
                  <span className="text-[10px] font-mono uppercase text-[#10B981] font-bold block mb-1">
                    Classic Placement Interview Question
                  </span>
                  <p className="font-semibold text-white">
                    {CS_TOPICS[selectedCsSubject].interviewQ}
                  </p>
                </div>
              </div>
            )}

            {/* TAB 3: ATS & JD Match */}
            {activeTab === "ats" && (
              <div className="p-4 sm:p-6 bg-[#0F0F11] space-y-5">
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#242429] pb-4">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#10B981] font-bold block">
                      Target Role Deconstructed
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      Senior Backend Engineer (Distributed Systems) • Acme Cloud
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-[#10B981]/15 text-[#10B981] font-mono text-xs font-bold border border-[#10B981]/30">
                      ✓ 88% Match Score (HIGH)
                    </span>
                  </div>
                </div>

                {/* Score Breakdown Bar Matrix */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs font-mono">
                  <div className="rounded-lg border border-[#242429] bg-[#151518] p-3">
                    <div className="flex items-center justify-between text-[#A1A1AA] mb-1">
                      <span>Must-Have (50%)</span>
                      <strong className="text-white">92%</strong>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#242429] overflow-hidden">
                      <div className="h-full bg-[#10B981] rounded-full w-[92%]" />
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#242429] bg-[#151518] p-3">
                    <div className="flex items-center justify-between text-[#A1A1AA] mb-1">
                      <span>Nice-to-Have (20%)</span>
                      <strong className="text-white">80%</strong>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#242429] overflow-hidden">
                      <div className="h-full bg-[#10B981] rounded-full w-[80%]" />
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#242429] bg-[#151518] p-3">
                    <div className="flex items-center justify-between text-[#A1A1AA] mb-1">
                      <span>Experience (20%)</span>
                      <strong className="text-white">90%</strong>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#242429] overflow-hidden">
                      <div className="h-full bg-[#10B981] rounded-full w-[90%]" />
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#242429] bg-[#151518] p-3">
                    <div className="flex items-center justify-between text-[#A1A1AA] mb-1">
                      <span>Domain Match (10%)</span>
                      <strong className="text-white">85%</strong>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#242429] overflow-hidden">
                      <div className="h-full bg-[#10B981] rounded-full w-[85%]" />
                    </div>
                  </div>
                </div>

                {/* 14 Detected Skills & Interactive Gap Closure Pill */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-mono text-[#A1A1AA]">
                      14 Extracted Skills from Candidate Resume:
                    </span>
                    <button
                      type="button"
                      className="text-[11px] font-mono text-[#F59E0B] hover:underline"
                    >
                      + Add System Design Caching &amp; Redis
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs font-mono">
                    {[
                      "Java",
                      "Spring Boot",
                      "PostgreSQL",
                      "Kafka",
                      "Distributed Systems",
                      "Docker",
                      "Kubernetes",
                      "RESTful APIs",
                      "CI/CD",
                      "Microservices",
                      "Data Structures",
                      "Algorithms",
                      "OOP",
                      "ACID Transactions",
                    ].map((s) => (
                      <span
                        key={s}
                        className="px-2.5 py-1 rounded-md border border-[#242429] bg-[#151518] text-[#D4D4D8] flex items-center gap-1"
                      >
                        <CheckCircle2 className="h-3 w-3 text-[#10B981]" />
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: AI Roadmap */}
            {activeTab === "roadmap" && (
              <div className="p-4 sm:p-6 bg-[#0F0F11] space-y-4">
                {/* Header & Streak Progress */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#242429] pb-3 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <Flame className="h-4 w-4 text-[#F59E0B]" />
                    <span className="font-bold text-white">14-Day Streak</span>
                    <span className="text-[#71717A]">• Target: SDE-1 Placement • 8-Week Plan</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[#A1A1AA]">
                      Interactive Checklist Progress: <strong className="text-[#10B981]">{progressPercent}%</strong>
                    </span>
                  </div>
                </div>

                {/* Week 1 Tasks */}
                <div className="space-y-2">
                  <div className="text-xs font-mono font-semibold text-white">
                    Week 1: Master Two Pointers &amp; Sliding Window
                  </div>

                  <div className="space-y-1.5 text-xs font-mono">
                    {[
                      { id: "t1", label: "Solve Two Sum & Valid Palindrome (Easy)" },
                      { id: "t2", label: "Read Two Pointers Brute vs Optimal Walkthrough" },
                      { id: "t3", label: "Container With Most Water (Medium) in IDE" },
                      { id: "t4", label: "Solve 3 Timed Medium Problems in 60-min OA Simulation" },
                      { id: "t5", label: "Ask AI Mentor for Edge-Case Checklist on Arrays" },
                    ].map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => toggleRoadmapTask(task.id)}
                        className={`w-full flex items-center gap-2.5 p-2.5 rounded-lg border text-left transition-colors ${
                          roadmapTasks[task.id]
                            ? "border-[#10B981]/30 bg-[#10B981]/5 text-white"
                            : "border-[#242429] bg-[#151518] text-[#A1A1AA] hover:text-white hover:border-[#3F3F46]"
                        }`}
                      >
                        <div
                          className={`h-4 w-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                            roadmapTasks[task.id]
                              ? "border-[#10B981] bg-[#10B981] text-[#0F0F11]"
                              : "border-[#3F3F46] bg-[#0F0F11]"
                          }`}
                        >
                          {roadmapTasks[task.id] && <Check className="h-3 w-3 stroke-[3]" />}
                        </div>
                        <span className={roadmapTasks[task.id] ? "line-through text-[#71717A]" : ""}>
                          {task.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: AI Mentor */}
            {activeTab === "mentor" && (
              <div className="p-4 sm:p-6 bg-[#0F0F11] space-y-4">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-[#242429] pb-3 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-[#10B981] animate-ping" />
                    <span className="font-semibold text-white">
                      AI Mentor • Context: {MENTOR_PREVIEWS[activeMentorChip].badge}
                    </span>
                  </div>
                  <span className="text-[#71717A] text-[11px]">Groq Waterfall • Free-Tier Fast</span>
                </div>

                {/* Candidate Message */}
                <div className="flex justify-end">
                  <div className="max-w-md rounded-xl bg-[#242429] px-4 py-2.5 text-xs text-white">
                    {MENTOR_PREVIEWS[activeMentorChip].question}
                  </div>
                </div>

                {/* Mentor Reply */}
                <div className="flex justify-start">
                  <div className="max-w-xl rounded-xl border border-[#242429] bg-[#151518] px-4 py-3 text-xs text-[#E4E4E7] space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#10B981] font-bold">
                      <Sparkles className="h-3.5 w-3.5" />
                      {MENTOR_PREVIEWS[activeMentorChip].title}
                    </div>
                    {MENTOR_PREVIEWS[activeMentorChip].content.map((p, idx) => (
                      <p key={idx} className="text-[#A1A1AA] leading-relaxed text-[11px]">
                        {p}
                      </p>
                    ))}
                    <p className="text-[11px] text-[#10B981] font-mono pt-1">
                      {MENTOR_PREVIEWS[activeMentorChip].callout}
                    </p>
                  </div>
                </div>

                {/* Interactive Sample Doubt Chips */}
                <div className="flex flex-wrap items-center gap-2 pt-2 text-[11px] font-mono">
                  <span className="text-[#71717A]">Click to test doubts:</span>
                  {Object.entries(MENTOR_PREVIEWS).map(([key, item]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveMentorChip(key)}
                      className={`rounded-md border px-3 py-1 transition-colors ${
                        activeMentorChip === key
                          ? "border-[#10B981] bg-[#10B981]/15 text-[#10B981] font-bold"
                          : "border-[#242429] bg-[#121215] text-[#A1A1AA] hover:text-white hover:bg-[#1A1A1E]"
                      }`}
                    >
                      &ldquo;{item.question}&rdquo;
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 2: One Clean 6-Card "360° Placement Toolkit" Grid (#modules) */}
      <section id="modules" className="py-16 sm:py-24 border-b border-[#242429] bg-[#121215]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <span className="text-xs font-mono uppercase tracking-wider text-[#10B981] font-semibold">
              360° Placement Toolkit
            </span>
            <h2 className="mt-2 text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Six Interconnected Modules. One Unified Engineering Studio.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#A1A1AA]">
              No fragmented subscriptions, random spreadsheets, or chaotic bookmarked links.
            </p>
          </div>

          {/* 6 Clean, Non-Repetitive Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* 1. Master DSA Sheet (520 Problems) */}
            <div className="rounded-2xl border border-[#242429] bg-[#151518] p-6 hover:border-[#10B981]/50 transition-all flex flex-col justify-between group">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981]/15 text-[#10B981] group-hover:scale-105 transition-transform">
                    <Code2 className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-[#242429] text-[#D4D4D8]">
                    520 Curated
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-[#10B981] transition-colors">
                  Master DSA Sheet (520 Problems)
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  Progressive pattern sheet from Two Pointers and Sliding Window to Dynamic Programming. Includes
                  brute-to-optimal intuition, dry runs, visual code, and company frequency tags.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap gap-1.5 text-[11px] font-mono text-[#71717A]">
                <span className="px-2 py-0.5 rounded bg-[#121215] text-[#D4D4D8] border border-[#242429]">
                  NeetCode 150
                </span>
                <span className="px-2 py-0.5 rounded bg-[#121215] text-[#D4D4D8] border border-[#242429]">
                  Striver SDE
                </span>
                <span className="px-2 py-0.5 rounded bg-[#121215] text-[#D4D4D8] border border-[#242429]">
                  Company Tags
                </span>
              </div>
            </div>

            {/* 2. Runnable Coding Arena & Timed OAs (102 Problems) */}
            <div className="rounded-2xl border border-[#242429] bg-[#151518] p-6 hover:border-[#10B981]/50 transition-all flex flex-col justify-between group">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981]/15 text-[#10B981] group-hover:scale-105 transition-transform">
                    <Terminal className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-[#242429] text-[#D4D4D8]">
                    2,040 Test Cases
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-[#10B981] transition-colors">
                  Runnable Coding Arena &amp; Timed OAs (102 Problems)
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  Run Java, Python, C++, or JavaScript against 20 edge-case test cases with sub-second execution.
                  Simulate realistic 60-minute Online Assessments with refresh-safe autosave.
                </p>
              </div>
              <div className="mt-5 p-2.5 rounded-lg border border-[#10B981]/30 bg-[#10B981]/5 flex items-center justify-between text-xs font-mono">
                <span className="text-[#10B981] font-semibold">✓ 20/20 Test Cases Passed</span>
                <span className="text-[#71717A]">1.4 ms</span>
              </div>
            </div>

            {/* 3. A-to-Z CS, System Design & HR Studio (210 Topics) */}
            <div className="rounded-2xl border border-[#242429] bg-[#151518] p-6 hover:border-[#10B981]/50 transition-all flex flex-col justify-between group">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981]/15 text-[#10B981] group-hover:scale-105 transition-transform">
                    <BookOpen className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-[#242429] text-[#D4D4D8]">
                    8 Core Subjects
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-[#10B981] transition-colors">
                  A-to-Z CS, System Design &amp; HR Studio (210 Topics)
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  Zero-background progression across OS, DBMS, SQL Queries, Computer Networks, OOP, Software
                  Engineering, System Design, and Behavioral HR with classic interview traps.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap gap-1 text-[10px] font-mono text-[#A1A1AA]">
                {["OS", "DBMS", "SQL", "Networks", "OOP", "SE", "System Design", "HR"].map((s) => (
                  <span key={s} className="px-2 py-0.5 rounded bg-[#121215] border border-[#242429]">
                    {s}
                  </span>
                ))}
              </div>
            </div>

            {/* 4. ATS Resume Score & JD Skill-Gap Matcher */}
            <div className="rounded-2xl border border-[#242429] bg-[#151518] p-6 hover:border-[#10B981]/50 transition-all flex flex-col justify-between group">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981]/15 text-[#10B981] group-hover:scale-105 transition-transform">
                    <FileCheck2 className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25">
                    Deterministic Math
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-[#10B981] transition-colors">
                  ATS Resume Score &amp; JD Skill-Gap Matcher
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  Deconstruct any job description into 4 weighted buckets: 50% must-have skills, 20%
                  nice-to-have, 20% experience, and 10% domain. Pinpoint missing keywords before applying.
                </p>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2 rounded-lg border border-[#242429] bg-[#121215]">
                  <span className="text-[#71717A] text-[10px] block">Must-Have (50%)</span>
                  <strong className="text-white text-xs">92% Matched</strong>
                </div>
                <div className="p-2 rounded-lg border border-[#242429] bg-[#121215]">
                  <span className="text-[#71717A] text-[10px] block">Nice-to-Have (20%)</span>
                  <strong className="text-white text-xs">80% Matched</strong>
                </div>
              </div>
            </div>

            {/* 5. Adaptive AI Study Roadmaps & Streaks */}
            <div className="rounded-2xl border border-[#242429] bg-[#151518] p-6 hover:border-[#10B981]/50 transition-all flex flex-col justify-between group">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F59E0B]/15 text-[#F59E0B] group-hover:scale-105 transition-transform">
                    <Calendar className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/25">
                    Consistency Engine
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-[#10B981] transition-colors">
                  Adaptive AI Study Roadmaps &amp; Streaks
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  Converts detected JD skill gaps into structured day-by-day learning schedules. Track daily
                  streaks, checklist completion, and personalized target placement milestones.
                </p>
              </div>
              <div className="mt-5 p-2.5 rounded-xl border border-[#242429] bg-[#121215] flex items-center justify-between text-xs font-mono">
                <span className="text-white font-semibold">Active Roadmap</span>
                <span className="text-[#F59E0B] font-bold">🔥 14-Day Streak</span>
              </div>
            </div>

            {/* 6. Context-Locked 1-on-1 AI Mentor */}
            <div className="rounded-2xl border border-[#242429] bg-[#151518] p-6 hover:border-[#10B981]/50 transition-all flex flex-col justify-between group">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981]/15 text-[#10B981] group-hover:scale-105 transition-transform">
                    <Bot className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25">
                    Groq Waterfall
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-[#10B981] transition-colors">
                  Context-Locked 1-on-1 AI Mentor
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  Embedded in every problem, CS topic, and assessment. Instant doubt resolution with multi-model
                  rate-limit failover so you never get stuck while coding.
                </p>
              </div>
              <div className="mt-5 p-2.5 rounded-lg border border-[#242429] bg-[#121215] flex items-center justify-between text-xs font-mono">
                <span className="text-[#10B981] font-semibold">Multi-Turn Doubts</span>
                <span className="text-[#71717A]">Free Tier Fast</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Compact Final CTA Banner */}
      <section className="py-16 sm:py-20 border-b border-[#242429] bg-[#0F0F11]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-[#10B981]/30 bg-gradient-to-b from-[#151518] to-[#121215] p-8 sm:p-12 text-center relative overflow-hidden shadow-xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981] text-xs font-mono mb-4">
              <Zap className="h-3.5 w-3.5" />
              <span>Placement Season Ready</span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight max-w-2xl mx-auto">
              Start Your 360° Placement Prep Today
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#A1A1AA] max-w-xl mx-auto leading-relaxed">
              Master curated DSA, practice timed coding assessments, learn core CS &amp; HR fundamentals, and
              audit your resume against real tech roles.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3.5">
              <Link
                to="/register"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#0F0F11] font-semibold text-sm transition-all shadow-md hover:shadow-[#10B981]/20"
              >
                Create Free Account
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#151518] hover:bg-[#1E1E22] text-[#E4E4E7] border border-[#242429] hover:border-[#3F3F46] font-medium text-sm transition-all"
              >
                Sign In to Account
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: Minimal Clean Footer */}
      <footer className="py-8 bg-[#0F0F11] text-xs text-[#71717A]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#10B981] text-[#0F0F11] font-bold text-xs">
              TQ
            </div>
            <span className="font-semibold text-[#D4D4D8]">TechQuery AI</span>
            <span>—</span>
            <span>Built for Software Engineering Placements</span>
          </div>

          <div className="flex items-center gap-6 font-mono text-[11px]">
            <a href="#workbench" className="hover:text-white transition-colors">
              Workbench Tour
            </a>
            <a href="#modules" className="hover:text-white transition-colors">
              All 6 Modules
            </a>
            <Link to="/login" className="hover:text-white transition-colors">
              Sign In
            </Link>
            <Link to="/register" className="text-[#10B981] hover:underline">
              Register
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;