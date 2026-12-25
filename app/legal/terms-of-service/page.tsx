import { CONTACT_EMAIL, LegalDocument } from "../legal-document";

export const dynamic = "force-dynamic";

export default function TermsOfService() {
  return (
    <LegalDocument
      title="Terms of Service"
      related={{ href: "/legal/privacy-policy", label: "Privacy Policy" }}
    >
      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          1. Introduction
        </h2>
        <p className="leading-relaxed">
          Welcome to GitVision. By accessing our website at gitvision.vercel.app
          or using our services, you agree to be bound by these Terms of
          Service. Please read these terms carefully before using our service.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          2. Acceptance of Terms
        </h2>
        <p className="leading-relaxed">
          By registering for and/or using the Service in any manner, you agree
          to all of these Terms and all other operating rules, policies, and
          procedures that may be published by GitVision, which are incorporated
          by reference.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          3. Eligibility
        </h2>
        <p className="leading-relaxed">
          You represent and warrant that you are at least 13 years of age and
          that you have the legal capacity to enter into these Terms. If you are
          using the service on behalf of an organization, you represent and
          warrant that you are authorized to agree to these Terms on behalf of
          that organization.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          4. Account Registration
        </h2>
        <p className="leading-relaxed">
          To access certain features of the Service, you may be required to
          register for an account. You must provide accurate, current, and
          complete information during the registration process and keep your
          account information updated.
        </p>
        <p className="mt-2 leading-relaxed">
          You are responsible for safeguarding your account credentials and for
          any activity that occurs through your account. You must notify
          GitVision immediately of any breach of security or unauthorized use of
          your account.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          5. User Content
        </h2>
        <p className="leading-relaxed">
          You retain ownership of and responsibility for the content you create
          and share on the Service (&quot;User Content&quot;). By submitting
          User Content, you grant GitVision a worldwide, royalty-free license to
          use, reproduce, modify, and distribute the content solely for the
          purpose of operating the Service.
        </p>
      </section>

      <section>
        <h2>Repository processing and feature availability</h2>
        <p>
          Only add repositories you are authorized to process. GitVision fetches
          repository data using service-side access and does not currently
          provide per-user GitHub repository authorization. Source code is
          stored until you delete the project or your account; analysis does not
          automatically delete it. Relevant code and questions are processed by
          the AI providers described in our Privacy Policy. Review AI-generated
          answers before using them. Pro and Team plans are planned and
          unavailable for purchase; shared team workspaces and invitations are
          not currently offered.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          6. Acceptable Use
        </h2>
        <p className="leading-relaxed">You agree not to:</p>
        <ul className="mt-3 list-disc space-y-2 pl-6">
          <li>
            Use the Service in any way that violates applicable laws or
            regulations
          </li>
          <li>Impersonate others or provide inaccurate information</li>
          <li>Use the Service to transmit malware or harmful code</li>
          <li>Attempt to circumvent any access control measures</li>
          <li>
            Engage in any activity that interferes with or disrupts the Service
          </li>
          <li>
            Scrape, crawl, or otherwise extract data from the Service without
            permission
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          7. Termination
        </h2>
        <p className="leading-relaxed">
          GitVision reserves the right to suspend or terminate your access to
          the Service at any time for any reason without notice or liability.
          You may also terminate your account at any time.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          8. Intellectual Property
        </h2>
        <p className="leading-relaxed">
          The Service and its original content, features, and functionality are
          owned by GitVision and are protected by international copyright,
          trademark, and other intellectual property laws.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          9. Disclaimer of Warranties
        </h2>
        <p className="leading-relaxed">
          The Service is provided &quot;as is&quot; and &quot;as available&quot;
          without warranties of any kind, either express or implied. GitVision
          does not guarantee that the Service will be uninterrupted, secure, or
          error-free.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          10. Limitation of Liability
        </h2>
        <p className="leading-relaxed">
          To the maximum extent permitted by law, GitVision shall not be liable
          for any indirect, incidental, special, consequential, or punitive
          damages resulting from your use of or inability to use the Service.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          11. Changes to Terms
        </h2>
        <p className="leading-relaxed">
          GitVision reserves the right to modify these Terms at any time. We
          will provide notice of significant changes by posting the updated
          Terms on our website. Your continued use of the Service after such
          changes constitutes your acceptance of the new Terms.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          12. Governing Law
        </h2>
        <p className="leading-relaxed">
          These Terms shall be governed by and construed in accordance with the
          laws of India, without regard to its conflict of law provisions.
        </p>
      </section>

      <section>
        <h2 className="text-foreground mb-3 text-xl font-semibold">
          13. Contact Information
        </h2>
        <p className="leading-relaxed">
          If you have any questions about these Terms, please contact us at{" "}
          <a className="break-all" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </section>
    </LegalDocument>
  );
}
