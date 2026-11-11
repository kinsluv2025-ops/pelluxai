import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { MessageSquare, ImageIcon, PlaySquare, Code2, Terminal, ArrowRight, Sparkles, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import neonCity from "@/assets/gallery-neon-city.jpg";
import desert from "@/assets/gallery-desert.jpg";
import jellyfish from "@/assets/gallery-jellyfish.jpg";
import cliffCity from "@/assets/hero-cliff-city.jpg";
import showcaseVideo from "@/assets/home-showcase.mp4.asset.json";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const DEMO = {
  Chat: { icon: MessageSquare, to: "/chat", prompts: ["Draft a pitch for my startup", "Explain black holes simply", "Plan a 5-day trip to Lagos"] },
  Image: { icon: ImageIcon, to: "/images", prompts: ["Cyberpunk street at dusk, cinematic", "Minimal logo for a coffee brand", "Portrait in golden hour light"] },
  Video: { icon: PlaySquare, to: "/videos", prompts: ["Drone shot over Iceland waterfalls", "Astronaut walking on Mars", "Ocean waves in slow motion"] },
  Code: { icon: Code2, to: "/projects", prompts: ["Build a crypto portfolio tracker", "Make a restaurant booking site", "Create a todo app with login"] },
} as const;
type Tab = keyof typeof DEMO;

function SectionTitle({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="mx-auto mb-8 max-w-2xl text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-cyan">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
      {body && <p className="mt-3 text-muted-foreground">{body}</p>}
    </div>
  );
}

export function PromptDemo() {
  const [tab, setTab] = useState<Tab>("Image");
  const [text, setText] = useState<string>(DEMO.Image.prompts[0]);
  const navigate = useNavigate();
  return (
    <section className="relative mx-auto max-w-4xl px-5 py-16">
      <SectionTitle eyebrow="Try it live" title="Type an idea. Pellux does the rest." />
      <div className="rounded-3xl border border-border bg-card/60 p-4 shadow-[var(--glow-brand)] backdrop-blur sm:p-6">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(DEMO) as Tab[]).map((t) => {
            const Icon = DEMO[t].icon;
            return (
              <button key={t} type="button" onClick={() => { setTab(t); setText(DEMO[t].prompts[0]); }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${tab === t ? "border-brand-violet bg-brand-violet/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
                <Icon className="size-4" aria-hidden /> {t}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-border bg-background/70 p-3 sm:flex-row sm:items-center">
          <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Your prompt"
            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-base outline-none placeholder:text-muted-foreground" placeholder="Describe what you want…" />
          <Button className="gap-2" onClick={() => void navigate({ to: DEMO[tab].to })}>
            <Sparkles className="size-4" aria-hidden /> Run
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {DEMO[tab].prompts.map((p) => (
            <button key={p} type="button" onClick={() => setText(p)}
              className="rounded-full border border-border bg-background/40 px-3 py-1 text-xs text-muted-foreground hover:border-brand-cyan hover:text-foreground">{p}</button>
          ))}
        </div>
      </div>
    </section>
  );
}

function Bento({ className = "", icon: Icon, title, body, to, children }: { className?: string; icon: typeof MessageSquare; title: string; body: string; to: string; children?: React.ReactNode }) {
  return (
    <Link to={to} className={`group relative overflow-hidden rounded-3xl border border-border bg-[image:var(--gradient-surface)] p-5 transition-all hover:-translate-y-0.5 hover:border-brand-violet ${className}`}>
      <span className="grid size-10 place-items-center rounded-xl border border-border bg-background/60"><Icon className="size-5 text-brand-cyan" aria-hidden /></span>
      <h3 className="mt-4 text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      {children && <div className="mt-4">{children}</div>}
      <ArrowRight className="absolute right-5 top-5 size-4 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-foreground" aria-hidden />
    </Link>
  );
}

export function FeatureBento() {
  return (
    <section className="relative mx-auto max-w-6xl px-5 py-16">
      <SectionTitle eyebrow="Everything in one place" title="One workspace, every kind of creation" body="Chat, images, video and full apps — no switching between tools." />
      <div className="grid gap-4 md:grid-cols-3">
        <Bento className="md:col-span-2" icon={MessageSquare} title="Chat & Voice" body="Ask anything, write, research and talk out loud." to="/chat">
          <div className="space-y-2 text-xs">
            <p className="ml-auto w-fit max-w-[80%] rounded-2xl bg-secondary px-3 py-2">Summarise this report in 3 points</p>
            <p className="w-fit max-w-[85%] rounded-2xl border border-border px-3 py-2 text-muted-foreground">1. Revenue grew 24%  2. Costs fell  3. New markets opened…</p>
          </div>
        </Bento>
        <Bento icon={ImageIcon} title="Image Studio" body="Photos, art and logos in any size." to="/images">
          <img src={neonCity} alt="Neon city made with Pellux AI" loading="lazy" width={768} height={1024} className="mb-3 h-32 w-full rounded-xl object-cover" />
          <div className="flex gap-1.5 text-[11px] text-muted-foreground">{["1:1", "16:9", "9:16"].map((r) => <span key={r} className="rounded-md border border-border px-2 py-0.5">{r}</span>)}</div>
        </Bento>
        <Bento icon={PlaySquare} title="Video Studio" body="Turn words into moving scenes." to="/videos">
          <video src={showcaseVideo.url} poster={cliffCity} autoPlay muted loop playsInline preload="metadata" className="mb-3 h-32 w-full rounded-xl object-cover" />
          <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full w-2/3 rounded-full bg-[image:var(--gradient-brand)]" /></div>
        </Bento>
        <Bento className="md:col-span-2" icon={Code2} title="App Builder" body="Describe an app, watch it get built, then publish it on your own domain." to="/projects">
          <div className="rounded-xl border border-border bg-background/70 p-3 font-mono text-[11px] text-muted-foreground">
            <p><span className="text-brand-cyan">✓</span> Created pages</p><p><span className="text-brand-cyan">✓</span> Added sign-in</p><p><span className="text-brand-violet">●</span> Publishing…</p>
          </div>
        </Bento>
        <Bento className="md:col-span-3" icon={Terminal} title="For developers" body="Use Pellux AI from your own code with the API and MCP tools." to="/docs/api" />
      </div>
    </section>
  );
}

const GALLERY: { p: string; img?: string; video?: string; tall?: boolean }[] = [
  { p: "Neon city skyline in the rain", img: neonCity, tall: true },
  { p: "Golden desert dunes at sunrise", img: desert },
  { p: "Deep ocean jellyfish glow", img: jellyfish },
  { p: "Drone flight over a cliff city at sunset", video: showcaseVideo.url, tall: true },
  { p: "Futuristic city on a cliff at sunset", img: cliffCity },
];

export function Gallery() {
  return (
    <section className="relative mx-auto max-w-6xl px-5 py-16">
      <SectionTitle eyebrow="Made with Pellux" title="Ideas people are creating" body="Tap any idea to try it yourself." />
      <div className="columns-1 gap-4 min-[420px]:columns-2 md:columns-3">
        {GALLERY.map((x) => (
          <Link key={x.p} to={x.video ? "/videos" : "/images"} className={`group relative mb-4 block break-inside-avoid overflow-hidden rounded-2xl border border-border bg-card ${x.tall ? "h-72" : "h-44"}`}>
            {x.video ? (
              <video src={x.video} poster={cliffCity} autoPlay muted loop playsInline preload="metadata" className="absolute inset-0 size-full object-cover" />
            ) : (
              <img src={x.img} alt={x.p} loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105" />
            )}
            <span className="absolute inset-x-2 bottom-2 rounded-xl bg-background/80 px-3 py-2 text-xs backdrop-blur transition-opacity md:opacity-0 md:group-hover:opacity-100">“{x.p}”</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

const FAQ = [
  ["Is Pellux AI free to start?", "Yes. You can sign up for free and try chat, images and more. Buy credits only when you need more."],
  ["Who owns what I create?", "You do. Images, videos, text and apps you make are yours to use."],
  ["Is my data private?", "Your chats and files stay in your account and are not shared with other users."],
  ["Can I use Pellux AI in my own app?", "Yes. Developers can connect through the Pellux API and MCP tools."],
] as const;

export function PricingFaq() {
  return (
    <section className="relative mx-auto max-w-6xl px-5 py-16">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-brand-violet/40 bg-[image:var(--gradient-surface)] p-6 shadow-[var(--glow-brand)]">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-cyan">Pricing</p>
          <h2 className="mt-2 text-3xl font-semibold">Pay only for what you use</h2>
          <p className="mt-2 text-muted-foreground">Simple credits work across chat, images, video and apps.</p>
          <ul className="mt-5 space-y-2 text-sm">
            {["Free account to get started", "Credits never tied to one tool", "Top up any time"].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check className="size-4 text-brand-cyan" aria-hidden />{t}</li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild><Link to="/auth" search={{ mode: "signup" }}>Start free</Link></Button>
            <Button asChild variant="outline"><Link to="/pricing">See all prices</Link></Button>
          </div>
        </div>
        <div>
          <h2 className="text-2xl font-semibold">Questions</h2>
          <Accordion type="single" collapsible className="mt-3">
            {FAQ.map(([q, a]) => (
              <AccordionItem key={q} value={q}><AccordionTrigger>{q}</AccordionTrigger><AccordionContent className="text-muted-foreground">{a}</AccordionContent></AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
      <div className="mt-16 rounded-3xl border border-border bg-[image:var(--gradient-surface)] p-8 text-center">
        <h2 className="text-3xl font-semibold">Ready to create with <span className="text-gradient-brand">Pellux AI</span>?</h2>
        <Button asChild size="lg" className="mt-5 gap-2 shadow-[var(--glow-brand)]"><Link to="/auth" search={{ mode: "signup" }}>Start creating <ArrowRight className="size-4" aria-hidden /></Link></Button>
      </div>
    </section>
  );
}
