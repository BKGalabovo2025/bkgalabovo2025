import { afterEach, describe, expect, it, vi } from "vitest";

import { Member, Sale } from "@/types";

import * as memberService from "../member-service";
import { generateLiabilityReport } from "../report-service";
import * as salesService from "../sales-service";

// Mock the services that the report service depends on
vi.mock("../member-service");
vi.mock("../sales-service");

afterEach(() => {
  vi.clearAllMocks();
});

describe("report-service", () => {
  describe("generateLiabilityReport", () => {
    const mockedGetAllMembers = vi.mocked(memberService.getAllMembers);
    const mockedGetSales = vi.mocked(salesService.getSales);
    const mockedDoesSaleCoverMonth = vi.mocked(salesService.doesSaleCoverMonth);

    it("should return only members who have not paid for the specified month", async () => {
      // 1. Arrange: Setup the mock data
      const mockMembers: Partial<Member>[] = [
        {
          id: "member-1",
          firstName: "Peter",
          lastName: "Petrov",
          status: "active",
          isGuest: false,
        }, // Paid
        {
          id: "member-2",
          firstName: "Ivan",
          lastName: "Ivanov",
          status: "active",
          isGuest: false,
        }, // Unpaid
        {
          id: "member-3",
          firstName: "Maria",
          lastName: "Popova",
          status: "active",
          isGuest: false,
        }, // Paid for another month
      ];

      const mockSales: Partial<Sale>[] = [
        {
          id: "sale-1",
          memberId: "member-1",
          saleDate: "2024-01-10T10:00:00.000Z",
          isPaid: true,
        },
        {
          id: "sale-3",
          memberId: "member-3",
          saleDate: "2024-02-10T10:00:00.000Z",
          isPaid: true,
        },
      ];

      // Mock the return values of the two batched fetches
      mockedGetAllMembers.mockResolvedValue(mockMembers as Member[]);
      mockedGetSales.mockResolvedValue(mockSales as Sale[]);
      mockedDoesSaleCoverMonth.mockImplementation(
        (sale) => sale.memberId === "member-1"
      );

      // 2. Act: Call the function we are testing
      const report = await generateLiabilityReport(2024, 1);

      // 3. Assert: Check if the result is correct
      expect(report).toHaveLength(2); // Should contain Ivan and Maria
      expect(report.map((m) => m.id)).toContain("member-2");
      expect(report.map((m) => m.id)).toContain("member-3");
      expect(report.map((m) => m.id)).not.toContain("member-1");

      // Verify batched fetch instead of N+1 per-member queries
      expect(mockedGetAllMembers).toHaveBeenCalledTimes(1);
      expect(mockedGetSales).toHaveBeenCalledTimes(1);
    });
  });
});
