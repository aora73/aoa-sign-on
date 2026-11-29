import { createFileRoute } from "@tanstack/react-router";
import { SignOnApp } from "@/components/sign-on-app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <SignOnApp />;
}
