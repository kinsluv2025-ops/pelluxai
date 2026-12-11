import { useEffect, useRef, useState } from "react";
import { createClientId } from "@/lib/client-id";
import { Check, FileCode2, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createProject, generateProject, getBuildLiveText } from "@/lib/app.functions";
import { reviewBuildRequest } from "@/lib/project-build.functions";

type Question = { question: string; options: string[] };
type Phase = "asking" | "questions" | "building";

/** Lovable-style new project flow: quick questions, then live AI writing with file chips. */
export function NewProjectBuilder({ prompt, onDone, onCancel, onError }: {
  prompt: string;
  onDone: (projectId: string, name: string, fileCount: number) => void;
  onCancel: () => void;
  onError: (e: unknown) => void;
}) {
  const [phase, setPhase] = useState<Phase>("asking");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [approach, setApproach] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [live, setLive] = useState("");
  const [step, setStep] = useState(0);
  const [files, setFiles] = useState<string[]>([]);
  const started = useRef(false);
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const title = prompt.replace(/\s+/g, " ").trim().split(" ").slice(0, 4).join(" ").slice(0, 60) || "New project";
        const p = await createProject({ data: { name: title } });
        setProjectId(p.id);
        const review = await reviewBuildRequest({ data: { projectId: p.id, instruction: prompt.slice(0, 20_000) } });
        setApproach(review.approach ?? "");
        if (!review.clear && review.questions?.length) {
          setQuestions(review.questions.slice(0, 3));
          setPhase("questions");
        } else build(p.id, {});
      } catch (e) { onError(e); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function build(id: string, picked: Record<number, string>) {
    setPhase("building");
    const extra = questions.map((q, i) => (picked[i] ? `- ${q.question} ${picked[i]}` : "")).filter(Boolean).join("\n");
    const buildId = createClientId();
    let stop = false;
    const poll = async () => {
      while (!stop) {
        await new Promise((r) => setTimeout(r, 1200));
        try {
          const r = await getBuildLiveText({ data: { projectId: id, buildId } });
          if (r.text) setLive(r.text);
        } catch { /* keep trying */ }
      }
    };
    void poll();
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, 2)), 6000);
    generateProject({ data: { prompt: extra ? `${prompt}\n\nOwner's choices:\n${extra}` : prompt, projectId: id, buildId } })
      .then((res) => { setStep(3); onDone(res.projectId, res.name, res.fileCount); })
      .catch(onError)
      .finally(() => { stop = true; clearInterval(timer); });
  }

  // Remember every "=== FILE: CREATE path ===" marker seen, even after it scrolls out of the saved text.
  useEffect(() => {
    const found = [...live.matchAll(/=== FILE:\s*(?:CREATE|UPDATE|DELETE)?\s*([^\s=]+)\s*===/gi)].map((m) => m[1]!);
    if (found.length) setFiles((prev) => Array.from(new Set([...prev, ...found])).slice(0, 30));
  }, [live]);

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [live]);

  const steps = ["Planning your app", "Writing the files", "Checking the code", "Opening your project"];

  return (
    <div className="space-y-4 rounded-xl border border-border bg-background/40 p-4" role="status">
      <div className="rounded-lg bg-muted/50 p-3 text-sm"><span className="font-medium">You:</span> {prompt.split("\n\nAlso include REAL user accounts")[0]!.slice(0, 400)}</div>
      {phase === "asking" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Pellux AI is reading your idea…</p>
      )}
      {approach && <p className="text-sm">{approach}</p>}
      {phase === "questions" && projectId && (
        <div className="space-y-4">
          {questions.map((q, i) => (
            <div key={i} className="space-y-2">
              <p className="text-sm font-medium">{q.question}</p>
              <div className="flex flex-wrap gap-2">
                {q.options.map((o) => (
                  <button key={o} type="button" onClick={() => setAnswers((a) => ({ ...a, [i]: o }))}
                    className={`rounded-full border px-3 py-1.5 text-xs transition ${answers[i] === o ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}>
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => build(projectId, answers)}><Sparkles className="size-4" /> Build with my choices</Button>
            <Button type="button" variant="outline" onClick={() => build(projectId, {})}>Build now — you decide</Button>
            <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      )}
      {phase === "building" && (
        <div className="space-y-3">
          <ol className="space-y-1.5 text-sm">
            {steps.map((s, i) => (
              <li key={s} className={`flex items-center gap-2 ${i > step ? "text-muted-foreground" : ""}`}>
                {i < step ? <Check className="size-4 text-primary" /> : i === step ? <Loader2 className="size-4 animate-spin" /> : <span className="size-4" />} {s}
              </li>
            ))}
          </ol>
          {files.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {files.map((f) => (
                <span key={f} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-xs"><FileCode2 className="size-3" /> {f}</span>
              ))}
            </div>
          )}
          {live && (
            <pre ref={logRef} className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-[11px] leading-relaxed text-muted-foreground">
              {live.slice(-4000)}<span className="animate-pulse">▍</span>
            </pre>
          )}
          <p className="text-xs text-muted-foreground">Keep going — your project is saved even if you leave this page.</p>
        </div>
      )}
    </div>
  );
}
