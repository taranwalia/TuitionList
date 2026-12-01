import { Ban, CircleCheck } from "lucide-react";
import { blockEnquirySender, unblockEnquirySender } from "@/app/actions/enquiries";
import { SubmitButton } from "@/components/forms/submit-button";
import { Panel } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getAdminEnquiries } from "@/lib/enquiries";

export default async function AdminEnquiriesPage() {
  await requireAdmin();
  const enquiries = await getAdminEnquiries();

  return (
    <section className="mx-auto grid max-w-6xl gap-5 px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold text-navy-900">Manage enquiries</h1>
      {enquiries.length === 0 ? <Panel>No enquiries have been received yet.</Panel> : null}
      {enquiries.map((enquiry) => (
        <Panel key={enquiry.id}>
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold text-navy-900">{enquiry.parent_name}</p>
                {enquiry.withheld_from_tutor ? (
                  <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-800">
                    Held from tutor
                  </span>
                ) : null}
                {enquiry.sender_blocked ? (
                  <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-800">
                    Sender blocked
                  </span>
                ) : null}
              </div>
              <p className="text-sm text-slate-600">{enquiry.parent_email}</p>
            </div>
            <p className="text-sm text-slate-500">{new Date(enquiry.created_at).toLocaleString("en-GB")}</p>
          </div>
          <p className="mt-3 text-sm text-slate-600">
            {enquiry.subject} - {enquiry.level} - {enquiry.location}
          </p>
          {enquiry.withheld_from_tutor ? (
            <p className="mt-3 rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm leading-6 text-orange-900">
              This enquiry was not emailed to the tutor because it looked like marketing, research, or spam.
              {typeof enquiry.spam_score === "number" ? ` Spam score: ${enquiry.spam_score}.` : ""}
              {enquiry.moderation_reason ? ` ${enquiry.moderation_reason}` : ""}
            </p>
          ) : null}
          <p className="mt-3 whitespace-pre-wrap leading-7 text-slate-700">{enquiry.message}</p>
          {typeof enquiry.sender_blocked === "boolean" ? (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              {enquiry.sender_blocked ? (
                <form action={unblockEnquirySender}>
                  <input type="hidden" name="senderEmail" value={enquiry.parent_email} />
                  <SubmitButton variant="secondary" pendingChildren="Unblocking..." className="gap-2">
                    <CircleCheck className="size-4" aria-hidden />
                    Unblock sender
                  </SubmitButton>
                </form>
              ) : (
                <form action={blockEnquirySender}>
                  <input type="hidden" name="enquiryId" value={enquiry.id} />
                  <SubmitButton variant="secondary" pendingChildren="Blocking..." className="gap-2 border-red-200 text-red-800 hover:bg-red-50">
                    <Ban className="size-4" aria-hidden />
                    Block sender and flag as spam
                  </SubmitButton>
                </form>
              )}
            </div>
          ) : null}
        </Panel>
      ))}
    </section>
  );
}
