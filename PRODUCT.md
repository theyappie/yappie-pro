# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
AAPI community members in the United States who want to keep up with the news and policy that affects them. (Confirmed by the owner, 26 Dec 2026.) The site's tabs also serve people who follow bills, comment deadlines and advocacy statements, but they are not the primary audience.

## Product Purpose
The Yappie Pro is a free news and policy portal for Asian American, Native Hawaiian and Pacific Islander (AAPI) communities in the United States, run as a project of The Yappie (theyappie.com). It brings news, a policy tracker, advocacy statements, research and a calendar together so readers can follow what affects AAPI communities without checking dozens of sites. Success means a reader can see what matters today in one visit.

## Positioning
Everything AAPI in one place: news from AAPI and mainstream outlets, federal and state policy, statements from advocacy groups, research and dates, collected about every 10 minutes from more than 200 sources and sorted by topic, community and state. (Confirmed by the owner.)

## Operating Context
Readers arrive on phones and desktops, often from a shared link to a tab or a filtered view (addresses keep their filters). Stories open at the outlet that published them; The Yappie's own stories open in the site's reader. The site has a Dashboard, News, Policy, Advocacy, Research, Issues, Calendar, Organizations and Saved tabs, and an About page. The owner manages stories, names and settings in a private admin dashboard.

## Capabilities and Constraints
- The site must stay free and fully automated, within free hosting limits (GitHub Pages, GitHub Actions, a free Cloudflare Worker for the admin).
- It is a single-page site in `index.html`, published as 13 page copies by `scripts/pages.sh`; inline scripts are allowed only by hash (the page's security policy).
- Stories are collected, de-duplicated and tagged automatically by fixed rules; no editor reviews each story first. Featured and Breaking marks are chosen by The Yappie.
- No ads, no accounts, no tracking; saved stories stay in the reader's browser.
- Use the word "AAPI", never "AANHPI".
- Visual rules live in `DESIGN.md` (spacing scale, type styles, breakpoints, touch targets), guarded by `tests/design_test.mjs`.

## Brand Commitments
- Name: The Yappie Pro, a project of The Yappie. Wordmark: "the yappie PRO" (white on the navy bar).
- Fonts: Tablet Gothic (everything) and Corsario (page and section titles), from Adobe Fonts.
- Accent blue `#0a67f1`; navy bar `#111525`; light and dark themes.

## Evidence on Hand
- Real, live content: collected stories (`data/`), The Yappie's articles with bylines (`data/articles/`), 72 organizations (`orgs.json`), issues (`hubs.json`), calendar events and voting dates.
- No testimonials, reader numbers or analytics exist (the site has no tracking). Do not invent any.
- The About page lacks the names of the people who run the site, a mission statement and a corrections email; these are waiting on the owner. Do not invent them.

## Product Principles
1. One place for everything AAPI: a reader should not need another site to know what matters today.
2. Point to the source: every story links to the outlet that published it.
3. Honest automation: say plainly what is sorted by rules and what people chose.
4. Free and private for everyone: no ads, no accounts, no tracking.

## Accessibility & Inclusion
WCAG 2.2 AA in light and dark (checked with axe), 44 px touch targets, text that scales to 200 %, reduced motion respected, and plain language (see DESIGN.md).
