# FootSimu

Home puts the simulator and six ways to play within easy reach. The full competition browser and match previews follow the game modes.

## Identity

The forward slant in the F, headings and section marks comes from the motion of a shot. The logo uses a solid lime mark and white wordmark on graphite. Keep the mark readable at 16px. The editable mark lives in `src/components/BrandMark.tsx`, with matching icons in `src/app/icon.svg` and `public/favicon.ico`.

Use Barlow Condensed at 800 for short display type. Use Inter for navigation, text, controls and scores. Use tabular numerals where values change, and allow names and translations to wrap. Both families are self-hosted under `src/assets/type`, with their licenses.

| Token | Color | Purpose |
| --- | --- | --- |
| `--fs-page` | #0C0E11 | Page |
| `--fs-panel` | #16191E | Cards and menus |
| `--fs-raised` | #1E2229 | Hover surfaces and controls |
| `--fs-line` | #2B3038 | Dividers |
| `--fs-ink` | #FFFFFF | Headings |
| `--fs-muted` | #ACB2BE | Supporting copy |
| `--fs-lime` | #C0FA4D | Primary actions, active states and focus |

Reserve the brightest lime for interactive elements and a few accents. Set dark text on lime buttons. Give data a second way to convey meaning, such as movement arrows, signed values or placement labels. Keep competition colors and club badges recognizable.

## Interaction

Use the shared header height for sticky offsets. Keep native links for destinations and buttons for in-place actions. Make image tiles one focus target each. Keep score changes readable while animating the ranking movement. With reduced motion, switch to the final state immediately. Artwork must never carry essential instructions.

The original My World, Career, Quiz and three supporter photographs remain in `public`. The main page uses `public/volley.webp` (2098 × 749, encoded from the built-in image generation tool). The image is decorative, with a separate HTML headline.

<details>
<summary>Hero artwork generation prompt</summary>

Create a professional sportswear campaign key visual, an ultra-wide 2.8:1 landscape panoramic photographic collage, no typography. Football (European soccer). On RIGHT HALF: a single original male adult athletic professional footballer in spectacular action suspended midair striking a white and black soccer ball with his right instep in a high dynamic sideways volley towards the LEFT. Powerfully extended leg going left, other leg bent, arms out, upper body leaning toward right, short curly dark hair, expressive concentrated downturned face. Ball fully visible just in front of the player's extended boot at x=53%, y=57%. Dramatic low-angle full-body monochrome sports action photography, glistening skin, crisp white jersey with black edges and subtle fabric textures billowing, black shorts, white knee socks, fluorescent acid-lime soccer boots. No branding, no logos, no numbers. Strong stadium rim lighting. Behind the airborne player a bold fluorescent yellow-green (#c0fa4d) dry brush paint slash sweeps diagonally upward to the right, distressed ink spatters, torn halftone fragments, dynamic fine speed lines like a premium art-directed street football print poster. Background is a very dark gritty monochrome packed football stadium at night with white floodlights, stands and fans visible along bottom, atmospheric smoke and grain, dramatic shadows. Entire LEFT 42% empty charcoal-black space with faint grain and shadowy stadium ambience for a headline to be added later. Keep ALL anatomy, head, both boots and ball in frame concentrated on the right half; some breathing room above and below. Restricted palette BLACK AND WHITE sports photograph with only ELECTRIC LIME ink & shoes. No text, no illustration, no graphics interfaces, no words, no watermarks, no other visible players, no border. Visually striking, photorealistic, authentic athletic pose and proportions, detailed editorial finish.

</details>

## Fan Polls and Head-to-Head

The [supporter cover](../public/fan-polls-cover.webp) marks Fan Polls. A single home card links to the league ballots and shows their public counts when votes come in. Its title opens the league polls page.

The two Head-to-Head cards sit together below the other modes. Each opens that section’s Battle of the Week. Gold marks Players and lime marks Clubs. The names, labels and links stay in the page markup, independent of the artwork.

<details>
<summary>Fan Polls cover prompt for the built-in image generator</summary>

