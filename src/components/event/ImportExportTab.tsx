import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Download, FileJson, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Report = {
  dry_run: boolean;
  created: Record<string, number>;
  skipped: Record<string, number>;
  media_placeholders: number;
  warnings: string[];
};

const labels: Record<string, string> = {
  factions: "Factions",
  game_systems: "Game systems",
  players: "Players",
  media: "Media",
  senders: "Senders",
  effect_definitions: "Effect presets",
  objectives: "Objectives",
  posts: "Dispatches",
  matches: "Matches",
  trackers: "Trackers",
  rules_entries: "House rules",
  victory_conditions: "Victory conditions",
};

export function ImportExportTab({
  eventId,
  eventName,
}: {
  eventId: string;
  eventName: string;
}) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [report, setReport] = useState<Report | null>(null);

  const run = useMutation({
    mutationFn: async (dryRun: boolean) => {
      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error("That isn't valid JSON. Paste the whole pack.");
      }
      const { data, error } = await supabase.rpc("import_campaign", {
        _event_id: eventId,
        _payload: payload as never,
        _dry_run: dryRun,
      });
      if (error) throw error;
      return data as unknown as Report;
    },
    onSuccess: (result) => {
      setReport(result);
      if (result.dry_run) {
        toast.success("Pack checked. Nothing was written.");
        return;
      }
      toast.success("Pack imported.");
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const exportPack = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("export_campaign", { _event_id: eventId });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${eventName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-pack.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Campaign pack downloaded.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      {report && !report.dry_run && report.media_placeholders > 0 && (
        <div className="panel flex items-start gap-3 border-l-4 border-accent p-5">
          <AlertTriangle className="mt-0.5 size-6 shrink-0 text-accent" aria-hidden />
          <p className="text-lg text-foreground">
            {report.media_placeholders} media placeholder
            {report.media_placeholders === 1 ? "" : "s"} need files — go to the Media tab.
          </p>
        </div>
      )}

      <section className="panel p-5">
        <h2 className="text-xl text-foreground">Import a campaign pack</h2>
        <p className="mt-1 text-base text-muted-foreground">
          Paste a pack or load a .json file, check it, then bring it in. Anything already here is
          left alone.
        </p>

        <div className="mt-4 space-y-2">
          <Label htmlFor="pack-json" className="text-base">
            Pack JSON
          </Label>
          <Textarea
            id="pack-json"
            className="min-h-48 font-mono text-base"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='{ "pack_version": 1, "name": "Spine Offensive", "factions": [] }'
          />
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <Button
            variant="outline"
            className="h-13 flex-1 text-base"
            onClick={() => fileInput.current?.click()}
          >
            <FileJson className="mr-2 size-5" aria-hidden /> Load .json file
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setText(await file.text());
              setReport(null);
            }}
          />
          <Button
            variant="outline"
            className="h-13 flex-1 text-base"
            disabled={run.isPending || !text.trim()}
            onClick={() => run.mutate(true)}
          >
            {run.isPending ? "Working…" : "Validate"}
          </Button>
          <Button
            className="h-13 flex-1 text-base"
            disabled={run.isPending || !text.trim()}
            onClick={() => run.mutate(false)}
          >
            <Upload className="mr-2 size-5" aria-hidden /> Import
          </Button>
        </div>
      </section>

      {report && (
        <section className="panel p-5">
          <h2 className="text-xl text-foreground">
            {report.dry_run ? "Dry run — nothing was written" : "Import summary"}
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-gothic text-sm text-accent">
                {report.dry_run ? "Would create" : "Created"}
              </p>
              <ul className="mt-2 space-y-1 text-lg text-foreground">
                {Object.entries(report.created)
                  .filter(([, count]) => count > 0)
                  .map(([key, count]) => (
                    <li key={key}>
                      {labels[key] ?? key}: {count}
                    </li>
                  ))}
                {Object.values(report.created).every((count) => count === 0) && (
                  <li className="text-muted-foreground">Nothing new</li>
                )}
              </ul>
            </div>
            <div>
              <p className="text-gothic text-sm text-muted-foreground">
                Skipped — already in this event
              </p>
              <ul className="mt-2 space-y-1 text-lg text-muted-foreground">
                {Object.entries(report.skipped)
                  .filter(([, count]) => count > 0)
                  .map(([key, count]) => (
                    <li key={key}>
                      {labels[key] ?? key}: {count}
                    </li>
                  ))}
                {Object.values(report.skipped).every((count) => count === 0) && <li>None</li>}
              </ul>
            </div>
          </div>

          <div className="mt-5">
            <p className="text-gothic text-sm text-accent">Warnings ({report.warnings.length})</p>
            {report.warnings.length === 0 ? (
              <p className="mt-2 text-lg text-muted-foreground">No problems found.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-base text-muted-foreground">
                {report.warnings.map((warning, index) => (
                  <li key={index}>· {warning}</li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section className="panel p-5">
        <h2 className="text-xl text-foreground">Export this campaign</h2>
        <p className="mt-1 text-base text-muted-foreground">
          Downloads the narrative work — factions, systems, players (names and factions),
          media notes, senders, presets, team and secret objectives, dispatches and matches.
          Never login codes or results.
        </p>
        <Button
          className="mt-4 h-13 w-full text-lg sm:w-auto"
          disabled={exportPack.isPending}
          onClick={() => exportPack.mutate()}
        >
          <Download className="mr-2 size-5" aria-hidden />
          {exportPack.isPending ? "Preparing…" : "Export campaign"}
        </Button>
      </section>
    </div>
  );
}
