# Parsing Markdown into tests

`parse(text, file)` from `src/parse.js` returns `{ options, tests }`. Each
test has `name`, `fullName`, `path`, `context`, `body`, `line` and `mode`.

## headings with children are suites, leaves are tests

For this file, named `cart.test.md`:

```md
Shared intro.

# Cart
Cart context.

## add
### one item
Adds one.
### two items
Adds two.

## total
Sums lines.
```

the `fullName`s are `Cart › add › one item`, `Cart › add › two items` and
`Cart › total`. The first test's `context` is `['Shared intro.', 'Cart context.']`,
its `body` is `Adds one.` and its `path` is `['Cart', 'add']`. The third
test's `line` is 12.

## skip, todo and empty bodies

Under `# A`, the leaves `## skip: s` (with a body), `## todo: t`, `## empty`
(no body) and `## normal` (with a body) parse to names and modes `s` skip,
`t` todo, `empty` todo, `normal` run.

## only skips everything else and suites pass modes down

For `# only: Focus` with leaves `## a` and `## b`, then `# Other` with leaf
`## c` (each leaf with a body), the modes are `only`, `only`, `skip`, and
the first test's `fullName` is `Focus › a` (the prefix is not part of the
name).

## headings inside code fences are text

Under `# Shell`, a leaf `## prints a comment` whose body has a fenced `sh`
block containing `# not a heading` parses to exactly one test, and its body
contains `# not a heading`.

## frontmatter, line numbers and comments

For a file starting with frontmatter `model: claude-sonnet-5-5`,
`timeout: 60000` and `tools: [Read, Grep]`, then `# A`, a two-line HTML
comment, and `## b` on line 9 with body `visible`:

- `options` is exactly `{ model: 'claude-sonnet-5-5', timeout: 60000, tools: ['Read', 'Grep'] }`
- the test's `line` is 9 (counted in the whole file, frontmatter included)
- its `body` is `visible` and its `context` is empty: the comment is
  stripped and never sent to Claude

## a file with no headings is one test named after the file

`parse('The README mentions the license.', 'docs/readme.test.md')` gives one
test named `readme` whose body is that sentence.
