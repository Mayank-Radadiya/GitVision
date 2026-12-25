import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";
import { authPath, getReturnPath } from "@/src/features/auth/return-path";

// The nonce-based CSP in src/lib/csp.ts is per-request, so this route
// cannot be prerendered at build time.
export const dynamic = "force-dynamic";

export default async function SSOCallback({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const returnPath = getReturnPath({
    get: (name) => (typeof params[name] === "string" ? params[name] : null),
  });
  const signInUrl = authPath("/sign-in", returnPath);
  const signUpUrl = authPath("/sign-up", returnPath);
  return (
    <AuthenticateWithRedirectCallback
      signInForceRedirectUrl={returnPath}
      signUpForceRedirectUrl={returnPath}
      signInUrl={signInUrl}
      signUpUrl={signUpUrl}
      firstFactorUrl={signInUrl}
      secondFactorUrl={signInUrl}
      resetPasswordUrl={signInUrl}
      continueSignUpUrl={signUpUrl}
      verifyEmailAddressUrl={signUpUrl}
    />
  );
}
