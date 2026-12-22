# GitVision landing hero and navbar

A developer should understand what GitVision does and be able to paste a GitHub repository URL within five seconds. The example workspace demonstrates the product by connecting its answer to the exact code that supports it.

## Approach

Use a 1280px, 12-column grid with five columns for the left-aligned headline and repository form and seven for the interactive workspace. Stack the workspace under the form below 1024px. A looping demo makes the reader wait to inspect a source. A live demo introduces repository access and indexing before the reader has chosen to analyze anything. The approved static workspace shows a complete answer immediately and lets the reader open its citations.

The existing URL normalization and create-project handoff continue to drive real analysis. The navbar uses the existing Clerk destinations, theme toggle, GitHub link, and section anchors. A disclosure holds the secondary navigation on mobile.

Use Schibsted Grotesk for the interface, JetBrains Mono for code, 8px controls, and a 14px workspace. Dark colors are #0B1020 background, #121A2E surface, #243052 border, #EEF2FF text, #93A0C0 muted text, and #4F7DFF primary. Light mode uses a cool pale background, white surface, dark ink, slate secondary text, and deeper blue. Use #FFC857 to identify the active citation, connector, and source range. Keep transitions at 180ms and respect reduced motion.

The hero uses the approved headline and subtext and one primary action, “Analyze repository.” The slash shortcut focuses the field. Example repositories fill it. Validation and submission failures give inline feedback. Remove the hero grid, version badge, secondary calls to action, and stats.
