import { useState } from "react";

import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Attachment } from "@/lib/attachment";
import {
  PolicyAttachmentsField,
  PolicyAttachmentsInput,
} from "./PolicyAttachments";

const read = vi.hoisted(() => vi.fn<(file: File) => Promise<Attachment>>());
vi.mock("@/lib/attachment", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/attachment")>();
  return {
    ...actual,
    readAttachments: (files: Iterable<File>) =>
      actual.readAttachments(files, read),
  };
});

const photo = {
  id: "a1",
  name: "chat.jpg",
  dataUrl: "data:image/jpeg;base64,CC",
};
const pdf = {
  id: "a2",
  name: "illustration.pdf",
  dataUrl: "data:application/pdf;base64,AA==",
};

function Harness({ initial }: { initial: Attachment[] }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <PolicyAttachmentsInput onChange={setValue} value={value} />
      <output data-testid="names">
        {value.map((file) => file.name).join(",")}
      </output>
    </>
  );
}

const names = () => screen.getByTestId("names").textContent;
const pick = (...files: string[]) =>
  fireEvent.change(screen.getByTestId("policy-attachments-input"), {
    target: { files: files.map((name) => new File(["x"], name)) },
  });

// jsdom has no blob URLs; the viewer makes one for a PDF.
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:file");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.clearAllMocks());

describe("PolicyAttachmentsInput", () => {
  it("adds several files, keeps the good ones when one fails, and removes one", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[photo]} />);
    expect(screen.getByText(/benefit illustration/)).toBeInTheDocument();
    const click = vi.spyOn(
      screen.getByTestId("policy-attachments-input"),
      "click",
    );
    await user.click(screen.getByRole("button", { name: "Add files" }));
    expect(click).toHaveBeenCalled();

    read
      .mockRejectedValueOnce(new Error("“big.pdf” is larger than 10 MB."))
      .mockResolvedValueOnce(pdf);
    pick("big.pdf", "illustration.pdf");
    await waitFor(() => expect(names()).toBe("chat.jpg,illustration.pdf"));
    expect(
      screen.getByText("“big.pdf” is larger than 10 MB."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("policy-attachments-input"), {
      target: { files: [] },
    });
    expect(read).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole("button", { name: "Remove chat.jpg" }));
    expect(names()).toBe("illustration.pdf");
  });

  it("clears the message after a clean add, and reports a non-Error failure", async () => {
    render(<Harness initial={[]} />);
    read.mockRejectedValueOnce("odd");
    pick("odd.bin");
    expect(
      await screen.findByText("Couldn't add that file."),
    ).toBeInTheDocument();
    read.mockResolvedValueOnce(photo);
    pick("chat.jpg");
    await waitFor(() => expect(names()).toBe("chat.jpg"));
    expect(
      screen.queryByText("Couldn't add that file."),
    ).not.toBeInTheDocument();
  });
});

describe("PolicyAttachmentsField", () => {
  it("shows a dash without files", () => {
    render(<PolicyAttachmentsField attachments={[]} />);
    expect(screen.getByText("-")).toBeInTheDocument();
  });

  it("opens a tile in the viewer and steps to the next file", async () => {
    const user = userEvent.setup();
    render(<PolicyAttachmentsField attachments={[photo, pdf]} />);
    expect(
      screen.queryByRole("button", { name: /Remove/ }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "View chat.jpg" }));
    const viewer = screen.getByRole("dialog", { name: "Image chat.jpg" });
    expect(within(viewer).getByText("1 / 2")).toBeInTheDocument();
    await user.click(
      within(viewer).getByRole("button", { name: "Next image" }),
    );
    expect(
      screen.getByRole("dialog", { name: "PDF illustration.pdf" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close image" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
