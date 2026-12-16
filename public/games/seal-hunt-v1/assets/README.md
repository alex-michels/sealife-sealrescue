# Game image assets

## Static backdrop (optional)

One static image is painted **across the WHOLE viewport** (the play field AND the >2:1 / >1:2
border), so it reads as a single continuous scene. The game's **animated layer draws on top** and
both adds life *and* marks where play ends: **swaying kelp-walls** at the side edges, a **rippling
water surface + a small boat** at the top edge, and **seabed grass** at the bottom edge — plus soft
light shafts, bubbles and the field's swaying kelp. The art supplies the *static* rocks/corals; the
game supplies all motion. If these files are absent, the fully procedural scene renders unchanged.

Expected files (the loader tries AVIF → WebP → JPEG, first that loads wins):

```
assets/backdrop-landscape.{avif,webp,jpg}   landscape/square screens — author ULTRA-WIDE (~21:9)
assets/backdrop-portrait.{avif,webp,jpg}    portrait screens — author ULTRA-TALL (~9:21)
```

- **Author for the widest / tallest case** (ultra-wide ~21:9, ultra-tall ~9:21). One landscape
  image serves every landscape screen; one portrait image serves every portrait screen. It's
  **cover-fit**: landscape is **bottom-anchored** (seabed on the floor; open water cropped from the
  top on a 16:9 monitor → ~12% off the sides), portrait is **TOP-anchored** (the deep dark bottom is
  cropped on shorter phones; the lit top stays). Flip the anchor in `drawBackdropFullscreen` to taste.
- **Put corals/rocks across the full bottom width**, including the far left/right where the kelp-walls
  sit (ultra-wide) and a **deep, dark rocky bottom** (ultra-tall). No foreground kelp/seaweed and no
  creatures/boat — the game draws those, animated, on top.
- **Top edge ≈ `#3C7C97`, bottom edge ≈ `#0B2832`** (= the CSS page background) so it blends into the
  game gradient and the dark page.
- **Match the water palette** in `core/theme.js` (teal `water.surface` → `water.floor`, kelp greens).
- A **foggy / blurred** look is ideal: it compresses tiny and shows no artifacts when scaled.
- The image is decoded before first use → no half-loaded flash; the gradient shows until ready.

The committed files are **placeholders** (see `tools/make-placeholder-backdrop.mjs`). Replace them
with real art at the same names.

## Encoding the backdrop

`tools/encode-image.mjs` turns any source PNG/JPG into optimized AVIF + WebP + JPEG. Run from this
game dir (`public/games/seal-hunt-v1`):

```bash
# Source PNGs live in assets/ as *-src.png (git-ignored — large, local-only); outputs go to assets/.
# backdrop (soft-blur a sharp source into the foggy look)
node tools/encode-image.mjs assets/backdrop-landscape-src.png --name backdrop-landscape --out assets --width 1600 --blur 2
node tools/encode-image.mjs assets/backdrop-portrait-src.png  --name backdrop-portrait  --out assets --width 900  --blur 2
```

## SH-16 cover

The cover was generated with the built-in image generation tool. Pass five shows a power stroke
with two upright, spread hind feet. A close-up provided by the project owner informed the
scalloped webbing and raised toes. The reference photo is not distributed with the game.

Passes six and seven correct the nearest foreflipper at high magnification. The tile is
256 × 192 pixels at (1200, 398) on the 1672 × 941 master, enlarged 4× for the edit. The
export scales the result back to its original bounds and feathers the outer 32 pixels into
pass five. Verify that there are four grooves and exactly five pale claws in both formats.
Keep the tail short and centred between the two bases. Leave the left side clear for the title
and actions. See the [anatomy notes](../../../../docs/game-seal-hunter.md).

The final source PNG is local only. From the repository root, encode it with the installed Sharp
package. The WebP serves all viewports and is in the game shell. The JPEG serves link previews.
Bump the service worker cache when replacing either file.

```bash
node -e "const sharp=require('sharp'), source=process.argv[1], dir='public/games/seal-hunt-v1/assets/'; sharp(source).webp({quality:84, effort:5}).toFile(dir+'hunt.webp'); sharp(source).resize(1200,630).jpeg({quality:78, mozjpeg:true}).toFile(dir+'cover.jpg')" path/to/final.png
```

