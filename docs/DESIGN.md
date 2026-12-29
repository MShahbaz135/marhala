# The design rule

**Approved by the owner on 23 December 2026. Name: "Open sky". It is a hard rule for the web app, the mobile app and every printed paper.**
A new screen needs no approval when it follows this page. A screen that breaks it is a fault, and `pnpm design:check` stops it.

All values live in `packages/brand/src/theme.ts`. Web reads them as CSS variables and Tailwind names, mobile reads the same object. Nobody types a colour, a font, a font size, a corner or a shadow anywhere else.

## Look
- **Font:** Alexandria, for English and Arabic. Weights 300, 400, 500, 600. No other font.
- **Sizes:** tiny 12, small 13, body 14, strong 15, lead 17, title 19, heading 21, page 28, hero 54. No other size. Hero is for one big number or time, in weight 300. Numbers that change use equal-width digits.
- **Colour:** one brand colour (`accent`) for the main action, the active route and focus. Text is `ink`, second text `inkSoft`. `danger`, `warning` and `success` only for messages. Eight event colours say what a truck does now.
- **Ground:** the page is the soft blue `ground` or the map. Content sits on white sheets with a 24 corner, or on glass above the map. No borders around cards, no gradients, no grey boxes.
- **Pills:** buttons, tabs, filters and inputs are full pills or a 14 corner, 44 or 48 high. The chosen tab is an `ink` pill that slides. One main (accent) button per screen.
- **Picture:** only the pages before sign-in have one: trucks driving on three roads, seen from above, on the brand colour (`apps/web/src/features/auth/roads.tsx`), chosen by the owner on 24 December 2026. It uses only colours of the theme, has no gradients and mirrors in Arabic, where the trucks still drive on the right. The form is a white card in front of it, at the start side; on a phone it is a sheet at the bottom. No text except the name lies on the picture.
- **Lists** are rows on one sheet with thin `line` dividers, not a grid of small cards. Only the first screen has four number cards. A list with pages says which rows it shows and has page numbers below (`usePages`); the chosen page is an `ink` pill. A place in a list is its name and its address, two lines each at most, then "…".
- **Graphs** (chosen by the owner on 24 December 2026, "Widgets"): only the parts in `apps/web/src/ui/graph.tsx`. The first series is `accent`, the second `graphSecond`, older bars `graphPale`. Event colours only for what trucks do. Every colour has a name and a number beside it, every bar shows its numbers by mouse, finger and Tab. No gradients, no 3D, one scale per graph. Real numbers only.
- **Icons:** one line style, 1.75 thick, round ends, 20 or 24 large. Icons that point (back, next, truck) mirror in Arabic.

## Motion
- One easing, `cubic-bezier(.22,1,.36,1)`; 200, 350 or 550 ms. Movement answers a person or shows a real change (a truck moves, a card opens, a stop is done, a graph gets new numbers). Nothing moves only for decoration, with one exception: the trucks on the pages before sign-in.
- "Reduce motion" switches all of it off.

## Words
- Short, plain, sentence case. No ALL CAPS, no exclamation marks. A button says what it does: "Save place", and the message after it says "Place saved".
- An error says what is wrong and what to do. An empty page says what to do first and has that button.
- The **order number** is the first thing on every order card and page.

## Trucks and orders
- Show the **current event** (To pickup, Loading, In transit, Arriving, Unloading, Delivered), in its colour with its icon. **Never show Late, On time or No signal.** An old position is a dashed marker with "Updated 47 min ago".
- **Several stops** are a rail: square = pickup, circle = delivery, filled = done, crossed = failed, and the truck between them. On the map the stops have numbers, the driven road is solid, the next leg is light, later legs are dotted.
- In the **new booking** the stops are one row of address fields above a wide map (chosen by the owner on 29 December 2026). The pins have the same shapes: square = pickup, circle = delivery, empty = only the city is known. A kind of vehicle is a pill with its name, without a picture.
- A **return** says "Return of ORD0000012" beside its own number.

## English and Arabic
- Every text exists in both. Arabic is right to left and fully mirrored: use start and end, never left and right. Digits are 0-9 in both. Phone numbers, codes, plates and times stay left to right.
- No letter spacing in Arabic.

## Everybody can use it
- Text contrast at least 4.5 to 1. Colour is never the only sign: there is also a word or a shape.
- Everything works by keyboard with a visible focus ring. Touch targets are at least 44. Works from 360 px wide.

## Mobile
- Same theme, bottom sheet instead of side panel, one clear next action at the bottom of the screen, 56 high for the driver, because he wears gloves and stands in the sun.
