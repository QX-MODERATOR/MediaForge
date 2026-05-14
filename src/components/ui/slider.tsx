import * as React from "react";
import { cn } from "../../lib/utils";

export function Slider(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input type="range" {...props} className={cn("h-2 w-full cursor-pointer accent-primary", props.className)} />;
}
