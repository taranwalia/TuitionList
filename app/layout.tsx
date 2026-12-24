import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { SITE_URL } from "@/lib/constants";
import { directoryOffline } from "@/lib/service-status";

export const metadata: Metadata = {
  title: {
    default: "TuitionList | Free UK Tutor Directory",
    template: "%s | TuitionList"
  },
  description:
    "Find tutors across the UK for free. TuitionList helps parents, carers, and students discover independent tutors and tuition providers with no commission or parent finder fees.",
  metadataBase: new URL(SITE_URL),
  openGraph: {
    title: "TuitionList | Free UK Tutor Directory",
    description:
      "Search independent tutors and tuition providers across the UK by subject, level, location, online availability, and hourly rate.",
    type: "website",
    images: ["/brand/tuitionlist-logo.png"]
  }
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en-GB">
      <head>
        <meta name="google-adsense-account" content="ca-pub-5873221361215755" />
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5873221361215755"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <SiteHeader />
        {directoryOffline ? <section aria-labelledby="service-update" className="border-b border-amber-200 bg-amber-50 text-amber-950">
          <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
            <h2 id="service-update" className="font-bold">TuitionList is offline</h2>
            <p className="mt-1 max-w-4xl text-sm leading-6">
              TuitionList is a free UK tutor directory run on a not-for-profit basis. With more tutors joining
              recently, we reached our provider&apos;s free usage limit and the directory stopped working. You
              cannot search for tutors, send enquiries, sign in, or create an account during the outage.
            </p>
            <p className="mt-2 max-w-4xl text-sm leading-6">
              Keeping the site on our current setup would mean paying more, so we&apos;re moving to a setup that we
              can run without those hosting fees. The move will take time, and we don&apos;t have a reopening date yet.
              We&apos;re sorry for the disruption and appreciate your patience.
            </p>
          </div>
        </section> : null}
        <main>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
