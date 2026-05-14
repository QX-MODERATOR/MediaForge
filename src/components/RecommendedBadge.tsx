import { Badge } from "./ui/badge";

export function RecommendedBadge({ label = "Recommended" }: { label?: string }) {
  return <Badge className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600">{label}</Badge>;
}
