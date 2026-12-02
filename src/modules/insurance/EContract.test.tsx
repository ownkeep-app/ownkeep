import { useState } from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readAttachment } from "@/lib/attachment";
import { openExternalUrl } from "@/lib/url";
import { EContractField, EContractInput } from "./EContract";
import type { EContractForm } from "./logic";

vi.mock("@/lib/attachment", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/attachment")>()),
  readAttachment: vi.fn(),
}));
vi.mock("@/lib/url", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/url")>()),
  openExternalUrl: vi.fn(async () => true),
}));

const file = {
  id: "f1",
  name: "contract.pdf",
  dataUrl: "data:application/pdf;base64,AA==",
};

function Harness({ initial }: { initial: EContractForm }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <EContractInput onChange={setValue} value={value} />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}

const current = () =>
  JSON.parse(screen.getByTestId("value").textContent ?? "{}") as EContractForm;

const pick = (name: string) =>
  fireEvent.change(screen.getByTestId("econtract-file-input"), {
    target: { files: [new File(["x"], name)] },
  });

// jsdom has no blob URLs; the viewer makes one for a PDF.
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:contract");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.clearAllMocks());

describe("EContractInput", () => {
  it("switches to a link and types it", async () => {
    const user = userEvent.setup();
    render(<Harness initial={{ mode: "none", file: null, url: "" }} />);
    expect(screen.queryByLabelText("E-contract")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("E-contract type"), "link");
    await user.type(screen.getByLabelText("E-contract"), "https://a.b");
    expect(current()).toEqual({ mode: "link", file: null, url: "https://a.b" });
  });

  it("uploads, views, replaces and removes a file", async () => {
    const user = userEvent.setup();
    vi.mocked(readAttachment).mockResolvedValueOnce(file);
    render(<Harness initial={{ mode: "file", file: null, url: "" }} />);
    expect(screen.getByText(/PDF \(up to 10 MB\)/)).toBeInTheDocument();
    const choose = screen.getByRole("button", { name: "Choose file" });
    const click = vi.spyOn(screen.getByTestId("econtract-file-input"), "click");
    await user.click(choose);
    expect(click).toHaveBeenCalled();

    pick("contract.pdf");
    await waitFor(() => expect(current().file).toEqual(file));
    expect(screen.getByRole("button", { name: "Replace" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "View contract.pdf" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close image" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove file" }));
    expect(current().file).toBeNull();
  });

  it("shows why a file was refused, and ignores an empty pick", async () => {
    vi.mocked(readAttachment)
      .mockRejectedValueOnce(new Error("Too big"))
      .mockRejectedValueOnce("odd");
    render(<Harness initial={{ mode: "file", file: null, url: "" }} />);
    fireEvent.change(screen.getByTestId("econtract-file-input"), {
      target: { files: [] },
    });
    expect(readAttachment).not.toHaveBeenCalled();
    pick("big.pdf");
    expect(await screen.findByText("Too big")).toBeInTheDocument();
    pick("odd.bin");
    expect(await screen.findByText("odd")).toBeInTheDocument();
  });
});

describe("EContractField", () => {
  it("shows a dash without a contract", () => {
    render(<EContractField contract={null} />);
    expect(screen.getByText("-")).toBeInTheDocument();
  });

  it("opens a link in the browser", async () => {
    const user = userEvent.setup();
    render(
      <EContractField contract={{ type: "link", url: "https://a.b/c" }} />,
    );
    await user.click(screen.getByRole("button", { name: /https:\/\/a\.b\/c/ }));
    expect(openExternalUrl).toHaveBeenCalledWith("https://a.b/c");
  });

  it("opens a file in the viewer, naming an unnamed one after the field", async () => {
    const user = userEvent.setup();
    render(
      <EContractField
        contract={{ type: "file", file: { ...file, name: "" } }}
      />,
    );
    expect(
      screen.getByText("E-contract", { selector: "span" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "View E-contract" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
