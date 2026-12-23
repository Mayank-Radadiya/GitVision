import { HeroReveal } from "./hero-motion";

export function HeroHeader() {
  return (
    <header>
      <HeroReveal order={1} headline>
        <h1
          id="hero-heading"
          className="font-gv-display mx-auto max-w-5xl text-[clamp(2.375rem,5.45vw,5.5rem)] leading-none font-bold tracking-[-0.048em] text-balance"
        >
          <span className="sm:block">Understand any codebase</span>{" "}
          <span className="sm:block">
            at the <span className="hero-accent">speed of thought</span>
          </span>
        </h1>
      </HeroReveal>
      <HeroReveal order={2}>
        <p className="text-muted-foreground mx-auto mt-4 max-w-[31rem] text-[15px] leading-relaxed text-pretty sm:text-[17px]">
          GitVision indexes your repository so you can ask questions and get AI
          answers that cite the source code.
        </p>
      </HeroReveal>
    </header>
  );
}