<details>
<summary>Generation history and exact prompts</summary>

**Pass 1**

> Create a single spectacular 16:9 horizontal edge-to-edge key art illustration for an original arcade game. No typography or UI whatsoever. Underwater, looking up into rippling bright surface at the top right of a beautiful clear deep ocean. Big, extremely charismatic sleek silver-grey spotted harbor seal twisting in a fast diving chase, in three-quarter front view. The seal is racing diagonally down towards the lower left, its nose at x=62%, y=51%, its powerful agile curved body sweeping up towards the top right, both foreflippers extended, paired rear flippers. Dynamic foreshortening. Charm and intensity in its expression, chubby pale muzzle, thin white whiskers, shiny black nose, sparkling dark eyes locked on a single plump vivid tangerine orange and gold fish that's zipping away just in front of its nose at x=52%, y=64%. Seal and fish are the hero, large and iconic, beautifully designed. The seal is playfully grinning with excitement. Crisply defined stylized forms, bold cel-shaded graphic shapes blended with lush painterly highlights, blockbuster animation quality mixed with graphic screenprinted extreme sports poster, sharp high-energy edges, deep navy blue shadow shapes and brilliant aqua rim lighting. Brilliant turquoise sun shafts, dynamic white and mint ribbon of foaming wake spiraling behind the seal, a few sparkling bubbles, some tiny shoal silhouettes in the distance, hints of vibrant coral and seaweed silhouettes along the very bottom right edge. All character action concentrated on the right half of the image. IMPORTANT: the left 42 percent of the image is calm dark petrol blue open water in shadow, natural underwater gradient falling off to deep navy left and bottom with only a few faint distant bubbles; empty negative space for a title to be added later. One unified scenic illustration, no dividing border. NO letters, NO words or numbers, NO logo, no clothes, no accessories, no panels, no interface, no frame, no additional foreground animals.

**Pass 2**

> Edit this illustration. Retain the same wide landscape poster illustration, painterly sharp brushstrokes, beautiful lighting, underwater color scheme, empty dark left 42%, golden fish and vivid character appeal. Fix the anatomy of the silver spotted true seal (earless harbor seal, Phoca vitulina) specifically. Show it twisting a bit more to reveal its entire back and rear, looking like a charming plump but sleek, determined underwater predator with rounded smooth head, no external ear flaps, softly rounded whisker pads, fine whiskers and closed V-shaped nostrils, small slightly parted mouth focused on the fish, no human teeth. Shorten both FRONT flippers significantly: short fur-covered tapered paddles, tucked back against each side of its chest like small steering flippers with five subtle digits, tiny blunt claws. The seal must NOT be spreading big wings like a sea lion. Most important: its hindquarters at the top right MUST show TWO distinct long backwards pointing webbed HIND flippers, paired side by side, gently opened with each fan showing five digits and longer outside toes. Show a clearly visible very SHORT pale grey little blunt tapered TAIL centered BETWEEN the two rear flipper bases, separate from both elongated dark hind flippers. A small silver triangular stub at the base in their V gap. Neither a whale fluke nor a fish tail. Compose the seal diagonally, rear flippers at 85% width and 18% height, with generous water above them so the WHOLE silhouette fits into frame and can be seen, unobstructed. Angle slightly more above the seal to make its short tail visible. Show the water trail curving from its two back flippers and the curved lumbar region. The animal is graceful, chubby and anatomically believable. No other seals. NO text, no diagrams, no interface or panels.

**Pass 3**

> Keep this exact full wide painting, composition, size, colors, seal, goldfish and all water effects unchanged except for one crucial anatomical correction in the upper right corner. Completely replace the two broad open fan shapes at the back of the seal. This is a true harbor seal gliding underwater seen from ABOVE. The two hind feet are held UPRIGHT almost touching like two closed hands meeting palm to palm, pointing diagonally back to the upper right. Their thin long edges, NOT their broad faces, are visible from above. Draw TWO SLIM NEARLY PARALLEL DARK STEEL BLUE TAPERED STRIPS, with just a slim dark crease between them, slightly overlapping in perspective. Narrow the rump smoothly into this much slimmer pair. Keep the length. Each edge only about a quarter of the width of one original flipper and gently curved, with a bright line of reflected light on top. No spread toes, no horizontal paddles, no fan, no V shape or fork, no fish or whale fluke. Preserve a SHORT small pale grey rounded tail stub nestling exactly at the root between the two much longer upright feet. Fill the space vacated by broad feet with teal water and spray. Leave all else alone, especially the lovely plump spotted body, tiny short foreflippers, cute face with fierce expression and clean deep navy left side. No text.

