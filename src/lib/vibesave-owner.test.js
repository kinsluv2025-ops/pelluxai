import { describe, expect, it } from "vitest";
import { verifyVibeSaveOwner } from "./vibesave-owner.server";

const user = { id: "real-owner", email: "kinsluv2025@gmail.com", email_confirmed_at: "2026-12-08T10:00:00Z" };
const database = (owner) => ({ from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: { user_id: owner } }) }) });
describe("VibeSave workspace owner sign-in", () => {
  it("accepts only the confirmed kinsluv2025@gmail.com project owner", async () => {
    expect(await verifyVibeSaveOwner(database("real-owner"), user)).toBe(true);
  });
  it("rejects any other email even if it owns the project", async () => {
    expect(await verifyVibeSaveOwner(database("real-owner"), { ...user, email: "kinsluvapp@gmail.com" })).toBe(false);
  });
  it("rejects an unconfirmed owner email", async () => {
    expect(await verifyVibeSaveOwner(database("real-owner"), { ...user, email_confirmed_at: undefined })).toBe(false);
  });
  it("requires the authenticated user id to own this project", async () => {
    expect(await verifyVibeSaveOwner(database("somebody-else"), user)).toBe(false);
  });
});