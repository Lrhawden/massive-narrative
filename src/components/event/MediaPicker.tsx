import { useState } from "react";
import { Check, ChevronsUpDown, FileImage, Film, Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isPlaceholder, useMediaUrls, type MediaRow } from "./media";
import { mediaChoiceGroups, mediaLabel } from "./mediaChoices";

function MediaThumbnail({ row, src }: { row: MediaRow; src: string | undefined }) {
  const [failed, setFailed] = useState(false);
  const Icon = row.kind === "video" ? Film : row.kind === "audio" ? Music : FileImage;
  return (
    <span className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted text-muted-foreground">
      {!isPlaceholder(row) && src && !failed && (row.kind === "image" || row.kind === "gif") ? (
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : !isPlaceholder(row) && src && !failed && row.kind === "video" ? (
        <video src={src} muted playsInline preload="metadata" aria-hidden className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : <Icon aria-hidden className="size-5" />}
    </span>
  );
}

/** Shared event-media selection; callers retain ownership of their saved values. */
export function MediaPicker({ media, value = null, onChange, label, placeholder = "Choose media", allowNone = false, excludedIds = [] }: {
  media: MediaRow[] | undefined;
  value?: MediaRow | null;
  onChange: (row: MediaRow | null) => void;
  label: string;
  placeholder?: string;
  allowNone?: boolean;
  excludedIds?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rows = (media ?? []).filter((row) => !excludedIds.includes(row.id));
  const groups = mediaChoiceGroups(rows, search);
  const urls = useMediaUrls(open ? rows.filter((row) => !isPlaceholder(row)).map((row) => row.storage_path) : []);
  const choose = (row: MediaRow | null) => { onChange(row); setOpen(false); };
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) setSearch(""); }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-label={label} aria-expanded={open} className="h-auto min-h-13 w-full min-w-0 justify-between gap-2 py-2 text-base">
          <span className="min-w-0 whitespace-normal break-words text-left">
            {value ? mediaLabel(value) : allowNone ? "None" : placeholder}
            {value && <span className="block text-sm text-muted-foreground">{value.kind}{isPlaceholder(value) && " · awaiting upload"}</span>}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-24px)] overflow-hidden p-0">
        <Command shouldFilter={false}>
          <div className="sticky top-0 z-10 shrink-0 bg-popover">
            <CommandInput value={search} onValueChange={setSearch} placeholder="Search media…" aria-label={`Search ${label.toLowerCase()}`} className="h-12 text-base" />
          </div>
          <CommandList aria-label={`${label} choices`} className="max-h-[min(320px,45dvh)] overscroll-contain">
            <CommandEmpty>No matching media.</CommandEmpty>
            {allowNone && <CommandItem value="none" onSelect={() => choose(null)} className="min-h-12 cursor-pointer text-base">None{!value && <Check className="ml-auto" aria-hidden />}</CommandItem>}
            {groups.map((group) => (
              <CommandGroup key={group.kind} heading={group.kind === "video" ? "Video" : group.kind === "image" ? "Image" : group.kind === "audio" ? "Audio" : group.kind}>
                {group.items.map((row) => (
                  <CommandItem key={row.id} value={row.id} onSelect={() => choose(row)} className="min-h-16 cursor-pointer gap-3 py-2 text-base">
                    <MediaThumbnail row={row} src={row.storage_path ? urls.data?.[row.storage_path] : undefined} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words">{mediaLabel(row)}</span>
                      <span className="block text-sm text-muted-foreground">{row.kind}{isPlaceholder(row) && " · awaiting upload"}</span>
                    </span>
                    {value?.id === row.id && <Check className="shrink-0" aria-hidden />}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}