A premium cinematic editorial football photograph for the top half of a dark football supporters voting card. Wide landscape 2:1 full bleed edge to edge, no text. The photograph is from the back of an ecstatic stadium stand at night. The main focus is a single silhouetted short-haired adult fan seen from behind, slightly right of center, two arms lifted high holding up horizontally an absolutely blank rich amber-orange woven soccer supporter scarf with a pair of thin contrasting black stripes at each end and natural frayed fringes. The brightly illuminated stretched scarf is fully visible in upper middle of frame with comfortable space around the arms, only two hands hold it. Small silhouettes of cheering fans in the bottom third. In the distance multiple levels of a massive football stadium lit with flares and warm amber lights on right, electric tangerine smoke and scattered glowing confetti catching beams of white stadium floodlights, a sliver of teal blue sky on the left. Very deep black bottom quarter fading to shadows for UI. Visceral, believable perspective, beautiful light on fabric, premium contrast and deep color grading, exciting celebration, tasteful film grain. No visible faces, no text, no names, no letters, no logos, no crest, no numbers, no brand, no watermark, no border, no graphics or interface elements.

</details>

## Club rivalry posters

Both Home links target permanent section buttons above the featured matchup. The other battles form a vertical list on phones, with two or three columns on larger screens. Each poster opens its matchup. Only the vote buttons on the main matchup submit a pick.

The built-in image generator produced three sets of original stadium panoramas. Each row is a separate 1056 × 352 WebP under [public/battles](../public/battles). The posters, voting screen, weekly feature and result cards share the same artwork. Club badges and localized text are separate.

<details>
<summary>Image prompts and output filenames</summary>

Use the following opening for each set.

Use case: ads-marketing
Original European football broadcast art, a collection of THREE separate different photoreal horizontal stadium panoramas in a single square vertical triptych. One on top, one in middle, one on bottom. Exactly THREE equally tall wide 3:1 horizontal rows stacked vertically edge to edge with sharp straight horizontal cuts exactly at one third and two thirds height. Absolutely NO gutters, spacing, divider lines or framing. No vertical split, each row is a SINGLE continuous stadium shot.
In EACH row the camera is in the ultras stand at a night match, amid raised hands, passionate fans in dark silhouette. Ultra-wide, polished, punchy cinematic realism. Dramatic diagonal folds of large billowing cloth supporter flags waving into the frame from the far LEFT and far RIGHT. Windblown tangible silk fabric with rich texture, deep folds and bright rim lighting. Glowing pyrotechnic smoke billowing in front of the stadium, tiny dust flecks, grandstands and a few beams of bright white floodlights cutting through the haze on either side. Heroic, theatrical and concentrated, like a high-end European derby poster. Each flag fills the outer quarter of its banner, flying out of view past the side border. CENTRAL THIRD is much darker, open negative space with midnight navy sky and hazy silhouettes of faraway stands in background, so I can overlay titles later. Deep black near the bottom of each panel.
Keep matching proportions but each rivalry has a distinct atmosphere and flag shapes. IMPORTANT: all flags are blank single-color cloth or simple stripes as specified. Absolutely NO words, letters, numbers, symbols, crests, logos, branding, faces, players or watermarks anywhere. Pure stadium art.

`north-west-derby.webp`, `superclasico.webp`, `milan-derby.webp`

TOP: On the LEFT, vivid scarlet red flag with narrow black and white bands along the edge, crimson flare smoke. On the RIGHT, a deep merlot red flag with slim white piping backlit strongly with luminous turquoise teal flare smoke. Atmospheric English rivalry under white floodlights in fine rain.
MIDDLE: On the LEFT, cobalt royal blue flag with a thick horizontal golden yellow stripe, brilliant royal blue smoke. On the RIGHT, white flag with one bold diagonal scarlet red sash, hot red smoke. Buenos Aires packed stands and tiny pieces of airborne white confetti.
BOTTOM: On the LEFT a broad red and black vertical striped flag with crimson smoke, on the RIGHT a broad royal blue and black vertical striped flag with saturated electric blue smoke. Intense Italian night derby with stadium roof girders and tiny bright glowing embers.

