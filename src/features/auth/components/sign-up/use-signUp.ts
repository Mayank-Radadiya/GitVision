import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSignUp } from "@clerk/nextjs/legacy";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { signUpZodSchema } from "@/features/auth/schemas/sign-up.schema";
import { ClerkAPIError } from "@clerk/types";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import toast from "react-hot-toast";
import { logger } from "@/src/lib/logger";
import { useAuthReturnPath } from "../../use-auth-return-path";
import { authPath } from "../../return-path";

export function useSignUpLogic() {
  const router = useRouter();
  const returnPath = useAuthReturnPath();
  const [needsRequirements, setNeedsRequirements] = useState(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] =
    useState<boolean>(false);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [error, setError] = useState<ClerkAPIError[]>();
  const [emailCode, setEmailCode] = useState("");
  const { signUp, isLoaded, setActive } = useSignUp();

  const form = useForm<z.infer<typeof signUpZodSchema>>({
    defaultValues: {
      email: "",
      password: "",
      confirmPassword: "",
    },
    resolver: zodResolver(signUpZodSchema),
  });

  const handleSignUp = async (data: z.infer<typeof signUpZodSchema>) => {
    if (!isLoaded || !signUp) {
      toast.error("Authentication is still loading. Please try again.");
      return;
    }

    const { email, password } = data;
    if (!email || !password) {
      toast.error("Something went wrong. Please try again.");
      return;
    }

    try {
      setIsLoading(true);
      setError(undefined);
      const result = await signUp.create({
        emailAddress: email,
        password,
      });

      if (result.status === "complete") {
        await setActive({ session: result.createdSessionId });
        router.replace(returnPath);
        return;
      }
      if (
        result.status !== "missing_requirements" ||
        result.missingFields.some((field) => field !== "email_address")
      ) {
        setNeedsRequirements(true);
        toast.error(
          "Your account needs additional information. Continue below.",
        );
        return;
      }

      await signUp.prepareEmailAddressVerification({
        strategy: "email_code",
      });

      toast.success("Verification email sent. Please check your inbox.");
      setVerifying(true);
    } catch (error) {
      if (isClerkAPIResponseError(error)) setError(error.errors);
      toast.error("Error during sign up. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    if (!isLoaded || !signUp) {
      toast.error("Clerk is loading. Please try again in a moment.");
      return;
    }
    setIsLoading(true);
    setError(undefined);
    try {
      await signUp.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: authPath("/sso-callback", returnPath),
        redirectUrlComplete: returnPath,
      });
    } catch (err) {
      logger.error("Error signing up with Google", err);
      if (isClerkAPIResponseError(err)) setError(err.errors);
      toast.error("Error signing up with Google. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(undefined);
    try {
      if (!isLoaded || !signUp) {
        toast.error("Authentication is still loading. Please try again.");
        return;
      }
      const result = await signUp?.attemptEmailAddressVerification({
        code: emailCode,
      });

      if (result?.status === "complete") {
        await setActive({ session: result.createdSessionId });
        toast.success("Email verified successfully.");
        setVerifying(false);
        router.replace(returnPath);
      } else {
        setNeedsRequirements(true);
        toast.error(
          "Your account still needs additional verification or information. Continue below.",
        );
      }
    } catch (error) {
      if (isClerkAPIResponseError(error)) setError(error.errors);
      toast.error(
        "Error during verification. Please try again sign-up process.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return {
    form,
    isLoading,
    showPassword,
    setShowPassword,
    showConfirmPassword,
    setShowConfirmPassword,
    verifying,
    error,
    emailCode,
    setEmailCode,
    handleSignUp,
    handleGoogleSignUp,
    handleVerify,
    returnPath,
    needsRequirements:
      needsRequirements ||
      (signUp?.status === "missing_requirements" && !verifying && !isLoading),
  };
}
