import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HeroMedia } from "./HeroReveal";
import { type MediaRow } from "./media";
import { MediaPicker } from "./MediaPicker";

/** Lead-image picker plus reveal controls, shared by the composer and the in-place editor. */
export function HeroPicker({
  media,
  hero,
  onHeroChange,
  revealMode,
  onRevealModeChange,
  revealDelay,
  onRevealDelayChange,
  idPrefix = "composer",
}: {
  media: MediaRow[] | undefined;
  hero: MediaRow | null;
  onHeroChange: (row: MediaRow | null) => void;
  revealMode: string;
  onRevealModeChange: (mode: string) => void;
  revealDelay: string;
  onRevealDelayChange: (value: string) => void;
  idPrefix?: string;
}) {
  const delayId = `${idPrefix}-reveal-delay`;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-base">Lead image</Label>
        {hero && (
          <Button
            type="button"
            variant="ghost"
            className="h-10 px-3 text-base text-destructive"
            onClick={() => {
              onHeroChange(null);
              onRevealModeChange("instant");
            }}
          >
            <X className="mr-1 size-4" aria-hidden /> Remove
          </Button>
        )}
      </div>

      {hero ? (
        <HeroMedia item={hero} className="max-w-xs" />
      ) : (
        <p className="text-base text-muted-foreground">
          {(media?.length ?? 0) === 0
            ? "Upload something below first."
            : "Pick one item to lead the dispatch."}
        </p>
      )}

      <MediaPicker
        media={media}
        value={hero}
        label="Lead image"
        allowNone
        onChange={(row) => {
          onHeroChange(row);
          if (!row) onRevealModeChange("instant");
        }}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="text-base">Reveal</Label>
          <Select value={revealMode} onValueChange={onRevealModeChange} disabled={!hero}>
            <SelectTrigger className="!h-13 text-lg" aria-label="Reveal mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="instant" className="text-lg">
                Image and text together
              </SelectItem>
              <SelectItem value="media_first" className="text-lg">
                Image first, then text types in
              </SelectItem>
              <SelectItem value="media_only" className="text-lg">
                Image only — text never shown
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        {hero && revealMode === "media_first" && (
          <div className="space-y-2">
            <Label htmlFor={delayId} className="text-base">
              Hold for (ms)
            </Label>
            <Input
              id={delayId}
              className="h-13 text-lg"
              inputMode="numeric"
              value={revealDelay}
              onChange={(e) => onRevealDelayChange(e.target.value)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
