"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canUseDemoData } from "@/lib/demo-mode";
import { parseEmailRecipients, sendEmail } from "@/lib/email";
import {
  parentEnquiryAdminEmail,
  parentEnquiryConfirmationEmail,
  parentEnquiryHeldAdminEmail,
  parentEnquiryTutorEmail
} from "@/lib/email-templates";
import { assessEnquirySpam, isKnownBlockedEnquirySender } from "@/lib/enquiry-spam";
import { requireAdmin } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { enquirySchema } from "@/lib/validation";

export async function submitEnquiry(formData: FormData) {
  const returnPath = String(formData.get("returnPath") ?? "");
  const safeReturnPath = returnPath.startsWith("/tutor/") && !returnPath.startsWith("//") ? returnPath : "";
  const parsed = enquirySchema.safeParse({
    tutorId: formData.get("tutorId"),
    parentName: formData.get("parentName"),
    parentEmail: formData.get("parentEmail"),
    parentPhone: formData.get("parentPhone") || undefined,
    studentYearGroup: formData.get("studentYearGroup"),
    subject: formData.get("subject"),
    level: formData.get("level"),
    tuitionPreference: formData.get("tuitionPreference"),
    location: formData.get("location") || undefined,
    message: formData.get("message"),
    consentGiven: formData.get("consentGiven"),
    tuitionEnquiryOnly: formData.get("tuitionEnquiryOnly"),
    website: formData.get("website") || undefined
  });

  if (!parsed.success) {
    const message = encodeURIComponent(parsed.error.issues[0]?.message ?? "Please check the form.");
    redirect(safeReturnPath ? `${safeReturnPath}?error=${message}#enquire` : `/find-a-tutor?error=${message}`);
  }

  const enquiry = parsed.data;
  let spamAssessment = assessEnquirySpam(enquiry);
  let withheldFromTutor = spamAssessment.isLikelySpam;
  let tutorEmail: string | undefined;
  let saved = false;
  let silentlyBlocked = isKnownBlockedEnquirySender(enquiry.parentEmail);
  let adminSupabase: ReturnType<typeof createSupabaseAdminClient> | null = null;

  try {
    adminSupabase = createSupabaseAdminClient();
    const normalisedEmail = enquiry.parentEmail.trim().toLowerCase();
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [{ data: blockedSender, error: blockedSenderError }, { data: recentEnquiries }] = await Promise.all([
      adminSupabase.from("enquiry_blocked_senders").select("id").eq("email", normalisedEmail).eq("active", true).maybeSingle(),
      adminSupabase
        .from("enquiries")
        .select("id,tutor_id,message,status,created_at,student_year_group")
        .ilike("parent_email", normalisedEmail)
        .order("created_at", { ascending: false })
        .limit(50)
    ]);

    if (blockedSenderError && !isMissingBlockedSendersTableError(blockedSenderError.message)) throw blockedSenderError;

    const normalisedMessage = normaliseMessage(enquiry.message);
    const isLegacyBlockedSender = (recentEnquiries ?? []).some((row) => row.student_year_group === "[BLOCKED-SPAM]");
    const isDuplicateForTutor = (recentEnquiries ?? []).some(
      (row) => row.created_at >= oneDayAgo && row.tutor_id === enquiry.tutorId && normaliseMessage(row.message) === normalisedMessage
    );
    const recentCount = (recentEnquiries ?? []).filter((row) => row.created_at >= thirtyMinutesAgo).length;
    const isRepeatedSpam =
      spamAssessment.isLikelySpam && (recentEnquiries ?? []).some((row) => row.created_at >= oneDayAgo);

    silentlyBlocked = silentlyBlocked || Boolean(blockedSender) || isLegacyBlockedSender || isDuplicateForTutor || isRepeatedSpam || recentCount >= 3;
    if (recentCount >= 3 && !withheldFromTutor) {
      spamAssessment = {
        isLikelySpam: true,
        score: spamAssessment.score + 10,
        reasons: [...spamAssessment.reasons, "Sender exceeded the enquiry rate limit."]
      };
      withheldFromTutor = true;
    }
  } catch {
    // The form remains usable if the admin client or blocklist migration is temporarily unavailable.
  }

  if (silentlyBlocked) {
    redirect(safeReturnPath ? `${safeReturnPath}?enquiry=sent#enquire` : "/enquiry-submitted");
  }

  try {
    const supabase = await createSupabaseServerClient();
    const enquiryRow = {
      tutor_id: enquiry.tutorId,
      parent_name: enquiry.parentName,
      parent_email: enquiry.parentEmail,
      parent_phone: enquiry.parentPhone,
      student_year_group: enquiry.studentYearGroup,
      subject: enquiry.subject,
      level: enquiry.level,
      tuition_preference: enquiry.tuitionPreference,
      location: enquiry.location,
      message: enquiry.message,
      consent_given: true,
      status: withheldFromTutor ? "archived" : "new",
      withheld_from_tutor: withheldFromTutor,
      moderation_reason: withheldFromTutor ? spamAssessment.reasons.join(" ") : null,
      spam_score: spamAssessment.score
    };
    const { error } = await supabase.from("enquiries").insert(enquiryRow);
    if (error && isMissingModerationColumnError(error.message)) {
      const { error: legacyError } = await supabase.from("enquiries").insert({
        tutor_id: enquiryRow.tutor_id,
        parent_name: enquiryRow.parent_name,
        parent_email: enquiryRow.parent_email,
        parent_phone: enquiryRow.parent_phone,
        student_year_group: enquiryRow.student_year_group,
        subject: enquiryRow.subject,
        level: enquiryRow.level,
        tuition_preference: enquiryRow.tuition_preference,
        location: enquiryRow.location,
        message: enquiryRow.message,
        consent_given: enquiryRow.consent_given,
        status: enquiryRow.status
      });
      if (legacyError) throw legacyError;
    } else if (error) {
      throw error;
    }
    saved = true;

    try {
      adminSupabase ??= createSupabaseAdminClient();
      const { data: tutor } = await adminSupabase.from("tutor_profiles").select("user_id").eq("id", enquiry.tutorId).eq("status", "published").single();
      if (tutor?.user_id) {
        const { data: owner } = await adminSupabase.from("profiles").select("email").eq("auth_user_id", tutor.user_id).single();
        tutorEmail = owner?.email;
      }
    } catch {
      // Tutor notification requires SUPABASE_SERVICE_ROLE_KEY; parent/admin email can still be sent.
    }
  } catch {
    if (!canUseDemoData()) {
      const message = encodeURIComponent("Unable to send enquiry. Please try again later.");
      redirect(safeReturnPath ? `${safeReturnPath}?error=${message}#enquire` : `/find-a-tutor?error=${message}`);
    }
  }

  const adminEmails = parseEmailRecipients(process.env.ADMIN_EMAIL);
  await Promise.all([
    tutorEmail && !withheldFromTutor
      ? sendEmail({
          to: tutorEmail,
          ...parentEnquiryTutorEmail(enquiry.parentName, enquiry.message)
        })
      : Promise.resolve(),
    adminEmails.length
      ? sendEmail({
          to: adminEmails,
          ...(withheldFromTutor
            ? parentEnquiryHeldAdminEmail(enquiry.tutorId, enquiry.parentName, enquiry.message, spamAssessment.score, spamAssessment.reasons)
            : parentEnquiryAdminEmail(enquiry.tutorId, enquiry.parentName, enquiry.message))
        })
      : Promise.resolve(),
    !withheldFromTutor
      ? sendEmail({
          to: enquiry.parentEmail,
          ...parentEnquiryConfirmationEmail()
        })
      : Promise.resolve()
  ]);

  revalidatePath("/admin/enquiries");
  redirect(safeReturnPath ? `${safeReturnPath}?enquiry=sent#enquire` : saved ? "/enquiry-submitted" : "/enquiry-submitted?demo=1");
}

