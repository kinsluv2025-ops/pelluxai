import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — Pellux AI" },
      { name: "description", content: "The terms that apply when you use Pellux AI chat, image, video and code tools." },
      { property: "og:title", content: "Terms of Service — Pellux AI" },
      { property: "og:description", content: "The rules for using the Pellux AI workspace and API." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <LegalPage title="Terms of Service" updated="October 11, 2026">
      <p>By creating an account or using Pellux AI you agree to these terms.</p>
      <h2>Your account</h2>
      <p>You must provide a valid email and keep your password and API keys secure. You are responsible for activity on your account.</p>
      <h2>Acceptable use</h2>
      <p>Do not use Pellux AI for illegal, harmful, abusive or infringing content, or to attack or overload the service. We may suspend accounts that break these rules.</p>
      <h2>Your content</h2>
      <p>You keep ownership of what you upload and create. You are responsible for having the rights to anything you submit.</p>
      <h2>Credits and payments</h2>
      <p>Free daily credits reset each day and do not roll over. Purchased credits are non-refundable except where required by law.</p>
      <h2>No warranty</h2>
      <p>AI output can be inaccurate. The service is provided "as is" without guarantees.</p>
      <h2>Changes</h2>
      <p>We may update these terms; continued use means you accept the new version.</p>
      <h2>Contact</h2>
      <p>Questions? Email support@pelluxai.com.</p>
    </LegalPage>
  ),
});
