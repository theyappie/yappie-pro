# The Yappie Pro design spec

One set of rules for every page of the site and the admin dashboard. Apple's Human Interface Guidelines (HIG) are the base. Where the HIG has no web rule, the spec takes one rule from one other system and uses it alone, so no two scales are mixed. Usability and accessibility win every tie.

The values live as CSS custom properties in `:root` (index.html, about.html, tools/admin/src/app/app.css). Use a token, never a raw number. Where a number has to be written out (a media query cannot read a custom property), it must be one of the values below.

## 1. Spacing: one 4-pixel scale

Base unit 4 px (Fluent 2). Steps are the values that Atlassian's 8-pixel scale and IBM Carbon's spacing scale share, so the rhythm is in 8s with 4 and 12 for tight spots. Fluent's extra 6, 10, 14, 20 and 28 px steps are not used.

| Token | px | Use |
|---|---|---|
| `--s0h` | 2 | hairline offsets only (focus ring offset, optical nudges) |
| `--s1` | 4 | icon to text, inside small badges |
| `--s2` | 8 | between related controls, label to field |
| `--s3` | 12 | inside controls, between list meta items |
| `--s4` | 16 | page side margin on phones, card and pane padding |
| `--s5` | 24 | between groups; page side margin from 840 px |
| `--s6` | 32 | between sections |
| `--s7` | 40 | between major sections |
| `--s8` | 48 | top of page to first section on large windows |
| `--s9` | 64 | rare: empty states, page ends |
| `--s10` | 80 | rare: largest layout gaps |

