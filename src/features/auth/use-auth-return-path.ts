"use client";

import { useSearchParams } from "next/navigation";
import { getReturnPath } from "./return-path";

export function useAuthReturnPath(): string {
  return getReturnPath(useSearchParams());
}
