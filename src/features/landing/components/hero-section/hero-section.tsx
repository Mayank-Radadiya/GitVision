import { HeroBackground } from "./hero-background";
import { HeroBadge } from "./hero-badge";
import { HeroHeader } from "./hero-header";
import { HeroSearchForm } from "./hero-search-form";
import { HeroCtas } from "./hero-ctas";
import { HeroStats } from "./hero-stats";

export default function HeroSection() {
  return (
    <section
      aria-labelledby="hero-heading"
      className="gitvision-hero bg-background text-foreground relative flex min-h-svh flex-col justify-center overflow-hidden pt-20 pb-10 sm:pt-28 sm:pb-16"
    >
      {/* The awaited stats query is streamed behind the existing route loader.
          Reveal its completed HTML when React cannot run the stream handoff. */}
      <noscript>
        <style>{`
          @layer base { [hidden]:has(.gitvision-hero) { display: contents !important; } }
          body:has(.gitvision-hero) [data-route-loading] { display: none !important; }
        `}</style>
      </noscript>
      <HeroBackground />
      <div className="relative z-20 mx-auto w-full max-w-6xl px-5 sm:px-6">
        <div className="text-center">
          <HeroBadge />
          <HeroHeader />
          <HeroCtas />
          <HeroSearchForm />
        </div>
        <HeroStats />
      </div>
    </section>
  );
}
