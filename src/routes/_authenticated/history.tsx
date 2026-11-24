import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { EmptyState, PageHeader } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { listConversations, listGenerations, listProjects } from "@/lib/app.functions";
import { Button } from "@/components/ui/button";
import { ChatMediaCard } from '@/components/chat-media-card';
import { isVideoSettled } from '@/lib/video-progress';

export const Route = createFileRoute("/_authenticated/history")({
  head: () => ({
    meta: [
      { title: "History — Pellux AI" },
      { name: "description", content: "Browse your Pellux AI conversations, generations and projects." },
      { name: "robots", content: "noindex" },
      { property: 'og:title', content: 'History — Pellux AI' },
      { property: 'og:description', content: 'Revisit your Pellux AI chats, images, videos and projects.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
  }),
  component: HistoryPage,
});

const TABS = ["conversations", "images", "videos", "projects"] as const;

function HistoryPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("conversations");
  const [q, setQ] = useState("");

  const conversations = useQuery({ queryKey: ["conversations"], queryFn: () => listConversations() });
  const images = useQuery({
    queryKey: ["generations", "image"],
    queryFn: () => listGenerations({ data: { type: "image" } }),
  });
  const videos = useQuery({
    queryKey: ["generations", "video"],
    queryFn: () => listGenerations({ data: { type: "video" } }),
    refetchInterval: (query) => query.state.data?.some((g) => !isVideoSettled(g.status)) ? 8000 : false,
  });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => listProjects() });

  const term = q.trim().toLowerCase();
  const match = (text: string) => !term || text.toLowerCase().includes(term);

  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader title="History" description="Everything you've created, in one place." />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <Button key={t} size="sm" variant={tab === t ? "default" : "outline"} onClick={() => setTab(t)}>
            <span className="capitalize">{t}</span>
          </Button>
        ))}
        <Input
          className="ml-auto max-w-xs"
          placeholder="Search…"
          aria-label="Search history"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        {tab === "conversations" &&
          (conversations.data ?? [])
            .filter((c) => match(c.title))
            .map((c) => (
              <Link
                key={c.id}
                to="/chat"
                search={{ c: c.id }}
                className="block rounded-xl border border-border bg-card p-4 text-sm hover:bg-accent"
              >
                {c.title}
              </Link>
            ))}

        {(tab === "images" || tab === "videos") &&
          ((tab === "images" ? images.data : videos.data) ?? [])
            .filter((g) => match(g.prompt))
            .map((g) => (
              <div key={g.id} className="rounded-xl border border-border bg-card p-4 text-sm">
                <p className="line-clamp-2">{g.prompt}</p>
                <p className="mt-1 text-xs capitalize text-muted-foreground">{g.status}</p>
                {tab === 'videos' && <div className="mt-3"><ChatMediaCard media={{ kind: 'video', id: g.id, prompt: g.prompt }} onAnimate={() => {}} /></div>}
              </div>
            ))}

        {tab === "projects" &&
          (projects.data ?? [])
            .filter((p) => match(p.name))
            .map((p) => (
              <Link
                key={p.id}
                to="/build/$id"
                params={{ id: p.id }}
                className="block rounded-xl border border-border bg-card p-4 text-sm hover:bg-accent"
              >
                {p.name}
              </Link>
            ))}

        <EmptyStateIfEmpty
          empty={
            (tab === "conversations" && !(conversations.data ?? []).length) ||
            (tab === "images" && !(images.data ?? []).length) ||
            (tab === "videos" && !(videos.data ?? []).length) ||
            (tab === "projects" && !(projects.data ?? []).length)
          }
        />
      </div>
    </div>
  );
}

function EmptyStateIfEmpty({ empty }: { empty: boolean }) {
  if (!empty) return null;
  return <EmptyState title="Nothing here yet" description="Create something to see it listed." />;
}
