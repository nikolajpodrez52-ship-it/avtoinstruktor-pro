import { createFileRoute } from "@tanstack/react-router";
import { Cabinet } from "@/components/cabinet";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <Cabinet />;
}
