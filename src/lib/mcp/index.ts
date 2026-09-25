import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listProjects from "./tools/list-projects";
import listConversations from "./tools/list-conversations";
import listGenerations from "./tools/list-generations";
import createProject from "./tools/create-project";

const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "click-ai-studio",
  title: "Click AI Studio",
  version: "0.1.0",
  instructions:
    "Tools for One Click AI. Read the signed-in user's projects, chats and generated images/videos, and create projects.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [listProjects, listConversations, listGenerations, createProject],
});
