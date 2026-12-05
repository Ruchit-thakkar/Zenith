Product Requirements Document (PRD): Zenith

Document Version: 1.1
Product Type: Progressive Web App (PWA), personal web-app launcher
Tech Stack: Next.js (App Router), TypeScript, Tailwind CSS, localStorage (settings and small data) and IndexedDB (app records and icon cache), Web Authentication API (WebAuthn), Service Worker via Serwist (@serwist/next)
Target Platforms: Mobile browsers and installed PWAs (iOS 16.4+, Android Chrome), desktop Chrome, Edge, Safari, and Firefox

1. Overview & Goals
1.1 Vision

Zenith is a minimalist, futuristic PWA that gives people a fast, clutter-free home screen for the web apps and links they use most. It favors visual calm, quick access, and optional local privacy locks.

1.2 Goals
Launch any saved web app in one tap or click.
Make the launcher usable offline after the first visit.
Keep all user data on the device, with no account or server required.
Work well on phones with a virtual keyboard and on widescreen desktops.
1.3 Non-Goals (v1)
User accounts, cloud sync, or multi-device sync. Export and import cover manual backup.
Analytics or usage tracking of any kind.
Embedding apps inside Zenith. Apps open in a new tab or standalone window.
Native iOS or Android builds.
1.4 Target Users
Power user: Has 20 to 60 web tools (dashboards, chat apps, PWAs) and wants them in one place.
Privacy-conscious user: Wants a lock on the launcher and no third-party tracking.
2. Branding & Visual Design System
2.1 Brand Identity
App Name: Zenith
Logo: A sculpted, metallic capital "Z" set within the glowing accretion ring of a black hole. The final logo asset is delivered in SVG (for the header) and PNG (for icons).
Iconography: Clean, monochrome vector icons only. No emoji anywhere in the UI, including empty states and error messages.
Typography: One sans-serif family (for example, Inter or Geist) with a clear scale: 12, 14, 16, 20, 28 px. Use weights 400 and 600 only.
2.2 Color Tokens

Zenith uses a monochrome base with mustard-yellow accents. Dark mode is the default. Light mode inverts the base.

UI Token	Dark (Default)	Light	Usage
Background	#0A0A0A	#FFFFFF	Main canvas
Surface	#141414	#F5F5F5	Tiles, modals, sheets, menus
Border	#262626	#E5E5E5	Dividers, tile outlines
Text Primary	#FFFFFF	#0A0A0A	Headings, app names, active labels
Text Secondary	#737373	#737373	Placeholders, inactive icons, helper text
Accent	#E1AD01	#C69214	Active tab, focus ring, primary buttons, logo glow
Accent Text	#0A0A0A	#FFFFFF	Text placed on accent-colored buttons
Danger	#F87171	#DC2626	Delete actions and destructive confirmations

Accessibility: All text must meet WCAG 2.1 AA contrast (4.5:1 for body text, 3:1 for large text and UI components). The light-mode accent #C69214 on white is below 4.5:1 for small text, so use it only for non-text indicators, or switch to a darker gold for text labels in light mode.

2.3 Theme Behavior
The theme follows the system preference on first load, then the user's manual choice is saved.
Theme switching is instant, with no page reload.
A <meta name="theme-color"> tag updates to match the current background.
3. Layout & Navigation
3.1 Header (Persistent)
Left: Zenith logo mark and "Zenith" wordmark.
Right: Theme toggle (sun/moon glyph) and Add App button (+).
Height: 56 px on mobile, 64 px on desktop.
The header is hidden while the lock screen is showing.
3.2 Navigation
Viewport	Layout
< 768px	Fixed bottom tab bar with 3 tabs: Home, Search, Settings.
>= 768px	Left sidebar with the same 3 items, plus the header.
The active tab shows the accent color and a filled icon. Inactive tabs use the secondary text color.
Tab bar height: 64 px plus env(safe-area-inset-bottom).
Navigation uses URL routes (/, /search, /settings) so the browser back button works.
3.3 Responsive Grid
Mobile: 4 columns.
Tablet (768 to 1023px): 6 columns.
Desktop (1024px and up): 8 columns.
Tile size is fixed at 1:1 with a 16 px gap. The app name truncates to one line with an ellipsis.
3.4 Keyboard and Viewport Safety
Use min-h-dvh (not 100vh) on the root layout so it resizes when the virtual keyboard opens.
Modals and the search field use a visualViewport listener to keep the focused input and its submit button visible above the keyboard.
Bottom sheets and the tab bar add env(safe-area-inset-bottom) padding.
When the keyboard is open, the bottom tab bar hides to free space.
4. Core Features
4.1 Add App

Trigger: Header + button, or an empty-state button on Home.

Fields:

