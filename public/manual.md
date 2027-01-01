# ONYX user manual

ONYX is a notebook for study. It keeps your notes on your device, can sync them to your Google Drive, and has an optional AI tutor. Open the **command palette** with ⌘/Ctrl + K any time and type what you want to do.

## Getting around
- **Sidebar:** your notes as a tree. Drag a note to reorder it. Drop it on the middle of another note to put it inside. Drag the sidebar's right edge to widen it.
- **Note, sub-note, folder:** a note can hold sub-notes. A folder is a note that only holds other notes.
- **Gallery:** the grid button shows notes as cards.
- **Outline:** palette, "Show notebook outline" shows everything with counts and dates.
- **⌘/Ctrl + P:** quick switcher. Type a note name.
- **Right-click** (or long-press on iPad) a block, note or mind map for its menu.

## Typing and slash commands
Press **/** on an empty line to add a block. Keep typing to filter.

- **/text, /heading, /subheading**: Paragraph and headings
- **/bullet, /todo, /callout**: Lists, tick-off tasks, highlighted note
- **/math**: Maths inside a sentence
- **/equation**: Big centred equation
- **/dropdown**: Hides an answer until clicked
- **/link**: Link to another note
- **/image**: Photo, video or camera
- **/file**: Attach any file
- **/map**: Insert or make a mind map
- **/sketch**: Draw or handwrite with Apple Pencil or mouse
- **/photo**: Read a photo of handwriting, a book or a whiteboard
- **/simulation**: AI-made interactive animation
- **/diagram**: AI-drawn diagram

Quick starts: `# ` heading, `## ` subheading, `- ` bullet, `[] ` to-do, `> ` callout.

## Maths and symbols
Type LaTeX and ONYX converts it: `\alpha` becomes α, `->` becomes →, `<=` becomes ≤, `x^2` and `\frac{1}{2}` become real equations. Palette: "Turn LaTeX in this note into symbols" fixes an older note.

## Handwriting and photos
- **iPad Scribble (free, on the iPad):** turn on Settings, Apple Pencil, Scribble. Then write with the Pencil in any ONYX text line.
- **Sketch block:** Pencil draws, a finger scrolls (tick "Finger draws" to draw with fingers). **To text** reads the handwriting using your AI (use a provider that can read images, such as Gemini).
- **Photos to notes:** palette, "Photos to notes". Take or choose photos (a whole book in page order), pick Handwritten, Printed or Whiteboard, and ONYX makes a note.

## Mind maps
Open the **Mind map** tab. Double-click empty space to add an idea. Drag nodes. Drag the dot on a line to bend it. **Create page** on a node makes its note. Click a node with a note to open it. **Make sub-map** gives a branch its own map. Nodes can have drawn icons, or ask the AI to draw one.

## The AI tutor
Add a free key in Settings (Gemini or OpenRouter), or use your own relay (see Cloud). The right panel teaches from the open note, makes flashcards, summaries and a podcast, builds whole topics with linked pages and mind maps, and makes simulations. Ask for "in depth" notes for long, detailed pages. AI-written notes arrive as **drafts**: use **Keep** on the banner, or palette "Keep all AI drafts".

## Writing fixer
Palette, "Writing fixer", or right-click a paragraph. Choose Fix mistakes, Improve expression, Make formal or Simplify. You see every change and tick which to apply.

## Quizzes and cards
Palette, "Quiz me". Quiz one note, a folder, or notes from a date range (today, 7 days, 30 days, custom). Flashcards come back on a spaced schedule.

## Automations
Ask the tutor, for example "every Sunday at 6pm quiz me on this week's notes" or "tomorrow at 7:30 remind me to revise". Times use your 24-hour clock. Automations can notify you or email you.

