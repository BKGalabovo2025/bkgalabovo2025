import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ModuleErrorBoundary } from "@/components/shared/ModuleErrorBoundary";
import {
  callGeminiWithFallback,
  stripMarkdownJsonFences,
} from "@/lib/gemini-mms";
import { assembleFileDocBuffer } from "@/lib/server/stored-file-reader";

vi.mock("@/lib/actions/error-logging", () => ({
  logSystemError: vi.fn().mockResolvedValue(undefined),
}));

describe("Architectural Consolidation (A5-ARCH-001, A5-ARCH-002, A5-ARCH-003)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("A5-ARCH-001: Gemini shared client & fence stripping", () => {
    it("strips markdown JSON fences accurately", () => {
      expect(stripMarkdownJsonFences('```json\n{"ok":true}\n```')).toBe(
        '{"ok":true}'
      );
      expect(stripMarkdownJsonFences("```\n[1,2]\n```")).toBe("[1,2]");
    });

    it("falls back to next model on 404/503 and returns text on 200", async () => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response("not found", { status: 404 }) as Response
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: '{"ok":1}' }] } }],
            }),
            { status: 200 }
          ) as Response
        );

      const res = await callGeminiWithFallback({
        apiKey: "test-key",
        parts: [{ text: "hello" }],
        models: [
          { model: "m-old", delayMs: 0 },
          { model: "m-new", delayMs: 0 },
        ],
      });

      expect(res).toEqual({ ok: true, text: '{"ok":1}', model: "m-new" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("retries on empty text when retryOnAllErrors is true", async () => {
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ candidates: [] }), {
            status: 200,
          }) as Response
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: "valid" }] } }],
            }),
            { status: 200 }
          ) as Response
        );

      const res = await callGeminiWithFallback({
        apiKey: "test-key",
        parts: [{ text: "hello" }],
        models: [
          { model: "m1", delayMs: 0 },
          { model: "m2", delayMs: 0 },
        ],
        retryOnAllErrors: true,
      });

      expect(res).toEqual({ ok: true, text: "valid", model: "m2" });
    });
  });

  describe("A5-ARCH-003: assembleFileDocBuffer", () => {
    it("decodes inline base64 data without querying chunks", async () => {
      const mockDocRef = {
        collection: vi.fn(),
      } as unknown as FirebaseFirestore.DocumentReference;

      const buf = await assembleFileDocBuffer(mockDocRef, {
        data: Buffer.from("inline-content").toString("base64"),
      });

      expect(buf?.toString("utf8")).toBe("inline-content");
      expect(mockDocRef.collection).not.toHaveBeenCalled();
    });

    it("concatenates ordered chunks when inline data is absent", async () => {
      const chunkDocs = [
        { data: () => ({ data: Buffer.from("part1-").toString("base64") }) },
        { data: () => ({ data: Buffer.from("part2").toString("base64") }) },
      ];
      const mockGet = vi.fn().mockResolvedValue({
        empty: false,
        forEach: (cb: (d: (typeof chunkDocs)[number]) => void) =>
          chunkDocs.forEach(cb),
      });
      const mockOrderBy = vi.fn().mockReturnValue({ get: mockGet });
      const mockDocRef = {
        collection: vi.fn().mockReturnValue({ orderBy: mockOrderBy }),
      } as unknown as FirebaseFirestore.DocumentReference;

      const buf = await assembleFileDocBuffer(mockDocRef, { chunksCount: 2 });

      expect(mockDocRef.collection).toHaveBeenCalledWith("chunks");
      expect(mockOrderBy).toHaveBeenCalledWith("index", "asc");
      expect(buf?.toString("utf8")).toBe("part1-part2");
    });
  });

  describe("A5-ARCH-002: ModuleErrorBoundary", () => {
    it("renders module title, link, and triggers reset on retry click", () => {
      const reset = vi.fn();
      render(
        <ModuleErrorBoundary
          error={new Error("Boom")}
          reset={reset}
          title="Тестова грешка"
          backHref="/accounting"
          backLabel="Назад"
        />
      );

      expect(screen.getByText("Тестова грешка")).toBeDefined();
      const link = screen.getByRole("link", { name: /Назад/i });
      expect(link.getAttribute("href")).toBe("/accounting");

      fireEvent.click(screen.getByRole("button", { name: /Опитай отново/i }));
      expect(reset).toHaveBeenCalledTimes(1);
    });
  });
});
