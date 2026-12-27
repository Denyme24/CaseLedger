import { redirect } from "next/navigation";

// The legacy RAG response flow has been replaced by the research pipeline.
export default function ResponsePage() {
  redirect("/research");
}
