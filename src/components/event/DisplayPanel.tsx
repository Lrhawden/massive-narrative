import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Copy, Loader2, Monitor, RefreshCw, Sparkles } from "lucide-react";
import QRCode from "qrcode";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CollapsiblePanel } from "./CollapsiblePanel";

/** Staff controls for the hall screen and the end-of-campaign sealed reveal. */
export function DisplayPanel({ eventId, status }: { eventId: string; status: string }) {
  const queryClient = useQueryClient();
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const galleryCanvas = useRef<HTMLCanvasElement | null>(null);

  const [confirmReveal, setConfirmReveal] = useState(false);

  const display = useQuery({
    queryKey: ["display-config", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select("display_enabled, display_token, display_show_factions")
        .eq("id", eventId)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const sealed = useQuery({
    queryKey: ["sealed-count", eventId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("score_events")
        .select("id", { count: "exact", head: true })
        .eq("event_id", eventId)
        .eq("sealed", true);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const token = display.data?.display_token ?? null;
  const enabled = display.data?.display_enabled ?? false;
  const showFactions = display.data?.display_show_factions ?? true;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const url = token ? `${origin}/display/${token}` : "";
  const galleryUrl = token ? `${origin}/gallery/${token}` : "";

  useEffect(() => {
    if (!canvas.current || !url || !enabled) return;
    void QRCode.toCanvas(canvas.current, url, { width: 160, margin: 1 });
  }, [url, enabled]);

  useEffect(() => {
    if (!galleryCanvas.current || !galleryUrl || !enabled) return;
    void QRCode.toCanvas(galleryCanvas.current, galleryUrl, { width: 160, margin: 1 });
  }, [galleryUrl, enabled]);


  const configure = useMutation({
    mutationFn: async (opts: { enabled: boolean; regenerate?: boolean }) => {
      const { error } = await supabase.rpc("configure_display", {
        _event_id: eventId,
        _enabled: opts.enabled,
        _regenerate: opts.regenerate ?? false,
      });
      if (error) throw error;
    },
    onSuccess: (_data, opts) => {
      toast.success(
        opts.regenerate
          ? "New display link created — the old one no longer works."
          : opts.enabled
            ? "Display screen is live."
            : "Display screen turned off.",
      );
      queryClient.invalidateQueries({ queryKey: ["display-config", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const revealSealed = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("reveal_sealed", { _event_id: eventId });
      if (error) throw error;
      return data as unknown as { count: number };
    },
    onSuccess: (data) => {
      toast.success(`Unsealed ${data?.count ?? 0} secret objectives.`);
      setConfirmReveal(false);
      queryClient.invalidateQueries({ queryKey: ["sealed-count", eventId] });
      queryClient.invalidateQueries({ queryKey: ["scores", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateFactionDisplay = useMutation({
    mutationFn: async (checked: boolean) => {
      const { error } = await supabase
        .from("events")
        .update({ display_show_factions: checked })
        .eq("id", eventId);
      if (error) throw error;
    },
    onSuccess: (_data, checked) => {
      toast.success(checked ? "Both sides will show on the screen." : "Only public dispatches will show.");
      queryClient.invalidateQueries({ queryKey: ["display-config", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <CollapsiblePanel title="Hall screen">
      <p className="text-base text-muted-foreground">
        A read-only big screen anyone can point a browser at. No sign-in, nothing private on it.
      </p>

      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          className="h-13 flex-1 text-lg"
          disabled={configure.isPending}
          onClick={() => configure.mutate({ enabled: !enabled })}
        >
          {configure.isPending ? (
            <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />
          ) : (
            <Monitor className="mr-2 size-5" aria-hidden />
          )}
          {enabled ? "Turn the screen off" : "Turn the screen on"}
        </Button>
        {token && (
          <Button
            variant="outline"
            className="h-13 text-lg"
            disabled={configure.isPending}
            onClick={() => configure.mutate({ enabled, regenerate: true })}
          >
            <RefreshCw className="mr-2 size-5" aria-hidden /> New link
          </Button>
        )}
      </div>

      <div className="mt-5 flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/30 p-4">
        <div className="min-w-0">
          <Label htmlFor="display-show-factions" className="text-base text-foreground">
            Show both sides' dispatches
          </Label>
          <p className="mt-1 text-sm text-muted-foreground">
            Faction messages appear together on the hall screen, while staff-only notes stay hidden.
          </p>
        </div>
        <Switch
          id="display-show-factions"
          checked={showFactions}
          disabled={updateFactionDisplay.isPending || display.isPending}
          onCheckedChange={(checked) => updateFactionDisplay.mutate(checked)}
        />
      </div>

      {enabled && token && (
        <div className="mt-5 flex flex-wrap items-center gap-5">
          <canvas ref={canvas} className="rounded-lg border border-border bg-card p-2" />
          <div className="min-w-0 flex-1">
            <p className="dispatch break-all text-base text-muted-foreground">{url}</p>
            <Button
              variant="outline"
              className="mt-3 h-12 text-base"
              onClick={() => {
                void navigator.clipboard.writeText(url);
                toast.success("Link copied.");
              }}
            >
              <Copy className="mr-2 size-4" aria-hidden /> Copy link
            </Button>
          </div>
        </div>
      )}

      {enabled && token && (
        <div className="mt-6 border-t border-border pt-5">
          <h3 className="text-lg text-foreground">Share the gallery</h3>
          <p className="mt-2 text-base text-muted-foreground">
            Every photo from the weekend, no sign-in needed — good for the club group chat
            afterwards.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-5">
            <canvas ref={galleryCanvas} className="rounded-lg border border-border bg-card p-2" />
            <div className="min-w-0 flex-1">
              <p className="dispatch break-all text-base text-muted-foreground">{galleryUrl}</p>
              <Button
                variant="outline"
                className="mt-3 h-12 text-base"
                onClick={() => {
                  void navigator.clipboard.writeText(galleryUrl);
                  toast.success("Gallery link copied.");
                }}
              >
                <Copy className="mr-2 size-4" aria-hidden /> Copy gallery link
              </Button>
            </div>
          </div>
        </div>
      )}


      <div className="mt-6 border-t border-border pt-5">
        <h3 className="text-lg text-foreground">Secret objectives</h3>
        <p className="mt-2 text-base text-muted-foreground">
          {sealed.data ?? 0} sealed{" "}
          {(sealed.data ?? 0) === 1 ? "entry is" : "entries are"} counting towards the scores with
          the details hidden. Revealing is permanent and only possible once the campaign is
          complete.
        </p>
        <Button
          variant="outline"
          className="mt-4 h-13 w-full text-lg"
          disabled={status !== "complete" || (sealed.data ?? 0) === 0}
          onClick={() => setConfirmReveal(true)}
        >
          <Sparkles className="mr-2 size-5" aria-hidden /> Reveal secret objectives
        </Button>
      </div>

      <AlertDialog open={confirmReveal} onOpenChange={setConfirmReveal}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reveal every secret objective?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              {sealed.data ?? 0} sealed{" "}
              {(sealed.data ?? 0) === 1 ? "entry" : "entries"} will be shown in full to players and
              on the hall screen, smallest score first. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-13 text-lg">Not yet</AlertDialogCancel>
            <AlertDialogAction
              className="h-13 text-lg"
              disabled={revealSealed.isPending}
              onClick={(e) => {
                e.preventDefault();
                revealSealed.mutate();
              }}
            >
              {revealSealed.isPending && (
                <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />
              )}
              Reveal them
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CollapsiblePanel>
  );
}
