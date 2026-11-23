# Fleet: fleet panel, route strip, leg tags

Repo: sabasayer/fleet
Status: open
Blocked by: 01
Assignee:

## What

Spec section "On the sea": the ships view strip, the fleet panel and leg tags.

- A lane head of a fleet with a route shows a compact strip: one mark per leg (done, current, open), then the current leg's name, or "arrived".
- Selecting the lane head opens a fleet panel: summary, destination, a "draft" badge, and "open brief", which runs `crew-open` on the file. A fleet with no brief shows "no brief". An unreadable brief says so.
- At fleet and ship level, each routed ship shows a small tag with its leg name.
- Works in both themes and on narrow screens (the compact layout).

## Done when

- A fleet without a brief looks exactly as before.
- Screenshots in the PR: wide and compact, light and dark, with and without a route.