`classico-do-povo.webp`, `london-derby.webp`, `revierderby.webp`

TOP: On the LEFT, vivid red and black horizontally striped flag against hot scarlet flare smoke, on the RIGHT a white flag with black horizontal stripes in silver and charcoal smoke. Tropical Brazilian night under imposing concrete stadium roof, white confetti drifting.
MIDDLE: On the LEFT a scarlet red flag edged with a wide white border, crimson smoke, on the RIGHT a vibrant rich royal blue flag with very thin white edging, brilliant azure light and blue smoke. Modern English football stadium with huge floodlights and rain glinting at the edges.
BOTTOM: On the LEFT a brilliant golden yellow flag with a broad black diagonal stripe, vivid golden smoke and embers, on the RIGHT saturated cobalt blue flag with two neat white stripes, bright deep blue smoke. Dramatic German derby with sweeping stadium rafters and thousands of tiny fan flags.

`derby-paulista.webp`, `grenal.webp`, `classico-dos-milhoes.webp`

TOP: On the LEFT an emerald forest green flag with a thin white stripe flying in bright green flare smoke. On the RIGHT a large black flag with two wide diagonal white stripes backlit by brilliant silver floodlights and charcoal and white smoke. Modern Brazilian night stadium, bright light flecks and green paper streamers.
MIDDLE: On the LEFT a sky blue, thin white, and black vertical striped flag flying against electric sky blue flare smoke. On the RIGHT a giant red flag with white stripe at the edge and bright red smoke. Under giant towers of floodlights, little red sparks and rain.
BOTTOM: On the LEFT a red and black horizontally striped flag with bright scarlet smoke, on the RIGHT a deep black flag with a single broad diagonal white sash against glowing white and silver smoke. Classic tropical Rio night in a heaving bowl stadium, sharp white confetti in the sky.

</details>

## Manchester United relegation poll

The two cards use the upper and lower halves of one original stadium diptych, generated with the built-in image generator. Both halves are 1120 × 560 WebPs. The Yes and No labels, totals, vote controls and animations are separate from the artwork.

<details>
<summary>Prompt for <code>public/battles/united-down.webp</code> and <code>public/battles/united-up.webp</code></summary>

Use case: stylized-concept
Create two coordinated edge-to-edge landscape sports poster background plates as a perfect vertical diptych, one above the other. Canvas square. Each half is a 2:1 wide banner. Exact horizontal cut at 50% height, absolutely NO padding or border. Two variations on the same dramatic football night. NO WORDS, letters, logos, numbers, labels, or typography anywhere. No players.
Each banner is a stunning ultra-realistic premium European football sports broadcast 3D render. View from the grass at night in a packed English football stadium. Dramatic curved stands, white stadium floodlights, volumetric light in the mist, photoreal wet turf foreground, dynamic cinematic contrast. A gorgeous sculptural pair of thick stacked chevrons is the ONE focal point of each shot. They float above the pitch ON THE RIGHT (center at x=73% of width), seen quite frontally in slight 3D perspective. Monumental, bold, chunky, sleek, reflective, beveled like illuminated metallic red / green tinted glass, bright glowing edges catching white rim light, slight scratches, extraordinary detail. Each pair together fills about 32% width and 64% height of its banner. Balanced composition, visual energy focused on right half, leaving the left 40% of EACH scene dark and less busy for text I will add later, but still with visible atmospheric stadium detail.
TOP BANNER: A pair of vivid bright scarlet red DOWNWARD pointing chevrons (two wide stacked V shapes, both tips point straight DOWN) plunging into dark turf making an impact, glowing hot red sparks, a small violent burst of shattered turf and black dirt radiating out beneath them. Vertical rainfall, crimson flare smoke, dark blood-red near-black sky. Crushing defeat.
BOTTOM BANNER: In same stadium the same thickness and scale but in luminous mint emerald green, TWO UPWARD pointing chevrons (two wide stacked inverted V shapes, both tips point straight UP), rocketing up out of a burst of bright emerald light from the pitch. Streaks of turquoise light rising and gorgeous tiny pieces of celebratory gold and mint confetti sparkling in beams of light. Joyous triumph. Deep near-black evergreen sky.
Matched pair of sports artworks. No text. No vertical division, no frames, flat artwork edge to edge.

