import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { passwordResetZodSchema } from "@/features/auth/schemas/password-reset.schema";
import { zodResolver } from "@hookform/resolvers/zod";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { ClerkAPIError } from "@clerk/types";
import { useRouter } from "next/navigation";
import { useSignIn } from "@clerk/nextjs/legacy";
import toast from "react-hot-toast";
import { useAuthReturnPath } from "../../use-auth-return-path";

export function useResetPasswordLogic() {
  const router = useRouter();
  const returnPath = useAuthReturnPath();
  const [needsVerification, setNeedsVerification] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<ClerkAPIError[]>();
  const [emailCode, setEmailCode] = useState("");
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const { signIn, isLoaded, setActive } = useSignIn();

  const form = useForm<z.infer<typeof passwordResetZodSchema>>({
    resolver: zodResolver(passwordResetZodSchema),
  });

  const handleVerify = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(undefined);

    try {
      if (!isLoaded || !signIn) {
        toast.error("Clerk is not loaded yet. Please try again.");
        return;
      }

      const completeReset = await signIn?.attemptFirstFactor({
        strategy: "reset_password_email_code",
        code: emailCode,
      });

      if (completeReset?.status === "needs_new_password") {
        toast.success(
          "Code verified successfully. Please set your new password.",
        );
        setIsEmailVerified(true);
      } else {
        toast.error(
          "The code has not completed password-reset verification. Please try again or request a new code.",
        );
      }
    } catch (err) {
      if (isClerkAPIResponseError(err)) {
        setError(err.errors);
      }
      toast.error("Error verifying email. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordReset = async (
    data: z.infer<typeof passwordResetZodSchema>,
  ) => {
    setIsLoading(true);
    setError(undefined);

    try {
      if (!isLoaded || !signIn) {
        toast.error("Clerk is not loaded yet. Please try again.");
        return;
      }

      const result = await signIn?.resetPassword({
        password: data.password,
      });

      if (result?.status === "complete") {
        await setActive({ session: result.createdSessionId });
        toast.success("Password reset successful.");
        router.replace(returnPath);
      } else {
        setNeedsVerification(true);
        toast.error(
          result?.status === "needs_second_factor"
            ? "Your password was updated. Complete multi-factor authentication below to sign in."
            : "Your account requires another verification step. Continue below.",
        );
      }
    } catch (err) {
      if (isClerkAPIResponseError(err)) {
        setError(err.errors);
      }
      toast.error("Error resetting password. Please try again.");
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
    error,
    emailCode,
    setEmailCode,
    isEmailVerified,
    handleVerify,
    handlePasswordReset,
    returnPath,
    needsVerification,
  };
}