function isMissingModerationColumnError(message: string) {
  return ["withheld_from_tutor", "moderation_reason", "spam_score"].some((column) => message.includes(column));
}

function isMissingBlockedSendersTableError(message: string) {
  return message.includes("enquiry_blocked_senders") && (message.includes("does not exist") || message.includes("schema cache"));
}

function normaliseMessage(message: string) {
  return message.trim().replace(/\s+/g, " ").toLowerCase();
}

export async function blockEnquirySender(formData: FormData) {
  const enquiryId = String(formData.get("enquiryId") ?? "");
  if (!enquiryId) return;

  const { user } = await requireAdmin();
  const adminSupabase = createSupabaseAdminClient();
  const { data: enquiry, error: enquiryError } = await adminSupabase
    .from("enquiries")
    .select("parent_email")
    .eq("id", enquiryId)
    .single();
  if (enquiryError || !enquiry?.parent_email) throw enquiryError ?? new Error("Enquiry sender was not found.");

  const email = enquiry.parent_email.trim().toLowerCase();
  const { error: blockError } = await adminSupabase.from("enquiry_blocked_senders").upsert(
    {
      email,
      active: true,
      reason: "Flagged as spam by a TuitionList admin",
      created_by: user.id
    },
    { onConflict: "email" }
  );
  if (blockError && isMissingBlockedSendersTableError(blockError.message)) {
    const { error: legacyUpdateError } = await adminSupabase
      .from("enquiries")
      .update({ status: "archived", student_year_group: "[BLOCKED-SPAM]" })
      .ilike("parent_email", email);
    if (legacyUpdateError) throw legacyUpdateError;

    revalidatePath("/admin/enquiries");
    revalidatePath("/tutor-dashboard/enquiries");
    return;
  }
  if (blockError) throw blockError;

  const { error: updateError } = await adminSupabase
    .from("enquiries")
    .update({
      status: "archived",
      withheld_from_tutor: true,
      spam_score: 100,
      moderation_reason: "Sender blocked by a TuitionList admin."
    })
    .ilike("parent_email", email);
  if (updateError) throw updateError;

  revalidatePath("/admin/enquiries");
  revalidatePath("/tutor-dashboard/enquiries");
}

export async function unblockEnquirySender(formData: FormData) {
  const senderEmail = String(formData.get("senderEmail") ?? "").trim().toLowerCase();
  if (!senderEmail) return;

  await requireAdmin();
  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.from("enquiry_blocked_senders").update({ active: false }).eq("email", senderEmail);
  if (error && isMissingBlockedSendersTableError(error.message)) {
    const { error: legacyUpdateError } = await adminSupabase
      .from("enquiries")
      .update({ student_year_group: "Not provided" })
      .ilike("parent_email", senderEmail)
      .eq("student_year_group", "[BLOCKED-SPAM]");
    if (legacyUpdateError) throw legacyUpdateError;
  } else if (error) {
    throw error;
  }

  revalidatePath("/admin/enquiries");
}
