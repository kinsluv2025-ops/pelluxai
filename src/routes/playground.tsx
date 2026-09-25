import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { Image as ImageIcon, Loader2, MessageSquare, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { playgroundChat, playgroundImage } from "@/lib/playground.functions";

export const Route = createFileRoute("/playground")({
  head: () => ({
    meta: [
      { title: "Free playground — One Click AI" },
      {
        name: "description",
        content:
          "Try One Click AI's chat and image generation free in your browser, no account needed, then sign up for your own API key.",
      },
      { property: "og:title", content: "Free playground — One Click AI" },
      {
        property: "og:description",
        content: "Chat and generate images with One Click AI instantly — no workspace account required.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Playground,
});

function Playground() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"chat" | "image">("chat");

  const [chatPrompt, setChatPrompt] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [imagePrompt, setImagePrompt] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const chat = useMutation({
    mutationFn: () => playgroundChat({ data: { prompt: chatPrompt } }),
    onSuccess: (result) => {
      if (result.ok) setReply(result.reply);
      else toast.error(result.error);
    },
    onError: () => toast.error("The demo could not answer right now."),
  });

  const image = useMutation({
    mutationFn: () => playgroundImage({ data: { prompt: imagePrompt } }),
    onSuccess: (result) => {
      if (result.ok) setImageUrl(result.url);
      else toast.error(result.error);
    },
    onError: () => toast.error("The image demo failed. Try again."),
  });

  const signUp = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: `${window.location.origin}/chat` },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Account created — check your email to confirm, then sign in.");
      void navigate({ to: "/auth", search: { mode: "signin" } });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Sign up did not work."),
  });

  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <header className="text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
          <Sparkles className="size-3.5" /> Free · no account needed
        </span>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">
          One Click <span className="text-gradient-brand">AI</span> playground
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">
          Try chat and image generation right here. When you want your own API key and saved
          history, create a free account below.
        </p>
      </header>

      <div className="mt-8 flex justify-center gap-2">
        <Button
          variant={tab === "chat" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("chat")}
        >
          <MessageSquare className="size-4" /> Chat
        </Button>
        <Button
          variant={tab === "image" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("image")}
        >
          <ImageIcon className="size-4" /> Image
        </Button>
      </div>

      {tab === "chat" ? (
        <form
          className="mt-6 space-y-3 rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            chat.mutate();
          }}
        >
          <Label htmlFor="pgchat">Ask anything</Label>
          <Textarea
            id="pgchat"
            rows={3}
            required
            maxLength={1000}
            value={chatPrompt}
            onChange={(e) => setChatPrompt(e.target.value)}
            placeholder="Explain quantum computing in one paragraph"
          />
          <Button type="submit" disabled={chat.isPending}>
            {chat.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Send
          </Button>
          {reply && (
            <div className="whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm">
              {reply}
            </div>
          )}
        </form>
      ) : (
        <form
          className="mt-6 space-y-3 rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            image.mutate();
          }}
        >
          <Label htmlFor="pgimage">Describe an image</Label>
          <Textarea
            id="pgimage"
            rows={3}
            required
            maxLength={600}
            value={imagePrompt}
            onChange={(e) => setImagePrompt(e.target.value)}
            placeholder="A neon city skyline reflected in wet streets"
          />
          <Button type="submit" disabled={image.isPending}>
            {image.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Generate image
          </Button>
          {image.isPending && (
            <p className="text-xs text-muted-foreground">
              Generating — this usually takes 10–30 seconds.
            </p>
          )}
          {imageUrl && (
            <img src={imageUrl} alt={imagePrompt} className="w-full rounded-lg border border-border" />
          )}
        </form>
      )}

      <section className="mt-10 rounded-xl border border-border bg-card p-5">
        <h2 className="text-lg font-medium">Create a free account</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Unlock higher limits, saved history and your own developer API key for the{" "}
          <Link to="/docs/api" className="underline">
            public chat and image endpoints
          </Link>
          .
        </p>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            signUp.mutate();
          }}
        >
          <Input
            type="email"
            required
            placeholder="you@example.com"
            aria-label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            type="password"
            required
            minLength={8}
            placeholder="Password (8+ characters)"
            aria-label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" disabled={signUp.isPending}>
            {signUp.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Sign up
          </Button>
        </form>
        <p className="mt-3 text-xs text-muted-foreground">
          Already have an account?{" "}
          <Link to="/auth" search={{ mode: "signin" }} className="underline">
            Sign in
          </Link>
        </p>
      </section>
    </div>
  );
}
