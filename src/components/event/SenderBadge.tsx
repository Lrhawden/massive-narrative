import { useMediaUrls, type MediaRow, type SenderRow } from "./media";

/** The in-universe author line on a dispatch: avatar, name and title. */
export function SenderBadge({
  sender,
  avatar,
}: {
  sender: Pick<SenderRow, "name" | "title" | "accent_colour">;
  avatar?: Pick<MediaRow, "storage_path" | "alt_text"> | null;
}) {
  const urls = useMediaUrls(avatar?.storage_path ? [avatar.storage_path] : []);
  const src = avatar?.storage_path ? urls.data?.[avatar.storage_path] : undefined;

  return (
    <div className="flex items-center gap-3">
      <span
        className="size-11 shrink-0 overflow-hidden rounded-full border-2 bg-muted"
        style={{ borderColor: sender.accent_colour }}
      >
        {src && (
          <img
            src={src}
            alt={avatar?.alt_text ?? sender.name}
            className="size-full object-cover"
            loading="lazy"
          />
        )}
      </span>
      <span className="min-w-0">
        <span
          className="text-gothic block truncate text-lg"
          style={{ color: sender.accent_colour }}
        >
          {sender.name}
        </span>
        {sender.title && (
          <span className="block truncate text-base text-muted-foreground">{sender.title}</span>
        )}
      </span>
    </div>
  );
}
