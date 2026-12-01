import { describe, expect, it } from "vitest";
import { MEETING_LIMITS, MEETING_MINUTES, meetingMaxSeconds, meetingSecondsFrom, meetingUploadBytes } from "./meeting";

const MB = 1024 * 1024;

describe("meeting length by holder tier", () => {
  it("gives everyone 15 minutes, Holders 30 and Supporters 45", () => {
    expect(meetingMaxSeconds(0)).toBe(15 * 60);
    expect(meetingMaxSeconds(1)).toBe(30 * 60);
    expect(meetingMaxSeconds(2)).toBe(45 * 60);
    expect(meetingMaxSeconds(0)).toBe(MEETING_LIMITS.maxSeconds);
  });

  it("treats unknown tiers as no tier", () => {
    for (const t of [-1, 3, 1.5, NaN, 99]) expect(meetingMaxSeconds(t)).toBe(15 * 60);
  });

  it("raises the upload size with the length, never past 75 MB", () => {
    expect(meetingUploadBytes(meetingMaxSeconds(0))).toBe(25 * MB);
    expect(meetingUploadBytes(meetingMaxSeconds(1))).toBe(50 * MB);
    expect(meetingUploadBytes(meetingMaxSeconds(2))).toBe(75 * MB);
    expect(meetingUploadBytes(10 * 60 * 60)).toBe(75 * MB);
    expect(meetingUploadBytes(0)).toBe(25 * MB);
    expect(meetingUploadBytes(NaN)).toBe(25 * MB);
  });

  it("reads the client limit from the quota info, within the known tiers", () => {
    expect(meetingSecondsFrom(undefined)).toBe(15 * 60);
    expect(meetingSecondsFrom(MEETING_MINUTES[1])).toBe(30 * 60);
    expect(meetingSecondsFrom(MEETING_MINUTES[2])).toBe(45 * 60);
    expect(meetingSecondsFrom(600)).toBe(45 * 60);
    expect(meetingSecondsFrom(1)).toBe(15 * 60);
    expect(meetingSecondsFrom(NaN)).toBe(15 * 60);
  });
});
