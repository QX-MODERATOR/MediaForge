import { open, save } from "@tauri-apps/plugin-dialog";
import { File, FolderOpen } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface FilePickerProps {
  value: string;
  onChange: (path: string) => void;
  label?: string;
  multiple?: false;
  directory?: boolean;
  saveFile?: boolean;
}

export function FilePicker({ value, onChange, label = "Select", directory, saveFile }: FilePickerProps) {
  async function pick() {
    if (saveFile) {
      const selected = await save({
        defaultPath: value || undefined,
      });
      if (typeof selected === "string") {
        onChange(selected);
      }
      return;
    }

    const selected = await open({
      multiple: false,
      directory: !!directory,
    });
    if (typeof selected === "string") {
      onChange(selected);
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Input value={value} onChange={(event) => onChange(event.target.value)} placeholder={directory ? "Choose a folder" : "Choose a file"} />
      <Button type="button" variant="outline" onClick={pick} className="shrink-0">
        {directory ? <FolderOpen className="h-4 w-4" /> : <File className="h-4 w-4" />}
        {label}
      </Button>
    </div>
  );
}
