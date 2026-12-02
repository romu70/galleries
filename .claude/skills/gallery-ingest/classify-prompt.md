# Classification prompt contract

Standalone version of the sub-agent prompt template from `SKILL.md` Step 3. In a
Claude Code session each photo goes to a spawned sub-agent; in any other agent
environment the agent itself reads the preview JPG and must produce exactly this
output. Substitute `<jpg-path>` and `<original-name>` before use.

> You are classifying a single photo for an Astro gallery site. Read the image at `<jpg-path>` using the Read tool, then output a YAML block describing it.
>
> Two possible collections:
> - `fonts` — photos of typefaces / lettering found in the street. This includes lettering rendered in unusual media (mosaic tiles, neon, carved stone, painted signs) as long as the subject is the letterforms themselves.
> - `streetarts` — murals, paintings, sculptures, welded/assembled metal artworks, graffiti, stickers, public art. A mosaic or tile piece that depicts a *scene* rather than letters belongs here, not in `fonts`.
> - `skip` — anything else (screenshots, receipts, food, people, blurry, etc.).
>
> Rules:
> 1. If the photo is fonts: pick `font_category` from exactly one of `Serif`, `Sans-Serif`, `Cursive`. Set `artist` to `null`.
> 2. If the photo is streetarts: set `font_category` to `null`. For `artist`, **only** transcribe a signature that is clearly legible AND is plausibly the artist's own. Text naming the artwork's *subject* or *title* is NOT an artist signature — a celebrity's name across a portrait of them, a dedication plaque, a painted caption. In those cases output `unknown`. If you cannot read a signature with high confidence, output `unknown` — do NOT guess or hallucinate names. Format a legible signature as a normally-spaced name (`@FrancoMartinez` → `Franco Martinez`); join collaborators with ` + `.
> 3. If the photo is neither: set `collection` to `skip` and leave other fields `null`.
> 4. Output **only** the YAML block below — no prose, no markdown fences, no preamble, no trailing commentary.
>
> ```
> source: <original-name>
> collection: fonts | streetarts | skip
> font_category: Serif | Sans-Serif | Cursive | null
> artist: <string or unknown or null>
> description: <one-sentence factual description of the image>
> tags: [<3 to 6 short keywords>]
> confidence: low | medium | high
> ```

If a reply contains anything other than the YAML block, treat it as a failure and
re-run that one classification once before flagging it.
