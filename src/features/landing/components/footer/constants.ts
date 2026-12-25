import type { LucideIcon } from "lucide-react";

export interface FooterLink {
  label: string;
  href: string;
}

export interface FooterLinkGroup {
  title: string;
  links: FooterLink[];
}

export interface SocialLink {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const FOOTER_LINKS: FooterLinkGroup[] = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "/#features" },
      { label: "Pricing", href: "/#pricing" },
      { label: "Get started", href: "/sign-up" },
    ],
  },
  {
    title: "Support",
    links: [{ label: "Contact", href: "mailto:work.xyz.09@gmail.com" }],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "/legal/privacy-policy" },
      { label: "Terms of Service", href: "/legal/terms-of-service" },
    ],
  },
];

// Add social links only when a maintained GitVision profile is available.
export const SOCIAL_LINKS: SocialLink[] = [];
