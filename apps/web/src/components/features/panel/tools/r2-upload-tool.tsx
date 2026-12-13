import { adminUploadSchema } from "@actnow/common";
import { ALL_MIME_TYPES } from "@actnow/common/constants/file";
import {
  type ChangeEvent,
  type DragEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { EmptyPlaceholder } from "@/components/shared/empty-placeholder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAdminUpload } from "@/hooks/use-upload";
import { cn } from "@/lib/utils";

const HISTORY_STORAGE_KEY = "actnow:panel:r2-upload-history";

interface UploadRecord {
  id: string;
  url: string;
  filename: string;
  type: string;
  uploadedAt: string;
}

function isUploadRecord(value: unknown): value is UploadRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.url === "string" &&
    typeof record.filename === "string" &&
    typeof record.type === "string" &&
    typeof record.uploadedAt === "string"
  );
}

function readHistory(): UploadRecord[] {
  try {
    const stored = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) ? parsed.filter(isUploadRecord) : [];
  } catch {
    return [];
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatUploadDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  return new Intl.DateTimeFormat("en-US", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

async function copyString(label: string, value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`Copied ${label}`);
  } catch {
    toast.error("Unable to copy. Please copy manually.");
  }
}

export function R2UploadTool() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedPreview, setSelectedPreview] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<Pick<
    UploadRecord,
    "url" | "filename" | "type"
  > | null>(null);
  const [history, setHistory] = useState<UploadRecord[]>(readHistory);
  const [isDragging, setIsDragging] = useState(false);

  const { upload, isUploading } = useAdminUpload();

  useEffect(() => {
    return () => {
      if (selectedPreview) URL.revokeObjectURL(selectedPreview);
    };
  }, [selectedPreview]);

  const setFile = (file: File | undefined) => {
    if (!file || isUploading) return;
    const parsed = adminUploadSchema.safeParse({ file });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Unsupported file");
      return;
    }
    setUploaded(null);
    setSelectedFile(file);
    setSelectedPreview(
      file.type.startsWith("image/") ? URL.createObjectURL(file) : null
    );
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setSelectedPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0]);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    setFile(event.dataTransfer.files[0]);
  };

  const handleUpload = async () => {
    if (!selectedFile || isUploading) return;
    const result = await upload(selectedFile);
    if (!result) {
      toast.error("Upload failed. Please try again.");
      return;
    }

    const nextRecord: UploadRecord = {
      id: crypto.randomUUID(),
      url: result.url,
      filename: result.filename,
      type: result.type,
      uploadedAt: new Date().toISOString(),
    };
    const nextHistory = [nextRecord, ...history].slice(0, 32);
    try {
      window.localStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify(nextHistory)
      );
    } catch {
      // ignore storage quota failure
    }
    setHistory(nextHistory);
    setUploaded(result);
    clearSelectedFile();
    toast.success("Upload complete");
  };

  const clearHistory = () => {
    try {
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // ignore
    }
    setHistory([]);
    toast.success("Cleared local history");
  };

  function markdownSnippet(
    record: Pick<UploadRecord, "filename" | "type" | "url">
  ) {
    return `${record.type.startsWith("image/") ? "!" : ""}[${record.filename}](${record.url})`;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Upload Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Upload media</CardTitle>
            <CardDescription className="text-xs">
              Upload to R2 · JPEG, PNG, WebP, SVG, MP4 or WebM · Up to 20 MB
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Label
              className={cn(
                "flex min-h-48 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
                isDragging
                  ? "border-brand bg-brand-muted/50"
                  : "border-border bg-muted/20 hover:border-brand-border hover:bg-muted/35"
              )}
              htmlFor="r2-tool-file-input"
              onDragLeave={() => setIsDragging(false)}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDrop={handleDrop}
            >
              {selectedPreview ? (
                <img
                  alt={selectedFile?.name ?? "Preview"}
                  className="max-h-40 rounded-lg object-contain"
                  src={selectedPreview}
                />
              ) : (
                <span className="flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <span className="i-hugeicons-cloud-upload size-6" />
                </span>
              )}
              <div className="space-y-1">
                <p className="font-medium text-sm">
                  Choose an image or video, or drop it here
                </p>
                <p className="text-muted-foreground text-xs">
                  Uploaded files are public.
                </p>
              </div>
              <Input
                accept={ALL_MIME_TYPES.join(",")}
                disabled={isUploading}
                className="sr-only"
                id="r2-tool-file-input"
                onChange={handleFileChange}
                ref={inputRef}
                type="file"
              />
            </Label>

            {selectedFile ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-xs">
                    {selectedFile.name}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatFileSize(selectedFile.size)} · {selectedFile.type}
                  </p>
                </div>
                <Button
                  aria-label="Remove selected file"
                  disabled={isUploading}
                  onClick={clearSelectedFile}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <span className="i-hugeicons-cancel-01 size-4" />
                </Button>
              </div>
            ) : null}

            <Button
              className="w-full"
              disabled={!selectedFile || isUploading}
              onClick={handleUpload}
              type="button"
            >
              <span className="i-hugeicons-cloud-upload size-4" />
              {isUploading ? "Uploading…" : "Upload to R2"}
            </Button>
          </CardContent>
        </Card>

        {/* Result Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Upload result</CardTitle>
            <CardDescription className="text-xs">
              Copy the public URL or Markdown snippet.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {uploaded ? (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-lg border bg-muted/40">
                  {uploaded.type.startsWith("video/") ? (
                    <video
                      className="max-h-56 w-full object-contain"
                      controls
                      muted
                      src={uploaded.url}
                    />
                  ) : (
                    <img
                      alt={uploaded.filename}
                      className="max-h-56 w-full object-contain"
                      src={uploaded.url}
                    />
                  )}
                </div>

                <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground text-xs">
                      Public URL
                    </span>
                    <Badge variant="secondary">R2 Live</Badge>
                  </div>
                  <p className="break-all font-mono text-xs leading-relaxed">
                    {uploaded.url}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      onClick={() => void copyString("CDN URL", uploaded.url)}
                      size="sm"
                      type="button"
                      variant="default"
                    >
                      <span className="i-hugeicons-copy-01 size-3.5" />
                      Copy URL
                    </Button>
                    <Button
                      onClick={() =>
                        void copyString("Markdown", markdownSnippet(uploaded))
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <span className="i-hugeicons-code size-3.5" />
                      Copy Markdown
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <EmptyPlaceholder
                className="min-h-56 rounded-xl border border-dashed"
                description="Preview your upload here and copy its URL or Markdown snippet."
                icon="i-hugeicons-image-02"
                title="No upload yet"
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Browser History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-base">Recent uploads</h2>
            <p className="text-muted-foreground text-xs">
              History is stored in this browser only.
            </p>
          </div>
          {history.length > 0 ? (
            <Button
              onClick={clearHistory}
              size="xs"
              type="button"
              variant="ghost"
            >
              <span className="i-hugeicons-delete-02 size-3.5" />
              Clear history
            </Button>
          ) : null}
        </div>

        {history.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {history.map((record) => (
              <Card className="overflow-hidden py-0" key={record.id}>
                <div className="aspect-4/3 bg-muted/40">
                  {record.type.startsWith("video/") ? (
                    <div className="flex size-full items-center justify-center text-muted-foreground">
                      <span className="i-hugeicons-video-01 size-10" />
                    </div>
                  ) : (
                    <img
                      alt={record.filename}
                      className="size-full object-cover"
                      loading="lazy"
                      src={record.url}
                    />
                  )}
                </div>
                <CardContent className="space-y-2.5 p-3">
                  <div className="min-w-0">
                    <p
                      className="truncate font-medium text-xs"
                      title={record.filename}
                    >
                      {record.filename}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {formatUploadDate(record.uploadedAt)}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Button
                      onClick={() => void copyString("CDN URL", record.url)}
                      size="xs"
                      type="button"
                      variant="outline"
                    >
                      Copy URL
                    </Button>
                    <Button
                      onClick={() =>
                        void copyString("Markdown", markdownSnippet(record))
                      }
                      size="xs"
                      type="button"
                      variant="secondary"
                    >
                      Markdown
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="py-8">
              <EmptyPlaceholder
                description="Uploaded images and videos will appear here."
                icon="i-hugeicons-clock-01"
                title="No recent uploads"
              />
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
