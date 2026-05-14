import { useCallback, useEffect } from "react";

interface FileDropzoneProps {
  onFiles: (paths: string[]) => void;
  compact?: boolean;
}

export function FileDropzone({ onFiles, compact }: FileDropzoneProps) {
  const handleDrop = useCallback(
    (event: DragEvent) => {
      event.preventDefault();
      const paths = Array.from(event.dataTransfer?.files ?? [])
        .map((file) => ("path" in file ? String((file as File & { path?: string }).path) : file.name))
        .filter(Boolean);
      if (paths.length > 0) {
        onFiles(paths);
      }
    },
    [onFiles],
  );

  useEffect(() => {
    const preventDefault = (event: DragEvent) => event.preventDefault();
    window.addEventListener("dragover", preventDefault);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("dragover", preventDefault);
      window.removeEventListener("drop", handleDrop);
    };
  }, [handleDrop]);

  void compact;
  return null;
}
