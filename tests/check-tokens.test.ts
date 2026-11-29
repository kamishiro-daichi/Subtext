import { describe, expect, it } from 'vitest';
import { findings } from '../tools/check-tokens.mjs';

const categories = (css: string) => findings(css).map((f) => `${f.category}:${f.property}`);

describe('design token guard', () => {
  it('allows raw values only inside :root', () => {
    expect(categories(':root { --ink: #0d1b21; --t-body: 1.0625rem; }')).toEqual([]);
    expect(categories(':root[data-x] { --ink: #000; }')).toEqual([]);
    expect(categories(':root[data-text="large"] { font-size: 112.5%; }')).toEqual([]);
  });

  it('finds colours outside :root, including named ones, but not inside urls or font names', () => {
    expect(categories('.a { color: #fff; background: rgba(0,0,0,.2); border-color: white; }'))
      .toEqual(['colour:color', 'colour:background', 'colour:border-color']);
    expect(categories('.a { color: var(--ink); background: url("data:image/svg+xml,%23fff"); border-color: currentColor; }')).toEqual([]);
    expect(categories('.a { font-family: Atkinson, system-ui; }')).toEqual([]);
  });

  it('finds font sizes that are not type tokens', () => {
    expect(categories('.a { font-size: 54px; } .b { font-size: var(--t-glance); } .c { font-size: inherit; }')).toEqual(['type:font-size']);
    expect(categories('.a { font: 700 1rem/1.2 sans-serif; } .b { font: 700 var(--t-body)/1.5 sans-serif; }')).toEqual(['type:font']);
  });

  it('finds spacing lengths that are not tokens, allowing env() and unitless factors', () => {
    expect(categories('.a { padding: 1rem var(--gutter); gap: .5rem; }')).toEqual(['spacing:padding', 'spacing:gap']);
    expect(categories('.a { padding: var(--space-4) var(--gutter); margin: 0 auto; }')).toEqual([]);
    expect(categories('.a { padding-bottom: max(var(--space-4), env(safe-area-inset-bottom)); gap: calc(var(--space-2) * 2); }')).toEqual([]);
  });

  it('finds radii that are not radius tokens', () => {
    expect(categories('.a { border-radius: 2rem; } .b { border-radius: var(--radius-pill); } .c { border-radius: 50%; }')).toEqual(['radius:border-radius']);
  });

  it('reports the line of each finding, ignoring comments', () => {
    const [finding] = findings('/* color: red; */\n.a {\n  color: red;\n}');
    expect(finding).toMatchObject({ category: 'colour', line: 3 });
  });
});
