import { Copy } from "lucide-react";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";

export function CommandPreview({ command }: { command?: string }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Command Preview</CardTitle>
        <Button type="button" variant="ghost" size="icon" disabled={!command} onClick={() => command && navigator.clipboard.writeText(command)}>
          <Copy className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        <pre className="min-h-20 overflow-x-auto rounded-md bg-zinc-950 p-3 text-xs leading-5 text-zinc-100">
          {command || "Choose input and output settings to generate a command."}
        </pre>
      </CardContent>
    </Card>
  );
}
