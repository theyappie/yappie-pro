"use strict";
const CORE = (() => {
{{CORE}}
return { normalizeState, applyEdits, placeOf, sanitizeHtml, withCustom, newsKindKeys, kindState, nameKey, breakingOn, breakingEnd, cleanWords, cleanEvent, cleanFeed, EVENT_KINDS, BREAKING_LABELS, BREAKING_HOURS, MAX_EXTRA_TOPICS, LIMITS, renameShown, renamedTo, ORG_SCOPES, cleanOrg, orgNow, feedKey };
})();
(() => {
const CFG = JSON.parse(document.getElementById("cfg").textContent), NONCE = document.getElementById("cfg").nonce || "";
const CSRF = document.querySelector('meta[name="csrf"]').content;
const $ = (s, r = document) => r.querySelector(s);