**Pass 4**

> Surgical correction to the last 12 percent of the seal's body at very top right only. Keep the two seal hind flippers vertical and edge-on to camera like they already are, but make them more clearly separate anatomical seal feet. Separate their tips slightly with a VERY narrow view of turquoise water between them, curving gently together to the right in a stroke. Make each one about 50 percent thicker than current pencil-thin version, rounding off ends and giving one a little flutter and glimpse of folded webbing. Avoid spiky sharp tips. Preserve their orientation as two parallel upright feet seen from directly above. IMPORTANT make the small stub of the true seal tail visible as a pale grey short rounded nub poking backwards from the center of the rump, right BETWEEN the flipper roots, extending a quarter of the distance towards the feet tips. No other change, keep all exact artwork and size. No text.

**Pass 5**

> Edit the first image, the original widescreen arcade illustration. Preserve its exact 16:9 format, composition, character, surface, goldfish and uninterrupted empty navy left half. Make ONE localized correction at the extreme upper right: completely REDRAW the seal's two rear feet using the second image only as a natural history reference for anatomy. The seal is now in a POWER STROKE with the digits SPLAYED and webbing stretched. Turn its narrow hindquarters to show the faces of the two UPRIGHT webbed hind feet in a three-quarter side view like the photograph. The feet extend backwards from two narrow grey ankles NEAR EACH OTHER, gently offset in depth, one a little behind and ABOVE the other. The closer right-hand foot should be a DISTINCTLY BROAD OPEN FAN, its five digit tips at different heights forming a NEAR VERTICAL scalloped edge on the right, with a lightly translucent dark navy-grey membrane stretched between five gently raised, silver spotted, radiating digit ridges. The top and bottom outer digits are thick and longer than the three middle digits, so each foot has a concave outer contour, subtle pale claw dots at ends and shallow scoops between digits. The other, slightly more foreshortened foot behind it also has visible webbing and five digits, partially overlapped like the supplied photo. Keep the two separate rear feet visibly distinct and offset, with a VERY SHORT small silver grey rounded pointed tail stub visible exactly between the two rear ankle roots. The overall feet area stays comfortably inside image approx x=82–96%, y=6–25%. Stylized energetic illustration consistent with the rest of the seal. Neither long closed tubes nor a flat horizontal whale tail, no individual separated fingers like hands, no symmetrical fork. Preserve all else. No text. Do not copy pixels or any graphic from photograph; create original painted anatomy.

**Pass 6**

> In this close-up of the front flipper of a swimming harbor seal, ERASE the end of the flipper and completely re-illustrate that area. Draw a flattened, rounded, broad blue-grey webbed paw with exactly FIVE digits ending in exactly FIVE clearly separate, small pointed ivory claws. Four neat gently curving creases only, just enough to separate the five toes, all part of a single flipper. The five single claws make one arc, each claw has its own dark outline and ample blue space around it. Space them well apart like the points on the arc of a fan. Count them from top to bottom: one on the top edge, one upper right, one at the middle right furthest outward, one lower right, one at the lower edge. Remove all extra little white slivers. Keep the existing painterly anime arcade art style, the soft bands of light at the wrist, spots and underwater background. Match the original size, color, framing and edges exactly. No text, no labels.

**Pass 7**

> Delete the sixth toe. In the photo the small bottom toe at the lower right edge of this blue flipper, and its claw at x=63% y=76% are extra. Erase that one lowest little toe and delete its white claw and its dividing line completely. Fill its place smoothly with the blue skin of the toe just above it, continuing down to the turquoise edge. Keep ONLY the five large upper toes with their five claws, no new ones. The bottom of the flipper should be one smooth continuous arc. Preserve everything else exactly as supplied, same framing, lighting, texture, colours, size.

</details>
