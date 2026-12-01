# Threadrunner brand sheet

The feel: a 90s Saturday-morning chase cartoon. Flat cel-painted desert under a big blue sky, red-rock mesas, a dust cloud kicked up behind, speed lines, chunky outlines, hard drop shadows. Fast and a bit goofy, never sloppy.

The scene borrows the *genre* (desert chase cartoons), not any character. The mascot is our own: Dash, an Australian emu.

## Files

| File | Use |
| --- | --- |
| `icon-1024.png` / `icon-512.png` | **Primary app icon** (Slack app icon, social avatar). Generated with Gemini. Full-bleed, no text. |
| `logo.png` | **Primary logo**: Dash + wordmark + tagline on a sky-and-desert badge. Generated with Gemini, cropped to the badge (1296×470, white margin). |
| `logo-transparent.png` | Same logo with the white background removed, for placing on coloured backgrounds. |
| `icon.svg`, `logo.svg`, `mascot.svg` | Earlier hand-drawn vector Dash, flatter style. Not used on the pages; keep as a fallback where vectors are needed. |

Web copies live in `worker/public/` and are served by the Worker as static assets: `brand/logo.webp` (53 KB) with a `brand/logo.png` fallback (64 KB, 256 colours), `favicon.png` (64px) and `apple-touch-icon.png` (180px). Regenerate them from the files here if the art changes.

How the Gemini art was made: Antigravity CLI (`agy -p`, Gemini image generation) with a prompt describing Dash, the palette and the guardrails below. The 1024px JPG output was converted to PNG and downsized to 512px with Pillow; the logo was cropped from its 16:9 white canvas.

Before the Marketplace submission, check:
- **Sneakers.** The first generation had a curved white side stripe resembling a shoe brand's mark; the art was re-edited with Gemini to futuristic shoes (angular panels, glowing edges, no stripes or logos). Keep it that way in any future edits.
- **Ownership.** Purely AI-generated images may not get copyright protection (e.g. in the US), so others could reuse them. Fine for an app icon, but if you want an enforceable mark, have an illustrator redraw it.

## Name treatment

- Always one word, capital T only in running text: **Threadrunner**. Not "Thread Runner", "ThreadRunner" or "TR".
- In the logo the wordmark is ALL CAPS, heavy, skewed −12° (leaning forward like it's running), sunset gradient fill (`#FFE066` → `#FF6B2C`) with a hard magenta drop shadow offset down-right and a pink thread line underneath.
- Tagline: **FAST THREADS · LOCAL CODE** in spaced-out monospace caps.

## Palette

| Name | Hex | Role |
| --- | --- | --- |
| Night Indigo | `#1E1B4B` | Sky, outlines, dark backgrounds |
| Cartoon Sky | `#2FA8E8` → `#9EDDFB` | Sky gradient in icon, logo and page header (decoration; put Night Indigo text on it) |
| Red Rock | `#E2674A` / shade `#C24E36` | Mesas and buttes |
| Sand | `#F6CB74` | Desert floor, dust cloud base (`#FBEBC6`) |
| Hot Magenta | `#E4007C` | Mascot thread, wordmark shadow, big accents (not small text) |
| Magenta Ink | `#B4005F` | Links and accent text on light (6.3:1 on Paper) |
| Bubblegum | `#FF6FB8` | Links on dark (7.1:1 on Midnight) |
| Turbo Teal | `#00B3A6` | Sneakers, speed lines, decoration |
| Teal Ink | `#00756C` | Teal text on light (5.2:1 on Paper) |
| Mint Glow | `#7FF5E6` | Tagline / teal text on dark |
| Sunset Orange | `#FF6B2C` | Wordmark gradient bottom |
| Mustard | `#FFC93C` | Borders, step badges, highlight blocks (Night Indigo text on it: 10.4:1) |
| Paper | `#FFF6E5` | Light background |
| Ink | `#1B1730` | Body text on light (16:1 on Paper) |
| Midnight | `#16132B` | Dark-mode background |

Rules: body text is always Ink on Paper or Paper on Midnight/Indigo. Hot Magenta and Sunset Orange are for shapes and display type, not paragraphs. Every pairing used for text on the web pages is at least 4.5:1 (WCAG AA).

## Type

- **Display:** [Bungee](https://fonts.google.com/specimen/Bungee) (Google Fonts), fallback `"Arial Black", Impact, sans-serif`. Caps, skewed −12° for the wordmark and big headlines.
- **Accent / labels:** [Space Mono](https://fonts.google.com/specimen/Space+Mono) bold caps, fallback `"Courier New", monospace`. Taglines, badges, step numbers, code.
- **Body:** system UI stack (`-apple-system, "Segoe UI", Roboto, sans-serif`), or [Inter](https://fonts.google.com/specimen/Inter) in print and slides.

The Worker's pages use the fallback stacks only, so they make no third-party font requests (faster, and nothing new to declare in the privacy policy). Self-host Bungee/Space Mono later if you want the exact look.

## Mascot: Dash the emu

Dash is a cartoon emu (see `icon-1024.png` for the reference look): a round, shaggy chocolate-brown feather body (`#8B5A2B`, shade `#6B3F1D`) with a zig-zag fringe, a spiky tail tuft, a tiny drooping wing, a long tan neck (`#D8B27A`), a small head with a few scruffy feathers swept *back*, a short dark slate beak (`#3A2E4A`), one big determined eye and a grin. Grey legs in futuristic teal sneakers: chunky sculpted soles, angular panel seams, thin glowing cyan light strips along the sole and a glowing hot-magenta heel. Never a side stripe, swoosh, three stripes or any logo. A hot-pink thread/scarf is looped round the neck and streams out behind (the "thread" being run). Always mid-sprint, legs in a full stretch, with speed lines and a dust cloud. Backdrop: blue cartoon sky, wispy cel clouds, red-rock mesas, sandy floor.

What keeps Dash an emu and clearly ours: shaggy brown body, no crest, dark beak, futuristic sneakers and thread scarf. Keep all of those.

## Voice

Quick, friendly, plain-spoken: say what happens and get out of the way. A little playful in headlines ("Your code, on the run."), never in error messages, privacy text or anything about permissions and approvals.

## Do / don't

Do

- Keep chunky Night Indigo outlines (≈10 px at 512 px) and hard, unblurred offset shadows.
- Use speed lines, dust clouds, mesas, dashed "sticker" borders and hard offset shadows as retro accents.
- Keep the icon text-free and full-bleed.
- Keep text contrast at 4.5:1 or better.

Don't (trademark guardrails)

- Don't turn Dash into a roadrunner or imitate the Looney Tunes Road Runner: no head crest or plume, no blue/purple plumage, no yellow-orange beak, no bare orange running feet, no "Meep meep"/"beep beep", no ACME, no coyote, no anvils/rocket gags, no Warner Bros. shield or lettering style.
- Don't use Slack's marks or look: no hashtag/octothorpe logo, no four-color pinwheel, no aubergine `#4A154B` as a brand color. Use the official "Add to Slack" button only as supplied, unmodified.
- Don't use Anthropic's or Claude's marks: no Claude starburst/spark, no Claude terracotta as a brand color, no "Claude" in the logo or app name. Mention "Claude Code" only in plain text to describe what the app works with, alongside the non-affiliation note.
- Don't stretch, recolor or re-letter the logo; don't put the wordmark on busy photos.