## Sharing and files
- **Share as a web page:** Share, "Create link". Anyone with the link can read it. Needs your relay.
- **.onyx files:** export a note (with sub-notes) or everything and send it to students. They open it in ONYX. Double-click works in the Mac and Windows apps.
- **Markdown and print:** Share, Download Markdown, or Print or save as PDF.
- **Version history:** palette, "Version history". ONYX keeps recent versions of each note on this device. Restore any of them.

## Saving and syncing
Notes save on your device automatically. For Google Drive sync, open Settings, Sync, and sign in. ONYX syncs every 15 seconds and when you return to the tab. Deleted notes stay deleted on all your devices.

## Cloud (optional, free Cloudflare relay)
Settings, Outside AI. The relay lets Claude.ai or ChatGPT write notes straight into ONYX, gives you shared web pages, runs your own AI, and keeps you signed in to Google for months. Setup steps are on that page.

## Shortcuts
- **⌘/Ctrl + K**: Command palette
- **⌘/Ctrl + P**: Quick switcher
- **⌘/Ctrl + Z**: Undo (⇧ for redo)
- **/**: Add a block
- **Tab / Enter (mind map)**: New branch / sibling
- **Drag across blocks**: Pick whole blocks; ⌘/Ctrl + C copy, X cut, Delete remove, Esc clear
- **⌘/Ctrl + A twice**: Pick every block

## Mac app note
The Mac app isn't signed by Apple. After installing, run this once in Terminal: `xattr -cr /Applications/ONYX.app`.

## Simulations
- **Make several at once:** palette, "AI simulation or animation". Choose how many (1 to 5). The AI plans a different idea for each, builds it, checks its own work, and puts each under the heading it belongs to.
- **Circuits** are drawn by a built-in helper, so parts sit on the wire and charge flows through them.
- **Any AI website:** the ONYX skill (Settings, Outside AI) tells the AI to write simulations in place inside its notes. Paste the result anywhere in ONYX and each simulation lands where the AI meant it.

## WireFrame circuits in notes
Type `/wireframe` (WireFrame circuit). Drop in a `.wire` file, upload one, or (web version only) pick one of the projects saved in your browser. The circuit shows live in the note. **Edit** opens the full WireFrame editor, and **Save** puts your changes back in the note. **Download** gives you the `.wire` file again. Google-saved WireFrame projects can't be read by ONYX directly: download the .wire from WireFrame first, then upload it here.

## Edit a note together (live)
Share, "Start live editing", then send the invite link. Everyone who opens it gets the note and can edit at the same time. Changes appear within a couple of seconds, and the header shows "Live". Text, equations, simulations and circuits are shared. Images, files, sketches and maps stay on each person's own copy. "Stop live editing" ends it. Needs your relay (and a fresh deploy of it).

## 3D models
Type `/3d` or drop an `.stl`, `.obj`, `.gltf` or `.glb` file into a note. Drag to rotate, scroll or pinch to zoom, right-drag to move. Buttons: auto-rotate, mesh view, floor grid, reset. (A `.gltf` that needs separate image files won't load; save it as `.glb`.)
In a WireFrame circuit block, the **Schematic / Breadboard / 3D** buttons switch views the same way as in WireFrame.

## The agent (the AI changes your notes for you)
In the Tutor panel, ask for things like "make a note on diodes", "add the power formula under Ohm's law", "tag my circuit notes", "put the transistor notes in a folder" or "make flashcards from this". Next to the send button the **Agent** button has three settings:
- **Auto** (default): safe changes happen straight away. You see exactly what it did, with **Undo all of this**.
- **Ask first:** it shows its plan and waits for **Do it**.
- **Off:** it only answers.
Deleting a note always asks first. New notes arrive as drafts you can keep or discard. Palette, "AI activity", lists everything the AI changed, with Undo and Redo for each. The AI can read your other notes to help (it looks before it acts).

### Diagrams in photos
When you turn photos into notes, ONYX finds diagrams and figures, crops them from your photo and can also redraw them as a clean drawing. Choose picture, redraw, both or skip in the Photos to notes window.
