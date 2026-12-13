import type { Metadata } from "next";
import { SignInScreen } from "@/components/auth/SignInScreen";

export const metadata: Metadata = {
  title: "Sign in · Gemcut",
};

export default function SignInRoute() {
  return <SignInScreen />;
}
