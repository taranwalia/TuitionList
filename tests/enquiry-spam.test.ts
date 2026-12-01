import { describe, expect, it } from "vitest";
import { assessEnquirySpam, isKnownBlockedEnquirySender } from "@/lib/enquiry-spam";

const baseEnquiry = {
  parentName: "Parent",
  parentEmail: "parent@example.com",
  subject: "Maths",
  level: "GCSE",
  location: "London"
};

describe("enquiry spam assessment", () => {
  it("holds tutor marketing and research pitches", () => {
    const result = assessEnquirySpam({
      ...baseEnquiry,
      parentName: "Samuel Quainoo",
      parentEmail: "samuelquainoo@pathra.co.uk",
      message:
        "I am building Pathra, a tool to help independent tutors understand where students are struggling. Would you be open to a 45-minute informal video call? I can show you an early prototype and get your feedback."
    });

    expect(result.isLikelySpam).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(5);
  });

  it("allows ordinary tuition enquiries", () => {
    const result = assessEnquirySpam({
      ...baseEnquiry,
      message:
        "I am looking for a GCSE Maths tutor for my daughter in Year 11. She needs help with algebra and exam technique. Please could you let me know your availability and rates?"
    });

    expect(result.isLikelySpam).toBe(false);
  });

  it("holds recruitment and remote AI work offers", () => {
    const result = assessEnquirySpam({
      ...baseEnquiry,
      parentName: "Joe Cohen",
      parentEmail: "joecohen3t0@gmail.com",
      message:
        "I'm a recruiter with COOL Co. Your subject-matter experience looks like a great fit for our remote AI training and evaluation opportunities. The work is project-based. If interested, send Interested by WhatsApp and I will send the next step."
    });

    expect(result.isLikelySpam).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(8);
  });

  it("recognises explicitly blocked senders regardless of email casing", () => {
    expect(isKnownBlockedEnquirySender("  JoeCohen3T0@gmail.com ")).toBe(true);
    expect(isKnownBlockedEnquirySender("parent@example.com")).toBe(false);
  });
});
