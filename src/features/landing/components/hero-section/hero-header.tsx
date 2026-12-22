import { HeroReveal } from "./hero-motion";

export function HeroHeader() {
  return (
    <header>
      <HeroReveal order={1} headline>
        <h1
          id="hero-heading"
          className="font-sans mx-auto max-w-4xl text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1.06] font-semibold tracking-[-0.038em] text-balance"
        >
          <span className="block">Understand any codebase</span>{" "}
          <span className="block">
            at the <span className="hero-accent">speed of thought</span>
          </span>
        </h1>
      </HeroReveal>
      <HeroReveal order={2}>
        <p className="text-muted-foreground mx-auto mt-3 max-w-[34rem] text-[15px] leading-[1.58] text-pretty sm:text-[16px]">
          GitVision indexes your repository so you can ask questions and get AI
          answers that cite the source code.
        </p>
      </HeroReveal>
    </header>
  );
}
