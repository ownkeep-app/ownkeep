import { useRef, useState } from "react";

import { FileText, Upload, X } from "lucide-react";

import { AttachmentViewer } from "@/components/AttachmentViewer";
import { DetailField, DetailUrlField } from "@/components/detail-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useT } from "@/i18n";
import { type Attachment, readAttachment } from "@/lib/attachment";
import type { EContractForm, EContractMode } from "./logic";
import type { EContract } from "./types";

const MODES: EContractMode[] = ["none", "file", "link"];

/** The contract's file name as a link-styled button that opens it in the attachment viewer. */
function FileButton({ file }: { file: Attachment }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const name = file.name || t("insurance.eContract");
  return (
    <>
      <button
        aria-label={t("attachment.viewAttachment", { name })}
        className="inline-flex max-w-full items-center gap-1 text-left text-sm text-primary hover:underline"
        onClick={() => setOpen(true)}
        type="button"
      >
        <FileText className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{name}</span>
      </button>
      {open ? (
        <AttachmentViewer
          attachments={[file]}
          initialIndex={0}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** Edit-form control: no contract, an uploaded PDF / photo, or a link. */
export function EContractInput({
  value,
  onChange,
}: {
  value: EContractForm;
  onChange: (value: EContractForm) => void;
}) {
  const { t } = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const label = t("insurance.eContract");

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      onChange({ ...value, file: await readAttachment(file) });
      setError(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <Select
          aria-label={t("insurance.eContractModeLabel")}
          className="w-28 shrink-0"
          onChange={(event) =>
            onChange({ ...value, mode: event.target.value as EContractMode })
          }
          value={value.mode}
        >
          {MODES.map((mode) => (
            <option key={mode} value={mode}>
              {t(`insurance.eContractMode.${mode}`)}
            </option>
          ))}
        </Select>
        {value.mode === "link" ? (
          <Input
            aria-label={label}
            onChange={(event) =>
              onChange({ ...value, url: event.target.value })
            }
            placeholder="https://"
            value={value.url}
          />
        ) : null}
        {value.mode === "file" ? (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {value.file ? (
              <>
                <span className="min-w-0 flex-1">
                  <FileButton file={value.file} />
                </span>
                <Button
                  aria-label={t("insurance.eContractRemove")}
                  onClick={() => onChange({ ...value, file: null })}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <X className="h-4 w-4" />
                </Button>
              </>
            ) : null}
            <Button
              onClick={() => fileInput.current?.click()}
              size="sm"
              type="button"
              variant="outline"
            >
              <Upload className="h-4 w-4" />
              {t(
                value.file
                  ? "insurance.eContractReplace"
                  : "insurance.eContractChoose",
              )}
            </Button>
            <input
              accept="application/pdf,.pdf,image/*"
              className="hidden"
              data-testid="econtract-file-input"
              onChange={(event) => {
                void pick(event.target.files?.[0]);
                event.target.value = "";
              }}
              ref={fileInput}
              type="file"
            />
          </div>
        ) : null}
      </div>
      {value.mode === "file" ? (
        <p className="text-xs font-normal text-muted-foreground">
          {error ?? t("insurance.eContractFileHint")}
        </p>
      ) : null}
    </div>
  );
}

/** Detail-view field: opens the stored file in the viewer, or the link in the browser. */
export function EContractField({ contract }: { contract: EContract | null }) {
  const { t } = useT();
  const label = t("insurance.eContract");
  if (contract?.type === "link") {
    return (
      <DetailUrlField
        className="col-span-2"
        label={label}
        value={contract.url}
      />
    );
  }
  return (
    <DetailField className="col-span-2" label={label} value="-">
      {contract ? (
        <div className="mt-1">
          <FileButton file={contract.file} />
        </div>
      ) : undefined}
    </DetailField>
  );
}