</details>

## Player legends

The Players lineup includes Brazil, Germany and Spain. Each poster is original
screen-print style artwork generated in wide and phone compositions. It uses
rear views, abstract stadium lighting and plain unbranded shirts. The question,
names and results are live text. The same wide artwork appears on Home, in
other matchups and in downloadable result cards.

| Category | Players | Shirt detail | Artwork |
| --- | --- | --- | --- |
| Brazil | Ronaldinho vs Ronaldo | 10 and 9 | [Wide](../public/battles/brazil-legends.webp) · [Phone](../public/battles/brazil-legends-mobile.webp) |
| Germany | Beckenbauer vs Matthäus | Captaincy years 1974 and 1990 | [Wide](../public/battles/germany-legends.webp) · [Phone](../public/battles/germany-legends-mobile.webp) |
| Spain | Xavi vs Iniesta | [National team numbers 8 and 6](https://www.rsssf.org/tables/2010full.html) | [Wide](../public/battles/spain-legends.webp) · [Phone](../public/battles/spain-legends-mobile.webp) |

### Earlier Brazil shirt concept

The [wide artwork](../public/battles/ronaldinho-vs-ronaldo.webp) frames the question
between the shirts. The [phone artwork](../public/battles/ronaldinho-vs-ronaldo-mobile.webp)
leaves space overhead. The site renders the names, question, category and vote
controls separately. Both WebP assets came from the built-in image generator.

<details>
<summary>Wide artwork prompt</summary>

Design a breathtaking, completely ORIGINAL professional football voting campaign key visual. Ultra wide cinematic landscape panorama aspect ratio 2.3:1, full bleed edge to edge. Exactly TWO freestanding empty soccer jerseys from the BACK, floating midair, fabric caught in a gust of wind like rival heroes facing off. No people, no mannequins, no skin, no hangers. The two shirts are the STARS, equal and huge, a tactile, photoreal 3D product photography render with exquisite fabric seams, knit microtexture, high contrast rim light, golden light catching rippling folds, deep shadows, dynamic. Left shirt centered at x=19 percent of canvas, slightly tilted counterclockwise, right shirt centered at x=81 percent tilted clockwise. Each jersey spans roughly 37 percent of canvas width from sleeve to sleeve, with sleeve tips going just off the outer frame. Top collar around 14% down, the lower fabric trails off bottom. Huge numbers centered at y=47 percent, both FULLY visible and clearly legible. LEFT shirt saturated sunlit canary yellow with a forest green ribbed crew collar, dark emerald sleeve edge, subtle custom tonal abstract sun ray jacquard. On its back the only mark is the huge bold dark green number “10” in a clean generic geometric heavy sans serif with fine inset gold keyline. RIGHT shirt rich electric deep cobalt BLUE, with subtle original flowing wave jacquard woven in, sunny yellow ribbed crewneck and sleeve trims, on the back the only mark is the giant bold golden yellow number “9” with fine inset keyline, same number type. No names, no team marks, no manufacturer's marks, no crest, no logos, no words, only the two numbers. Completely fictional original shirt designs, no replicas. Behind them is an exquisitely crafted mixed-media football screenprint poster, moody luminous green and amber stadium floodlights, night terraces in subtle deep emerald darkness. On outer LEFT vivid yellow and emerald green expressive dry ink brush slashes, ripped paper, halftone dots, and subtle tropical foliage motifs. On outer RIGHT cobalt blue and gold paint slashes, subtle curved wave print texture. Sprinkles of suspended yellow rectangular paper confetti and gold dust glint in the light. Let the action explode from the shirts outwards to the edges. Keep the central THIRD of canvas completely open very dark green-black, faintly textured negative space from top to bottom, for headline added later. Tasteful, authentic, electric Brazilian football energy, editorial finish. No vertical divider, no VS or text overlay, no banner, no words, no watermark, no badge or insignia, no flags, absolutely no other figures or objects.

</details>

<details>
<summary>Phone artwork prompt using the wide image as a reference</summary>

Make a vertical 4:5 portrait mobile layout of this exact artwork, preserve these same two fictional empty jerseys, same colors, same numbers and fabric, style, brush strokes, confetti and rich stadium lighting. Recompose the two shirts side by side, now much closer together in the MIDDLE third of the vertical poster, large and equal in size, left yellow shirt with green “10” centered x=23% and right blue shirt with yellow “9” centered x=77%. Top of both collars at 32% down the frame, large numbers centered at 52% down, lower shirt fabric flows to 74% down. Outer sleeves are allowed to extend past outer edges, but both numbers are completely visible. Leave TOP 30 percent of frame dark green-black empty stadium sky negative space for a headline added later and bottom 20% dark emerald stadium background, just subtle texture, stadium lights and small confetti on edges. Dynamic diagonal energy. No humans or body parts, no team marks, no logos, no flags, no words, no writing, no VS graphic, only the two jersey numbers 10 and 9.

</details>

### Earlier Germany medal concept

The original concept used medals. The live matchup at
`/en/head-to-head#beckenbauer-vs-matthaus` now uses the rear-view poster above.

The [wide](../public/battles/beckenbauer-vs-matthaus.webp) and
[mobile](../public/battles/beckenbauer-vs-matthaus-mobile.webp) designs use
original commemorative medals made with the built-in image generator.
The dates refer to the World Cups in which [Franz Beckenbauer](https://inside.fifa.com/en/news/der-kaiser-turns-75)
and [Lothar Matthäus](https://www.fifa.com/en/tournaments/mens/worldcup/articles/lothar-matthaus-interview-west-germany-italia-1990)
captained the winning team. The figures are anonymous footballers.

<details>
<summary>Wide artwork prompt</summary>

Original premium art-directed German football history campaign. One panoramic, ultra wide 2.3:1 landscape full bleed sports editorial poster backdrop. Exactly TWO enormous, separate gleaming gold football commemorative medals floating in the outer thirds, jet black background with German black-red-gold energy. Leave the MIDDLE THIRD completely clear and dark matte ink black, very subtle black-on-black grain, from top to bottom, for headline to be added later.

COMPOSITION: The LEFT medal centered at x=19% y=41% of the whole frame. RIGHT medal centered at x=81% y=41%. Medals each ONLY 55% of the full image HEIGHT in diameter (about a quarter of the image width), fully inside frame. Match sizes. They are near frontal with subtly opposing perspective, slightly tilted towards one another. Show their edges, warm rim light on the metal, extraordinary tactile detail in the minting. Each is suspended by a flowing wide silk woven medal ribbon of black, crimson red and golden yellow stripes flowing diagonally up and off its own outer corner. Dark evocative packed football stadium at night with hazy warm white floodlights at the far left and right, a blast of distressed gold dry-brush paint and smoky warm ochre behind the left medal, scarlet-red ink dry-brush paint behind the right medal, tiny flying flecks of gold foil confetti, fine halftone texture, black shadows. Distinctively German football energy. Bottom quarter of the composition fades towards deep black shadow for later typography.

MEDALS: exquisite, richly textured, dimensional high relief antique gold metal with bright polished highlights against dark recessed patina. Delicate laurel branches on each side of the inner rim plus milled edge. Each carries a DIFFERENT sculptural bas-relief of an anonymous soccer athlete in action as an allegorical athletic figure, head to toe, carved gold on gold, every part of the same solid metal. On LEFT a vintage 1970s soccer sweeper in a graceful upright passing stance, in plain short sleeved shirt and shorts, one foot extended forward passing a small football towards the RIGHT. On RIGHT a midfield dynamo in a dynamic forward sprint with powerful shooting stride playing a small football towards the LEFT in a short sleeved shirt and shorts. A large crisply embossed year across the lower face of each medal BELOW the athlete's feet, integrated into the metal. The only text on the LEFT medal reads precisely “1974”. The only text on the RIGHT medal reads precisely “1990”. Beautifully balanced engraving, years easily readable, bold classic block numerals. Everything in relief stays INSIDE its circular coin. No portrait faces or identifiable people, generic original sculptures, no brands, no logos, no badges, no stars, no other letters or text, no jersey numbers, no VS, no interface elements, no trophies. Sophisticated, cinematic, graphic, high contrast realistic macro product photography meets iconic retro European sports campaign design.

</details>

<details>
<summary>Mobile artwork prompt using the wide image as a reference</summary>

Produce one tall 4:5 portrait, mobile layout of this exact original German football campaign image. Preserve the same two golden sculptural medals and action poses, scale of figures, laurels and clear deeply embossed dates “1974” on the LEFT and “1990” on the RIGHT, the same night stadium, golden and crimson ink textures on the sides, rim lighting, same woven black red gold ribbons, realistic photography quality. Reposition the two medals to be side by side at the SAME level across the middle of the portrait. Both perfectly round, equal size and fully in frame. Each medal diameter should be 39% of the image width, leaving a small gap in the middle for a VS to be added later. Center LEFT medal x=23% across, y=52% down, RIGHT medal x=77% y=52%. Both upper medal edges at 36% down from the top, bottom edges at 68%. Ribbons sweep in diagonally from far outer edges halfway up, framing the two outer sides, AWAY from the central top. The top 30 percent must be OPEN very dark charcoal negative space with a subtle warm texture to overlay a title later. Lower 25 percent also open very dark, just a few tiny flying gold foil confetti pieces, fading into soft black. Keep the paint energy behind the medals and around the edges. Absolutely no extra text or numerals besides 1974 and 1990. No logos or UI, no VS.

</details>

## Competition simulators

The header identifies the competition, season and current progress. Keep the photo decorative and allow it to scroll away. The tab row stays within reach below the site header. On phones the simulation controls sit above the bottom navigation.

- **Leagues** pair the standings and matchday editor on desktop. On phones, switch between Table and Matches without losing scores. Up and down arrows show position changes against real results. Select a club's chevron on a narrow screen to see its full record.
- **Knockout cups** show the draw and stage order before the scorecards. Use the round markers to revisit results, filter undecided ties or follow the winning path through the final. A new draw and undo remain available.
- **Continental tournaments** start with a table or groups. The stage selector links these to the knockout rounds. A visit to a later stage can show a provisional draw. Finish the opening stage to confirm the teams in your simulation. The final view includes an overview of recent rounds and the score editor for the selected round.
- **Motion** helps locate changed results, rank movements and completed rounds. Respect reduced motion. Navigating stages pans the stage selector within its own row so the document keeps its position.

The two decorative banners are WebP files encoded at 1,400 × 467 pixels from original artwork created with the built-in image generator.

<details>
<summary>League banner prompt for <code>public/league-banner.webp</code></summary>

Ultra-wide 3:1 horizontal panoramic sports campaign photograph collage, for a premium football website banner, no writing or type. Two anonymous adult male soccer players sprinting in a fierce physical duel shoulder to shoulder, one a Black professional athlete with close-cropped curls in a bright white football jersey in front on the left, the other a white opponent with dark cropped hair wearing black on the right. Fierce concentration, looking down to the left. Strong forward leaning dynamic bodies moving left. Focus closely on their faces, shoulders, and upper torso. BOTH faces and shoulders fit comfortably at the center of the image, in the MIDDLE THIRD of the frame. Leave a gap of dark backdrop above their heads. Cut off their bodies at chest height at the bottom. No ball. Raw photorealistic editorial BLACK AND WHITE sports photography with dramatic stadium rim light, sharp highlights, sweaty skin and fluttering fabric details. Behind them a SINGLE explosive electric lime #c0fa4d wide diagonal paint brush stroke slashes from bottom left to top right with halftone and dry ink splatter, limited to center 60 percent of image. Grungy monochrome dark stadium and stands, with faint lights and atmosphere behind the players, fading into BLACK ON BOTH SIDES. No other colors. No branding, team logos, readable text, letters, numbers or watermarks, no interface elements, no border. Bold impactful, hyper realistic, athletic, cinematic. Finish the image like a sophisticated sports poster.

</details>

<details>
<summary>Cup banner prompt for <code>public/cup-banner.webp</code></summary>

A very wide 3:1 panoramic photographic collage, premium European football cup competition campaign key art with no text. A single large original polished silver football trophy with high sweeping curved handles to each side, turned slightly diagonally, bursting up into the air, fluttering long black and white ribbons, dramatic glints and detailed metallic reflections, a handful of white and neon lime rectangular confetti pieces flying in space all around it. Photorealistic. Entire top lip and handles of cup with some air above visible within the frame, lower stem cropped by bottom. Cup concentrated at center 30 percent of image. One explosive fluorescent electric lime #c0fa4d diagonal dry brush stroke and halftone ink splatters coming from bottom left to top right BEHIND the trophy. Monochrome deep black football stadium at night, faint stadium lights, soft atmospheric haze. Stadium fades to plain black on both left and right edges. Black and white photograph with only the bright lime paint slash and confetti in color. Rich high contrast and sophisticated graphic design, striking stadium backlighting. No people, no type, no engraving, no words, no logos, no numbers, no watermarks, no border, no UI. Premium athletic campaign editorial photography.

</details>

<details>
<summary>Clubs street posters for <code>public/battles/terraces/</code></summary>

The built-in image generator made five square sheets. The first sheet set the style for the remaining four. Each row provides a 1252 × 626 WebP and a 600 × 300 thumbnail with the `-small` suffix. The app adds the existing local crests, localized type, VS brush mark and live results separately.

**Shared prompt**

Create ONE SQUARE artwork sheet made of TWO DIFFERENT wide rectangular, edge-to-edge football derby poster background artworks stacked vertically. Each artwork is exactly 2:1 ratio occupying exactly half the square. Perfect hard cut at middle, NO dividers or margins. Every panorama has TWO cities FACING OFF side-by-side, split down the middle by a SINGLE narrow organic jagged vertical white paper rip from sky to bottom between left and right. 50/50 symmetric. No typography of any kind. Absolutely no text, no logos, no icons, no watermarks, no football players, no player portraits. Pure epic tactile artwork for contemporary high-end football streetwear print campaign.
Style bible for BOTH panoramas: explosive analogue punk football fanzine PHOTOGRAPHIC COLLAGE. Screenprinted on layers of slightly battered street posters, vivid punchy chromatic duotone inks, big grainy photocopier halftone dots, distressed ink scratches, crinkled paper, ripped edges, spectacular cut-and-paste skyline landmarks framed in flare smoke and atmospheric clouds. Authentic, gritty, cinematic contrast. Sophisticated real editorial photography transformed into a Warhol / punk gig poster. NOT cartoon, NOT clean vector, NOT graffiti lettering. In each panorama the sides are color-coded right up to the center seam. Recognizable beautifully detailed iconic landmark architecture at the outer edges, huge and heroic, reaching up to the 12% line from the top. Powerful mass of distant joyous football supporters on the terraces fills the bottom 35%, hundreds of tiny cheering silhouettes with upraised arms, one or two large cloth supporter flags on poles waving toward center from each outer edge above them, printed with stripes only. Little flares lighting the billowing smoke. No giant foreground humans. Silhouettes dark near bottom. Leave some quieter pigmented sky and smoke with halftone texture for future badge overlays at left center and right center. Take colors to every edge. No frames. Do NOT include badges or lettering.

**Directions for each pair**

**el-clasico / north-west-derby**

TOP panorama only – Spanish rivals. LEFT of white rip: MADRID in warm ivory paper sky, intense purple-violet shadows, black, grand ornate Madrid Metropolis building cupola with its winged statue, white flags with purple stripes. RIGHT of rip: BARCELONA, rich ultramarine blue and punchy carmine red sky, big towering Sagrada Familia spires, red and blue striped flags.

BOTTOM panorama only – English rivals. LEFT: MANCHESTER in vivid scarlet red and rich black, industrial redbrick mill towers chimneys, old stadium floodlight mast, waving bold red flags edged with black. RIGHT: LIVERPOOL in luminous turquoise sea-green cyan ink and jet-black dramatic shadows, iconic Royal Liver Building clock tower with Liver bird on top, teal sky, vivid red flags against teal.

**superclasico / milan-derby**

TOP panorama only – BUENOS AIRES, Argentina. LEFT Boca Juniors: vivid warm golden yellow sky & rich royal blue ink, vertical hemmed exterior of a high blue & yellow La Bombonera stadium with light towers over the multicoloured tin tenements of La Boca. Big waving deep blue flag with one thick golden yellow horizontal band through the middle. RIGHT River Plate: Ivory and bright red sky, dark ink, majestic concrete curved oval Monumental football stadium under floodlights and the Buenos Aires obelisk, white waving flags with a single red diagonal stripe.
BOTTOM panorama only – MILAN, Italy. LEFT AC Milan: brilliant vermilion red and coal-black sky, magnificent detailed spiky gothic Duomo di Milano cathedral, waving red and black striped flags. RIGHT Inter: bright cobalt blue and black sky with giant iconic cylindrical spiral towers and black roof girders of San Siro stadium, waving electric blue and black striped flags.

**classico-do-povo / london-derby**

TOP panorama only – Brazilian rivals. LEFT Flamengo: Rio de Janeiro scenic Sugarloaf Mountain skyline from the bay, cable cars dramatically silhouetted and tropical hills, vivid scarlet sky, black ink, fluttering red and black horizontally striped flags. RIGHT Corinthians: São Paulo skyline of high rises dominated by the very distinctive curving Copan building, warm parchment white and black ink with smoky silver highlights. Fluttering black and white striped flags.
BOTTOM panorama only – LONDON, England. LEFT Arsenal: blood-red sky with highbury art deco east stand facade, cannon-free white trim, white and bright red flags. RIGHT Chelsea: Electric royal blue sky, gorgeous detailed Big Ben clock tower, Houses of Parliament and Thames, blue and white flags. No text on buildings or flags.

**revierderby / derby-paulista**

TOP panorama only – German Ruhr derby. LEFT Dortmund: punchy golden yellow sky with dramatic black silhouettes of heavy industrial mine shaft headframe tower and huge angular leaning yellow steel stadium pylons, waving yellow and black striped flags. RIGHT Schalke: electric royal blue sky, black ink, headframes of Gelsenkirchen coal mine with spoked winding wheels high up, old industrial chimneys and bright white stadium beams, waving royal blue and white striped flags.
BOTTOM panorama only – São Paulo, Brazil. LEFT Palmeiras: vibrant emerald green and dark green ink, iconic curved metallic exterior of Allianz Parque stadium under tall palms, waving green & white flags. RIGHT Corinthians: Parchment ivory sky & black ink, Octavio Frias de Oliveira bridge with its iconic X tower & sweeping cables amid a dense urban skyline of São Paulo, waving black & white striped flags.

**grenal / classico-dos-milhoes**

TOP panorama only – Porto Alegre Brazil. LEFT Grêmio: brilliant sky blue and black sky, domed roof of Arena do Grêmio football stadium, waterfront factories, waving sky blue black and white striped flags. RIGHT Internacional: vivid scarlet sky, huge recognizable Beira Rio stadium with its beautiful white sail-like curved fins, waving red and white striped flags.

BOTTOM panorama only – Rio de Janeiro Brazil. LEFT Flamengo: very vivid red and black sky. Iconic Maracanã stadium's exterior surrounded by tropical palms and steep misty mountain peaks in the distance. Giant waving flags with horizontal red and black stripes. RIGHT Vasco: classic pulp paper ivory sky and black ink, Sugarloaf mountain rising dramatically from a picturesque bay lined with sailboats and cityscape, cable car silhouetted, waving black flags with one white diagonal stripe; no logos.

</details>
