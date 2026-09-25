import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listProjects from "./tools/list-projects";
import listConversations from "./tools/list-conversations";
import listGenerations from "./tools/list-generations";
import createProject from "./tools/create-project";
import chat from "./tools/chat";
import generateImage from "./tools/generate-image";
import generateVideo from "./tools/generate-video";
import runProjectCode from "./tools/run-project-code";

const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "click-ai-studio",
  title: "One Click AI",
  version: "0.3.0",
  instructions:
    "Tools for One Click AI. Chat with the assistant, generate images and videos, run a project's code in a live sandbox, read the signed-in user's projects, chats and creations, and create projects.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    chat,
    generateImage,
    generateVideo,
    runProjectCode,
    listProjects,
    listConversations,
    listGenerations,
    createProject,
  ],
});