Field	Required	Rules
App Name	Yes	1 to 40 characters. Trimmed.
URL	Yes	Must parse as a URL. If the user omits the scheme, https:// is added automatically. Only http: and https: are allowed.
Icon	No	Auto-fetched (see 4.2). User can upload a PNG or SVG up to 200 KB, or keep the monogram.
Open Mode	No	"New tab" (default) or "Standalone window".

Validation: Inline error text appears below each field on blur and on submit. Submit is disabled until required fields are valid. Duplicate URLs show a warning but can still be saved.

Acceptance criteria:

Saving adds the app to the end of the Home grid and closes the modal.
The app appears in Search immediately.
Data persists after a page reload and after the app is closed and reopened.
4.2 Icon Fetching

Browsers block most cross-origin requests, so icon fetching needs a fallback chain:

Read the app's manifest.json link tag if the site is reachable and allows it.
Try /apple-touch-icon.png or /favicon.ico on the target origin.
Fall back to a third-party favicon service (such as Google's s2/favicons endpoint). This leaks the domain to that provider, so the Settings screen must disclose it and offer a toggle to turn it off.
If all else fails, show a monochrome monogram: the first letter of the app name on a Surface-colored tile.

Fetched icons are cached as Blobs in IndexedDB so they work offline. Icon fetching runs in the background and never blocks saving.

4.3 Home (Launcher Grid)
Shows all apps in the user's saved order.
Tap or click: Opens the URL in the chosen mode.
Empty state: A centered message ("No apps yet") with an "Add app" button. No emoji.
Loading state: Skeleton tiles while IndexedDB loads.
4.4 Search
Opens with the input auto-focused (on desktop only, to avoid opening the keyboard unexpectedly on mobile).
Filters by app name or domain, case-insensitive, substring match. Results update on each keystroke.
Clearing the input shows all apps.
"No results" state shows the query text and a suggestion to add it as a new app.
4.5 Edit, Reorder, and Delete

Triggers:

Mobile: Long-press a tile for about 500 ms. Haptic feedback fires where navigator.vibrate is supported.
Desktop: Right-click (contextmenu event) on a tile. Keyboard users press the Menu key or Shift+F10, and each tile is also reachable through a "more" button shown on focus.

Context menu items:

Edit: Opens the Add App form pre-filled. Changing the URL re-runs icon fetching.
Move Left / Move Right / Move to Top: Reorders by one position or to the front.
Reorder mode: Enables drag-and-drop with a visible handle. Exits on "Done." Uses pointer events so it works with both touch and mouse.
Delete: Opens a confirmation dialog ("Delete [app name]? This can't be undone."). The Delete button uses the Danger color.

Behavior notes:

Reordering writes the new position value for every affected app in a single transaction.
Long-press must not trigger a click on release. Use a flag that suppresses the next click event.
4.6 Settings
Appearance: Theme (System, Dark, Light).
Opening: Default open mode for new apps.
Icons: Toggle for third-party favicon service.
Security / App Lock: Hidden until reached through Settings (see Section 5).
Data: Export to JSON, Import from JSON, and "Delete all data" with a typed confirmation.
About: App version and a link to the source or feedback page.

Import rules: Validates the file's schema and version before importing. Offers "Replace" or "Merge." Merge skips duplicate URLs.

5. Security & Privacy (Optional, Hidden by Default)
5.1 Discoverability
The lock is off by default and never mentioned during onboarding.
It appears only under Settings → Security / App Lock.
5.2 Lock Methods

Once enabled, Zenith requires authentication on launch and whenever the app returns from the background after an idle timeout (default: 1 minute, configurable).

4-digit PIN: Custom numeric keypad in the monochrome and mustard theme. Stored as a salted PBKDF2 hash (SHA-256, at least 100,000 iterations) using the Web Crypto API. Locks out for 30 seconds after 5 wrong attempts.
Pattern lock: 3×3 touch and mouse grid. Connecting paths are mustard. Minimum 4 nodes. Stored as a hash of the node sequence, using the same method as the PIN.
Biometric unlock: Uses WebAuthn with a platform authenticator (navigator.credentials.create at setup, .get at unlock). Requires HTTPS and a supported device. Availability is detected at runtime, and the option is hidden if unsupported.

Management: Users can switch methods, change their PIN or pattern, or turn the lock off. Turning the lock off requires the current credential.

5.3 Important Limitations
The lock is a UI gate, not encryption. App data in localStorage and IndexedDB is readable by anyone with access to the browser profile. The lock keeps casual viewers out of the interface. Settings must say this in plain language, and the PRD does not claim the data is encrypted.
A 4-digit PIN has only 10,000 combinations, so the lockout is the main defense against guessing. Recommend a pattern or biometric for stronger protection.
5.4 Lock Screen Behavior
While locked, the screen shows only the Zenith logo and the unlock UI. App names, URLs, and icons are not rendered, and the DOM does not contain them.
The lock checks on visibilitychange (when the page becomes visible) and on initial load.
Lock state is held in memory. Closing the app requires unlocking again.
6. PWA & Technical Requirements
6.1 Installability
manifest.json with name, short_name, start_url, display: "standalone", background_color: "#0A0A0A", theme_color: "#0A0A0A".
Icons: 192×192 and 512×512 PNG, plus a 512×512 maskable icon. Maskable means the important artwork sits within the central 80% circle (the "safe zone"). The icon is not a squircle itself. The OS applies the shape.
Apple: a 180×180 apple-touch-icon and the iOS standalone meta tags.
6.2 Offline Behavior
The service worker precaches the app shell (HTML, JS, CSS, fonts, and UI icons) at install.
Runtime caching uses stale-while-revalidate for favicons and any other remote assets.
The launcher works fully offline. Launching a saved web app requires network access, and the UI shows a clear message if the target is offline.
On a new deploy, the service worker prompts the user to reload ("Update available") instead of reloading mid-session.
6.3 Data Storage
localStorage: Theme, settings, lock configuration (hashes and salts only, never the PIN itself), schema version.
IndexedDB (database zenith, store apps): one record per app with id (UUID), name, url, openMode, position, iconBlob, createdAt, updatedAt.
Every write goes through a single data-access module, so the UI never touches storage directly.
A version field in exports allows future schema migrations.
6.4 Performance Targets
First Contentful Paint under 1.5 s on a mid-range phone over 4G.
Launcher interactive under 2.5 s on a cold start.
Search results update within 50 ms for up to 500 apps.
Lighthouse PWA score: 100.
6.5 Accessibility
All interactive elements are reachable by keyboard, with a visible focus ring in the accent color.
Tiles have accessible names (the app name) and roles. Context menus follow the ARIA menu pattern.
Respect prefers-reduced-motion by disabling the tile animations and the haptic-related motion.
Support text scaling up to 200% without clipping.
6.6 Browser Support
Chromium-based browsers (last two major versions), Safari 16.4+, Firefox (last two versions). WebAuthn biometrics are shown only where supported.
6.7 Security
Strict Content Security Policy. No inline scripts.
URLs are validated against an allow-list of schemes (http:, https:) before being stored or opened.
Links open with rel="noopener noreferrer".
No third-party scripts or analytics.
7. Testing & Quality
Unit tests: Validation, URL normalization, reorder logic, search filtering, export and import validation (Vitest).
Component tests: Add/Edit form, context menu, lock screen (React Testing Library).
End-to-end: Add, search, reorder, delete, lock and unlock, offline reload (Playwright, including mobile viewport emulation).
Manual QA: Test on iOS Safari (installed PWA), Android Chrome, and desktop Chrome, in both themes, at 200% text size.
8. Phased Roadmap
Phase 1: Foundation & Theme (Week 1)
Next.js project with TypeScript, Tailwind, and Serwist.
CSS variables for the color tokens, theme toggle, and system-preference detection.
Responsive shell: header, bottom tab bar (mobile), left sidebar (desktop).
Manifest, icons, and offline shell caching.

Exit criteria: The app installs on Android and iOS, and the shell loads offline.

Phase 2: App CRUD & Search (Week 2)
IndexedDB data layer with the schema in 6.3.
Add App form with validation and icon fallback chain.
Home grid and Search with keyboard-safe inputs.
Export and import.

Exit criteria: Apps persist across reloads, search filters in real time, and the form works above the mobile keyboard.

Phase 3: Gestures & Reordering (Week 3)
useLongPress hook (mobile) and context menu (desktop and keyboard).
Edit, Move, Reorder mode, and Delete with confirmation.

Exit criteria: All reorder and delete operations persist and work with touch, mouse, and keyboard.

Phase 4: App Lock (Week 4)
PIN setup and verification with hashing and lockout.
3×3 pattern lock.
WebAuthn biometric setup and unlock, with runtime capability detection.
Lock gate on launch and on visibilitychange.

Exit criteria: The lock cannot be bypassed by reloading, and no app data is rendered while locked.

Phase 5: Polish & Release
Accessibility audit, performance pass, and cross-browser QA.
Update prompt for new service worker versions.
Privacy note in Settings and the About screen.
9. Open Questions
Should Zenith be hosted on a custom domain, and does the team need a privacy policy page?
Is the third-party favicon service acceptable as a default, or should it be opt-in?
Should Phase 4 be included in v1, or moved to v1.1 if the schedule slips?
Do we need a "hide app name" option for shared screens?
10. Summary of Changes from v1.0
Added goals, non-goals, and target users.
Specified form validation, acceptance criteria, and empty, loading, and error states.
Replaced the "maskable squircle" wording. Maskable icons are safe-zone artwork, and the OS applies the shape.
Defined an icon fallback chain, since browsers block most cross-origin favicon requests.
Clarified that the lock is a UI gate and not encryption, and specified PIN hashing and lockout.
Added keyboard, accessibility, performance, testing, and security requirements.
Turned the roadmap into weekly phases with exit criteria.