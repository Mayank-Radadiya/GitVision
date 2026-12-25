import { CONTACT_EMAIL, LegalDocument } from "../legal-document";

export const dynamic = "force-dynamic";

export default function PrivacyPolicy() {
  return (
    <LegalDocument
      title="Privacy Policy"
      related={{ href: "/legal/terms-of-service", label: "Terms of Service" }}
    >
      <section>
        <h2>1. About this policy</h2>
        <p>
          This policy describes how GitVision at gitvision.vercel.app handles
          information when you create an account, analyze a GitHub repository,
          or use AI features.
        </p>
      </section>
      <section>
        <h2>2. Information we collect</h2>
        <p>
          We process your account identifier, name, email address, profile
          image, saved preferences, and credit usage. For repositories you add,
          we store repository metadata, source files, commit history, issues,
          pull requests, contributor information, AI summaries, and search
          embeddings. Saved chat conversations include your messages, answers,
          and source references.
        </p>
      </section>
      <section>
        <h2>3. How we use information</h2>
        <p>
          We use this information to authenticate you, display repository
          analytics, search source code, answer questions, track credits,
          support your account, and protect the service from abuse. AI answers
          can be incomplete or incorrect; review their cited source code before
          relying on them.
        </p>
      </section>
      <section>
        <h2>4. Repository access and source code</h2>
        <p>
          You add a repository by submitting its GitHub URL. GitVision uses
          service-side GitHub access to fetch repository data; it does not offer
          a per-user GitHub repository authorization connection. Only submit
          repositories you are authorized to process. Source code is stored in
          our database and remains stored until you delete the project or your
          account. It is not automatically removed after analysis.
        </p>
      </section>
      <section>
        <h2>5. Service providers and AI processing</h2>
        <p>
          Clerk handles authentication, and Neon hosts the application database.
          Relevant source code and questions are sent to Google Gemini to
          generate answers and summaries; source-code chunks are sent through
          OpenRouter for embeddings. Inngest runs background processing. These
          services process data under their own terms and privacy policies.
          Avoid submitting secrets or information you are not permitted to share
          with these providers.
        </p>
      </section>
      <section id="cookies">
        <h2>6. Cookies and analytics</h2>
        <p>
          Authentication uses cookies, and appearance preferences may be stored
          locally in your browser. Production deployments use Vercel Analytics;
          PostHog analytics and Sentry error reporting may also be enabled when
          configured. You can manage cookies and local storage through your
          browser, although blocking authentication cookies may prevent sign-in.
        </p>
      </section>
      <section>
        <h2>7. Retention and deletion</h2>
        <p>
          Repository source code, metadata, embeddings, and generated summaries
          are retained until project or account deletion. There is no automatic
          source-code retention expiry. You can delete a project in its Settings
          section or delete your account in account Settings. Saved chats can be
          deleted from chat history. Provider logs and backups are subject to
          the respective provider policies; deleting application data does not
          promise immediate erasure from those systems.
        </p>
      </section>
      <section>
        <h2>8. Security and your choices</h2>
        <p>
          We use authenticated access and ownership checks to restrict access to
          account data, but no internet service can guarantee absolute security.
          Depending on your location, you may have rights to access, correct,
          delete, or obtain a copy of your personal information, or to object to
          certain processing. Contact us to make a request; a full account
          export is not currently available as a self-service feature.
        </p>
      </section>
      <section>
        <h2>9. Children and policy updates</h2>
        <p>
          GitVision is not intended for children under 13. If you believe a
          child has supplied personal information, contact us. Changes to this
          policy will be published on this page with an updated date.
        </p>
      </section>
      <section>
        <h2>10. Contact us</h2>
        <p>
          For privacy questions or data requests, email{" "}
          <a className="break-all" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </section>
    </LegalDocument>
  );
}
