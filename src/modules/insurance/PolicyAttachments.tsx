import { useRef, useState } from "react";

import { AttachmentTiles } from "@/components/AttachmentTile";
import { AttachmentViewer } from "@/components/AttachmentViewer";
import { DetailField } from "@/components/detail-fields";
import { useT } from "@/i18n";
import { type Attachment, readAttachments } from "@/lib/attachment";
import { RowsEditor } from "./parts";

/** Tiles that open the full-screen viewer, stepping through all of them. */
function ViewableTiles({
  attachments,
  onRemove,
}: {
  attachments: Attachment[];
  onRemove?: (id: string) => void;
}) {
  const [viewing, setViewing] = useState<number | null>(null);
  return (
    <>
      <AttachmentTiles
        attachments={attachments}
        onOpen={setViewing}
        onRemove={onRemove}
      />
      {viewing !== null ? (
        <AttachmentViewer
          attachments={attachments}
          initialIndex={viewing}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </>
  );
}

/** Edit-form section: add photos / PDFs (several at once), preview and remove them. */
export function PolicyAttachmentsInput({
  value,
  onChange,
}: {
  value: Attachment[];
  onChange: (value: Attachment[]) => void;
}) {
  const { t } = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function add(files: File[]) {
    if (files.length === 0) return;
    const { added, error: problem } = await readAttachments(files);
    if (added.length > 0) onChange([...value, ...added]);
    setError(problem);
  }

  return (
    <RowsEditor
      addLabel={t("insurance.addAttachment")}
      hint={t("insurance.attachmentsHint")}
      onAdd={() => fileInput.current?.click()}
      title={t("insurance.field.attachments")}
    >
      <input
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        data-testid="policy-attachments-input"
        multiple
        onChange={(event) => {
          void add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
        ref={fileInput}
        type="file"
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {value.length > 0 ? (
        <ViewableTiles
          attachments={value}
          onRemove={(id) => onChange(value.filter((file) => file.id !== id))}
        />
      ) : null}
    </RowsEditor>
  );
}

/** Detail-view field: the attachments as tiles, or a dash when there are none. */
export function PolicyAttachmentsField({
  attachments,
}: {
  attachments: Attachment[];
}) {
  const { t } = useT();
  return (
    <DetailField
      className="col-span-2"
      label={t("insurance.field.attachments")}
      value="-"
    >
      {attachments.length > 0 ? (
        <div className="mt-1">
          <ViewableTiles attachments={attachments} />
        </div>
      ) : undefined}
    </DetailField>
  );
}
