import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Pellux AI" },
      { name: "description", content: "How Pellux AI collects, uses and protects your personal data." },
      { property: "og:title", content: "Privacy Policy — Pellux AI" },
      { property: "og:description", content: "How Pellux AI collects, uses and protects your data." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <LegalPage title="Privacy Policy" updated="October 11, 2026">
      <p>This policy explains what information Pellux AI collects and how we use it.</p>
      <h2>Information we collect</h2>
      <p>Your email address, account details, the prompts, files, images and videos you submit, usage and credit records, and payment status (card details are handled by our payment provider, never stored by us).</p>
      <h2>How we use it</h2>
      <p>To provide chat, image, video and code features, keep your history and projects, process purchases, prevent abuse, and improve the service.</p>
      <h2>Sharing</h2>
      <p>Content you submit is sent to the AI providers that power Pellux AI only to produce your results. We do not sell your personal data.</p>
      <h2>Retention and deletion</h2>
      <p>We keep your data while your account is active. You can ask us to delete your account and data at any time.</p>
      <h2>Security</h2>
      <p>Data is encrypted in transit and access is restricted to your account.</p>
      <h2>Contact</h2>
      <p>Questions? Email privacy@pelluxai.com.</p>
    </LegalPage>
  ),
});
