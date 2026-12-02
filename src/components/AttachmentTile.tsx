import { FileText, X } from "lucide-react";

import { useT } from "@/i18n";
import { type Attachment, isPdf } from "@/lib/attachment";

/** Square preview of a photo or PDF that opens it in the viewer. */
export function AttachmentTile({
  attachment,
  onOpen,
}: {
  attachment: Attachment;
  onOpen: () => void;
}) {
  const { t } = useT();
  return (
    <button
      aria-label={t("attachment.viewAttachment", { name: attachment.name })}
      className="block h-16 w-16 overflow-hidden rounded-md border border-border"
      onClick={onOpen}
      title={attachment.name}
      type="button"
    >
      {isPdf(attachment) ? (
        <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-muted/50 px-1 text-[10px] text-muted-foreground">
          <FileText className="h-5 w-5 text-red-500" />
          <span className="w-full truncate text-center">{attachment.name}</span>
        </span>
      ) : (
        <img
          alt=""
          className="h-full w-full object-cover"
          src={attachment.dataUrl}
        />
      )}
    </button>
  );
}

/**
 * A wrapping row of attachment tiles. With `onRemove`, each tile gets a small remove button on
 * hover or focus.
 */
export function AttachmentTiles({
  attachments,
  onOpen,
  onRemove,
}: {
  attachments: Attachment[];
  onOpen: (index: number) => void;
  onRemove?: (id: string) => void;
}) {
  const { t } = useT();
  return (
    <ul className="flex flex-wrap gap-2">
      {attachments.map((attachment, index) => (
        <li className="group relative" key={attachment.id}>
          <AttachmentTile
            attachment={attachment}
            onOpen={() => onOpen(index)}
          />
          {onRemove ? (
            <button
              aria-label={t("attachment.removeNamed", {
                name: attachment.name,
              })}
              className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 items-center justify-center rounded-full bg-foreground text-background group-focus-within:flex group-hover:flex"
              onClick={() => onRemove(attachment.id)}
              type="button"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
