import { sampleEnquiries } from "@/lib/sample-data";
import { canUseDemoData } from "@/lib/demo-mode";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Enquiry } from "@/types/domain";

type EnquiryRow = {
  id: string;
  tutor_id: string;
  parent_name: string;
  parent_email: string;
  parent_phone?: string | null;
  student_year_group: string;
  subject: string;
  level: string;
  tuition_preference: "online" | "in-person" | "both";
  location?: string | null;
  message: string;
  consent_given: boolean;
  status: "new" | "read" | "archived";
  withheld_from_tutor?: boolean;
  spam_score?: number;
  moderation_reason?: string | null;
  sender_blocked?: boolean;
  created_at: string;
};

function mapEnquiry(row: EnquiryRow): Enquiry {
  return row;
}

export async function getTutorEnquiries(userId: string) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: profile, error: profileError } = await supabase.from("tutor_profiles").select("id").eq("user_id", userId).single();
    if (profileError) throw profileError;

    const { data, error } = await supabase
      .from("enquiries")
      .select("*")
      .eq("tutor_id", profile.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data as EnquiryRow[])
      .filter((enquiry) => !enquiry.withheld_from_tutor && enquiry.status !== "archived")
      .map(mapEnquiry);
  } catch {
    return canUseDemoData() ? sampleEnquiries : [];
  }
}

export async function getAdminEnquiries() {
  try {
    const supabase = await createSupabaseServerClient();
    const [{ data, error }, blockedSendersResult] = await Promise.all([
      supabase.from("enquiries").select("*").order("created_at", { ascending: false }),
      supabase.from("enquiry_blocked_senders").select("email").eq("active", true)
    ]);
    if (error) throw error;
    const blockedEmails = new Set((blockedSendersResult.data ?? []).map((row) => String(row.email).toLowerCase()));
    return (data as EnquiryRow[]).map((row) =>
      mapEnquiry({
        ...row,
        sender_blocked: blockedEmails.has(row.parent_email.toLowerCase())
      })
    );
  } catch {
    try {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.from("enquiries").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      const rows = data as EnquiryRow[];
      const legacyBlockedEmails = new Set(
        rows.filter((row) => row.student_year_group === "[BLOCKED-SPAM]").map((row) => row.parent_email.toLowerCase())
      );
      return rows.map((row) =>
        mapEnquiry({
          ...row,
          sender_blocked: legacyBlockedEmails.has(row.parent_email.toLowerCase())
        })
      );
    } catch {
      return canUseDemoData() ? sampleEnquiries : [];
    }
  }
}
