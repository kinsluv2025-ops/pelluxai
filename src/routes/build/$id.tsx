import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/build/$id")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/projects/$id", params: { id: params.id }, replace: true });
  },
});
