# Waterline

The curved edge that separates what people said (on `surface`) from what it means (on `deep`) on Start and every conversation screen.

**Use** once per screen, full width, directly above the `deep` area. It is `waterline` (22px) tall and stretches to any width.

**The consumer provides** nothing: the shape is fixed. Markup: an inline SVG, `viewBox="0 0 390 22"`, `preserveAspectRatio="none"`, `aria-hidden="true"`, one path `M0 12 C65 2 130 2 195 12 S325 22 390 12 L390 22 L0 22 Z` filled with `deep`.

| Do | Don't |
|---|---|
| Put the newest said line just above it and the most important card just below it. | Use it as decoration on pages without a said/meaning split. |
| Keep one per screen. | Stack two, or recolour it. |