Rules:
- Small spacing (4–8) goes within a component, medium spacing (12–24) between components, and large spacing (32 and up) between sections (Atlassian's three ranges).
- Related things sit closer than unrelated things (HIG: group related items; Atlassian: proximity).
- Space around controls matters as much as their size: about 12 px around controls with a border or background, 24 px around ones without (HIG Accessibility).
- Positions such as `top`, `left` and `inset` that align an icon inside its box are geometry, not spacing, and may use other values.

## 2. Type: the HIG text styles

The fonts stay Tablet Gothic (sans, everything) and Corsario (serif: page and section titles, and the text of The Yappie's own stories in the site's reader, which keeps the look of theyappie.com). The HIG asks for as few typefaces as possible, and two is the limit.

The sizes are the HIG's iOS and iPadOS Dynamic Type styles at the default "Large" setting, written in `rem`. Text therefore grows with the reader's browser text-size setting, the web's equivalent of Dynamic Type.

| Token | px | HIG style | Use |
|---|---|---|---|
| `--t-l` | 34 | Large Title | the one title on About and the reader |
| `--t-1` | 28 | Title 1 | page titles (`--t-2` on phones) |
| `--t-2` | 22 | Title 2 | section titles (Dashboard sections) |
| `--t-3` | 20 | Title 3 | panel titles, lead headlines |
| `--t-b` | 17 | Body / Headline | headlines in lists, reading text |
| `--t-c` | 16 | Callout | form fields (16 keeps phones from zooming), secondary headlines |
| `--t-s` | 15 | Subhead | interface text (the page default), filters |
| `--t-f` | 13 | Footnote | meta lines (source, time, topic), compact buttons |
| `--t-x1` | 12 | Caption 1 | badges, column labels |
| `--t-x2` | 11 | Caption 2 | the smallest text allowed (HIG minimum 11) |

Rules:
- Nothing is smaller than 11 px (HIG minimum).
- Only Regular 400, Semibold 600 and Bold 700 are used. There are no light weights (HIG), and Bold is for titles and headlines.
- Line height is 1 for single-line controls, 1.2 for titles, 1.35 for interface text (close to the HIG's leading for those styles) and 1.5 for paragraphs you read (Carbon's long-form body).
- Reading text stays under about 75 characters a line (`max-width` about 680 px at 17 px).
- Contrast is at least 4.5:1 for text up to 17 px and 3:1 for 18 px and larger or bold text, in light and dark (HIG and WCAG AA).
- Use sentence case and no spaced capitals.

## 3. Shape

- One corner radius, `--r` = 4 px, for every box, button, field and badge (Fluent's default).
- Round only for things that are round by nature: dots and the theme switch.
- Borders are 1 px, `--ln`, and selection and focus use 2 px (Atlassian).
- There are no shadows on surfaces, except menus and sheets that float above the page.

## 4. Breakpoints and grid (Material 3)

| Breakpoint | Width | Columns | Side margin | Site layout |
|---|---|---|---|---|
| compact | below 600 | 4 | 16 | one pane, filters in a bar, story opens in a sheet |
| medium | 600–839 | 8 | 16 | one pane |
| expanded | 840–1199 | 12 | 24 | one pane, wider rows, menu on its own line |
| large | 1200–1599 | 12 | 24 | three panes: filters, list, story; header on one line |
| extra-large | 1600 and up | 12 | 24 | three panes, content width capped |

- Only these widths appear in media queries: 599/600, 839/840, 1199/1200 and 1599/1600.
- A 12-column grid is used from 840 px (Fluent recommends 12, and Material uses 4/8/12). Ant Design's 24 columns are 12 pairs, so a 24-column dashboard layout fits this grid unchanged. The Dashboard splits 7 to 5.
- The gutter between columns and panes is 24 px (Material's pane spacer) from 840 px, and 16 px below.
- Ant Design caps a row at four boxes, and so does this site.

## 5. Controls and touch (HIG)

- Every control has a hit area of at least 44 × 44 px on touch screens (`pointer: coarse`) and at least 32 px tall with a mouse. The HIG minimum is 28.
- Visible size can be smaller than the hit area, for example a star icon in a 44 px box.
- Links inside a line of text are exempt from the size rule (WCAG 2.5.8), but they keep 24 px between lines.
- Keyboard focus always shows: a 2 px `--ac` ring with a 2 px offset.
- Every action works without a gesture and without hover.
- Text grows to 200 % without losing content (HIG), and pages reflow without sideways scrolling up to 400 % zoom (Fluent).

## 6. Motion and colour

- When the reader asks for reduced motion, nothing slides or zooms: only fades remain (HIG).
- Colour never carries meaning alone; a word or shape goes with it (HIG).
- Every page is checked in light and dark.

## 7. Names for the parts of the site

Common design words, matched to the site's own parts, so a request can name what it means ("line-clamp the Issues headlines to 1 line"). Class names are in `index.html`.

| Word | On the site | In the code |
|---|---|---|
| Sticky header | The dark top bar with the tabs and search | `.bar`, `.tabs` |
| Sticky toolbar | The bar above a list (title, Filters, sort) | `.fbar` |
| Command palette | The search box; Ctrl+K, Cmd+K or "/" opens it | `.cmd` |
| Three panes | Filters, the list, the open story, from 1200 px | `.g`, `.vside`, `#dtlw` |
| Full-screen detail | The open story on a phone, with its own back button | `.msheet .side` |
| Filter chip | An active filter above the list, with × to remove it | `.chp` |
| Tag | A topic under a row; selecting it filters by that topic | `.tg` |
| Badge (label) | The coloured kind word on a row, such as RESEARCH | `.kp.k-*` |
| Back link | "All issues" above an open issue | `.hback` |
| Line clamp | Headlines cut to 2 lines on the Issues page | `-webkit-line-clamp` |
| Hairline | Every divider and border: 1 px in `--ln` | `--ln` |
| Balanced text | Headings wrap to even lines; paragraphs avoid a lone last word | `text-wrap:balance`, `pretty` |
| Skeleton | Grey shapes while stories load | `.skel` |
| Empty state | The sentence shown when a list has nothing, saying what will appear | `.empty` |
| Toast | The short "Saved" message that goes away by itself | `#toast` |
| Focus ring | The outline on the element the keyboard is on | `:focus-visible` |

Words this site does not use, because they read as decoration on a news index: bento grid, mesh gradient, grain, backdrop blur (frosted glass), eyebrow labels above titles, marquee, parallax, scroll reveal, stagger.

## Sources

- Apple HIG: [Layout](https://developer.apple.com/design/human-interface-guidelines/layout), [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)
- Fluent 2: [Layout](https://fluent2.microsoft.design/layout), [Shapes](https://fluent2.microsoft.design/shapes), [Accessibility](https://fluent2.microsoft.design/accessibility)
- Atlassian: [Spacing](https://atlassian.design/foundations/spacing)
- IBM Carbon: [Spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview), [2x Grid](https://carbondesignsystem.com/elements/2x-grid/overview/), [Typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/type-sets)
- Material 3: [Breakpoints](https://m3.material.io/foundations/layout/breakpoints/overview), [Expanded](https://m3.material.io/foundations/layout/breakpoints/expanded)
- Ant Design: [Grid](https://ant.design/components/grid/)
