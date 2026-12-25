import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { signInZodSchema } from "@/features/auth/schemas/sign-in.schema";
import { zodResolver } from "@hookform/resolvers/zod";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { ClerkAPIError } from "@clerk/types";
import { useSignIn } from "@clerk/nextjs/legacy";
import toast from "react-hot-toast";
import { logger } from "@/src/lib/logger";
import { useAuthReturnPath } from "../../use-auth-return-path";
import { authPath } from "../../return-path";
import { useRouter } from "next/navigation";

export function useSignInLogic() {
  const returnPath = useAuthReturnPath();
  const router = useRouter();
  const [needsVerification, setNeedsVerification] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<ClerkAPIError[]>();
  const { signIn, isLoaded, setActive } = useSignIn();

  const form = useForm<z.infer<typeof signInZodSchema>>({
    resolver: zodResolver(signInZodSchema),
  });

  const handleSignIn = async (data: z.infer<typeof signInZodSchema>) => {
    setIsLoading(true);
    setError(undefined);

    try {
      if (!isLoaded || !signIn) {
        toast.error("Authentication is still loading. Please try again.");
        return;
      }
      const { email, password } = data;
      const signInAttempt = await signIn.create({
        identifier: email,
        password,
      });

      if (signInAttempt.status === "complete") {
        await setActive({ session: signInAttempt.createdSessionId });
        toast.success("Sign in successful!");
        router.replace(returnPath);
      } else {
        logger.error("Sign-in attempt did not complete", undefined, {
          status: signInAttempt.status,
        });
        setNeedsVerification(true);
        toast.error(
          signInAttempt.status === "needs_second_factor"
            ? "Multi-factor authentication is required. Continue verification below."
            : "Your account requires another verification step. Continue below.",
        );
      }
    } catch (err) {
      if (isClerkAPIResponseError(err)) setError(err.errors);
      toast.error("Error signing in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!isLoaded || !signIn) {
      toast.error("Clerk is loading. Please try again in a moment.");
      return;
    }
    setIsLoading(true);
    setError(undefined);
    try {
      await signIn.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: authPath("/sso-callback", returnPath),
        redirectUrlComplete: returnPath,
      });
    } catch (err) {
      logger.error("Error signing in with Google", err);
      if (isClerkAPIResponseError(err)) setError(err.errors);
      toast.error("Error signing in with Google. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return {
    form,
    isLoading,
    showPassword,
    setShowPassword,
    error,
    handleSignIn,
    handleGoogleSignIn,
    returnPath,
    needsVerification:
      needsVerification ||
      [
        "needs_second_factor",
        "needs_client_trust",
        "needs_new_password",
      ].includes(signIn?.status ?? ""),
  };
}
