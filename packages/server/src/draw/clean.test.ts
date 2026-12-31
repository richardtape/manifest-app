import { parse } from 'parse5'
import { describe, expect, it } from 'vitest'
import { PAGE_MOST, PAGE_POLICY, cleanPage } from './clean.js'

/** The page made safe. A page of these tests that is refused is a failed test. */
function clean(page: string): string {
  const answer = cleanPage(Buffer.from(page))
  if ('refused' in answer) throw new Error(`refused: ${answer.refused}`)
  return answer.html
}
const refused = (page: string | Uint8Array) =>
  cleanPage(typeof page === 'string' ? Buffer.from(page) : page)
/** What is left of a style, without what we add. */
function css(text: string): string {
  const left = /<style>([^]*?)<\/style>/.exec(body(`<body><style>${text}</style>`) ?? '')
  if (left?.[1] === undefined) throw new Error('no style is left at all')
  return left[1]
}
const body = (page: string) => /<body[^>]*>([^]*)<\/body>/.exec(clean(page))?.[1]

const OURS = '<style>html *{pointer-events:none!important}</style>'

describe('a page: what is kept, and what goes', () => {
  it('a handler goes, and its words stay', () => {
    expect(clean('<p onclick="x()">a</p>')).not.toContain('onclick')
    expect(body('<p onclick="x()">a</p>')).toBe('<p>a</p>')
    expect(body('<svg onload="x()"><path d="M0 0" onbegin="x()"/></svg>')).toBe(
      '<svg><path d="M0 0"></path></svg>',
    )
  })

  it('a link leads nowhere but within the page', () => {
    expect(clean('<svg><a xlink:href="https://x.ca">b</a></svg>')).not.toContain('x.ca')
    expect(clean('<a href="#top">c</a>')).toContain('href="#top"')
    for (const href of [
      'https://x.ca',
      '//x.ca',
      'x.html',
      ' #a',
      'javascript:x()',
      'java\nscript:x()',
      'data:text/html,x',
    ])
      expect(body(`<a href="${href}" target="_top" ping="//x.ca" download>c</a>`)).toBe(
        '<a>c</a>',
      )
  })

  it('a drawing may use a part of the page, and nothing from outside', () => {
    expect(body('<svg><use xlink:href="#a"></use></svg>')).toBe(
      '<svg><use href="#a"></use></svg>',
    )
    expect(body('<svg><use href="https://x.ca/a.svg#a"/></svg>')).toBe(
      '<svg><use></use></svg>',
    )
    expect(
      body('<svg><rect fill="url(#p)" mask="url(https://x.ca/m.svg#m)"/></svg>'),
    ).toBe('<svg><rect fill="url(&quot;#p&quot;)"></rect></svg>')
    expect(body('<svg><rect filter="\\75rl(https://x.ca/m.svg#m)"/></svg>')).toBe(
      '<svg><rect></rect></svg>',
    )
  })

  it('what could fetch, run or make a drawing change its links goes whole', () => {
    for (const bad of [
      '<script>1</script>',
      '<iframe srcdoc="<p>x</p>"></iframe>',
      '<object data="//x.ca"><p>x</p></object>',
      '<embed src="//x.ca">',
      '<base href="//x.ca">',
      '<link rel="stylesheet" href="//x.ca">',
      '<video poster="//x.ca" src="//x.ca"></video>',
      '<audio src="//x.ca"></audio>',
      '<noscript><p>x</p></noscript>',
      '<xmp><p>x</p></xmp>',
      '<noembed><p>x</p></noembed>',
      '<noframes><p>x</p></noframes>',
      '<math><mi href="//x.ca">x</mi></math>',
      '<template><p>x</p></template>',
      '<template shadowrootmode="ajar"><p>x</p></template>',
      '<marquee>x</marquee>',
      '<map><area href="//x.ca"></map>',
      '<!-- x -->',
    ])
      expect(body(`<b>a</b>${bad}<i>b</i>`), bad).toBe('<b>a</b><i>b</i>')
    for (const bad of [
      '<script>1</script>',
      '<style type="x">a{}</style>',
      '<foreignObject><p>x</p></foreignObject>',
      '<image href="//x.ca"/>',
      '<feImage href="//x.ca"/>',
      '<animate attributeName="href" to="//x.ca"/>',
      '<set attributeName="href" to="//x.ca"/>',
      '<desc><p>x</p></desc>',
    ])
      expect(body(`<svg><g></g>${bad}</svg>`), bad).toBe('<svg><g></g></svg>')
    expect(body('<p>a</p><plaintext><p>x')).toBe('<p>a</p>')
  })

  it('only a link may lead to a part of the page', () => {
    expect(body('<p href="#a">a</p><ubc-x href="#a">b</ubc-x><a href="#a">c</a>')).toBe(
      '<p>a</p><ubc-x>b</ubc-x><a href="#a" tabindex="-1">c</a>',
    )
  })

  it('the older elements keep their words, and their look', () => {
    const kept =
      '<center>a</center><font color="red">b</font><strike>c</strike><tt>d</tt><big>e</big>'
    expect(body(kept)).toBe(kept)
  })

  it("a picture is the page's own, or none", () => {
    expect(body('<img src="data:image/png;base64,AA==" alt="a">')).toBe(
      '<img src="data:image/png;base64,AA==" alt="a">',
    )
    for (const src of ['https://x.ca/i.png', 'data:text/html,x', '/i.png'])
      expect(body(`<img src="${src}" srcset="//x.ca 2x" alt="a">`)).toBe('<img alt="a">')
    expect(body('<table background="//x.ca"></table>')).toBe('<table></table>')
    expect(body('<input type="image" src="//x.ca">')).toBe('<input tabindex="-1">')
  })

  it('a form is a box with fields in it', () => {
    expect(
      body(
        '<form action="//x.ca" method="post"><button formaction="//x.ca" type="submit">a</button></form>',
      ),
    ).toBe('<form><button type="submit" tabindex="-1">a</button></form>')
  })

  it('no refresh; our policy is the first of the head, and the only one', () => {
    expect(
      clean('<meta http-equiv="refresh" content="0;url=https://x.ca">'),
    ).not.toContain('refresh')
    expect(clean('<p>hi</p>')).toMatch(/<head><meta http-equiv="Content-Security-Policy"/)
    const page = clean(
      '<meta charset="utf-7"><meta http-equiv="Content-Security-Policy" content="default-src *"><meta name="viewport" content="width=device-width"><title>a</title>',
    )
    expect(page).toBe(
      `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="${PAGE_POLICY}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>a</title>${OURS}</head><body></body></html>`,
    )
  })

  it("the page's own outermost words of itself stay: its styles may ask for them", () => {
    expect(
      clean(
        '<html lang="fr" class="a" onload="x()"><body id="b" data-c="d" onload="x()">e',
      ),
    ).toMatch(/<html lang="fr" class="a"><head>.*<\/head><body id="b" data-c="d">e</)
  })

  it('a component keeps what it showed', () => {
    const page = clean(
      '<ubc-chart kind="bar" onx="1"><template shadowrootmode="open"><b>12</b><script>1</script></template></ubc-chart>',
    )
    expect(page).toContain(
      '<ubc-chart kind="bar"><template shadowrootmode="open"><b>12</b>',
    )
    expect(page).not.toContain('script')
    expect(
      clean(
        '<ubc-chart><template shadowrootmode="open"><b>12</b><script>1</script></template></ubc-chart>',
      ),
    ).toContain('<style>*{pointer-events:none!important}</style></template></ubc-chart>')
  })

  it('one within another is cleaned as well', () => {
    const page = clean(
      '<ubc-app><template shadowrootmode="open"><ubc-menu><template shadowrootmode="closed"><img src="//x.ca" onerror="x()"><button>a</button></template></ubc-menu></template></ubc-app>',
    )
    expect(page).toContain(
      '<template shadowrootmode="closed"><img><button tabindex="-1">a</button><style>*{',
    )
    expect(page.match(/\*\{pointer-events/g)).toHaveLength(3)
  })
})

describe('nothing can be pressed or reached, and every word can be read', () => {
  it('whatever takes focus is out of reach', () => {
    expect(
      clean('<button>d</button><input><details><summary>e</summary></details>').match(
        /tabindex="-1"/g,
      ),
    ).toHaveLength(3)
    expect(
      body(
        '<p tabindex="0" autofocus contenteditable accesskey="a" inert>a</p><textarea>b</textarea><select><option>c</select><a href="#">d</a><svg><a href="#">e</a></svg><dialog open>f</dialog><p popover>g</p>',
      ),
    ).toBe(
      '<p>a</p><textarea tabindex="-1">b</textarea><select tabindex="-1"><option>c</option></select><a href="#" tabindex="-1">d</a><svg><a href="#" tabindex="-1">e</a></svg><dialog open="" tabindex="-1">f</dialog><p popover="" tabindex="-1">g</p>',
    )
  })

  it('a <details> with no summary gets one: the browser would make one that takes focus', () => {
    expect(body('<details>a</details>')).toBe(
      '<details><summary tabindex="-1">Details</summary>a</details>',
    )
  })

  it('a box that scrolls takes focus in Chrome, and any style may make one: then no box may', () => {
    expect(body('<div style="overflow:auto">a</div>')).toBe(
      '<div style="overflow:auto" tabindex="-1">a</div>',
    )
    // The browser's own styles make a popover scroll, and this one takes it from there.
    expect(body('<div popover><p style="all:inherit">a</p></div>')).toContain(
      '<p style="all:inherit" tabindex="-1">',
    )
    for (const page of [
      '<style>i{all:inherit}</style><p>a</p>',
      '<ubc-x><template shadowrootmode="open"><style>i{overflow:auto}</style></template></ubc-x><p>a</p>',
      '<svg><style>p{overflow:auto}</style></svg><p>a</p>',
    ])
      expect(body(page), page).toContain('<p tabindex="-1">a</p>')
    expect(body('<div><p>a</p></div>')).toBe('<div><p>a</p></div>')
  })

  it('nothing changes under the pointer: only <html> itself still meets it', () => {
    expect(clean('<html title="Session ended" lang="fr"><p title="b">a')).toMatch(
      /<html lang="fr">.*<p title="b">a/,
    )
    expect(css('*{cursor:pointer;color:red}')).toBe('*{ gone :pointer;color:red}')
    expect(css('html{c\\75rsor:wait}')).toBe('html{ gone :wait}')
    // As strong a selector as it was, for `:not(:hover)`; and one that is never true.
    const never = ':not(:is(*,.x))'
    expect(css('a,html:hover b{c:d}')).toBe(`a,html${never} b{c:d}`)
    expect(css(':AC\\54ive{c:d}:/**/hover{c:d}')).toBe(`${never}{c:d}/**/${never}{c:d}`)
    expect(css('a:not(:hover){&:active{c:d}}')).toBe(`a:not(${never}){&${never}{c:d}}`)
    expect(css('@scope (html:hover){b{c:d}}')).toBe(`@scope (html${never}){b{c:d}}`)
    expect(css('.hover:hover,a:is(.hover:hover){c:d}')).toBe(
      `.hover${never},a:is(.hover${never}){c:d}`,
    )
    const kept =
      '@media (hover:hover) and (any-hover:hover){.hover{c: active}}a:active-view-transition{c:d}'
    expect(css(kept)).toBe(kept)
  })

  it('our last style is there, and no word is hidden', () => {
    expect(clean('<p>hi</p>')).toMatch(/html \*\{pointer-events:none!important\}/)
    expect(clean('<p>hi</p>')).not.toMatch(/\sinert/)
  })

  it('no style of the page can undo ours', () => {
    for (const bad of [
      'html body a{pointer-events:auto!important}',
      'a{POINTER-EVENTS:auto!important}',
      'a{pointer-event\\73:auto!important}',
      'a{pointer/**/-events:auto;pointer-events/**/:auto}',
      '@layer x{a{pointer-events:auto!important}}',
      '@starting-style{a{pointer-events:auto}}',
      'a{all:initial!important}',
      'a{all/**/:initial/**/!important}',
      'a{all:var(--x,(;))!important}',
      'a{-webkit-user-modify:read-write}',
      'a{interactivity:inert}',
      'a{scroll-marker-group:after}a::scroll-marker{content:"x"}',
      'a::scroll-button(*){content:"x"}',
      'a{scroll-target-group:auto}',
      'a{user-modify:read-write}',
      'a{behavior:x}',
      'a{-moz-binding:x}',
      'a{.x;all:initial!important}',
      'a{. all:initial!important}',
    ])
      expect(css(bad), bad).not.toMatch(
        /pointer-event|\ball|user-modify|interactivity|scroll-(marker|button|target)|behavior|binding/i,
      )
    expect(body('<b style="pointer-events:auto!important;color:red">a</b>')).toBe(
      '<b style=" gone :auto!important;color:red" tabindex="-1">a</b>',
    )
    // `all` for a button's own look, and as a word, is everywhere.
    const kept = 'a{all:unset;color:red}@media all{b{transition:all .2s}}c{all: revert}'
    expect(css(kept)).toBe(kept)
  })

  it('a class or an id may have any name', () => {
    const kept =
      '.all::before{a:b}.all:not(.x){a:b}.behavior,.cursor{a:b}#interactivity .pointer-events:is(b){a:b}'
    expect(css(kept)).toBe(kept)
    expect(css('a{transition:opacity .2s,pointer-events .2s}')).toBe(
      'a{transition:opacity .2s, gone  .2s}',
    )
  })
})

describe('a style', () => {
  it('loses what comes from elsewhere, and keeps the rest', () => {
    expect(
      clean('<style>a{background:url(https://x.ca/i.png)}b{color:red}</style>'),
    ).toMatch(/color:red/)
    expect(clean('<style>a{background:url(https://x.ca/i.png)}</style>')).not.toContain(
      'x.ca',
    )
    expect(clean('<style>@import "https://x.ca/a.css";</style>')).not.toContain('x.ca')
  })

  it('however it is written', () => {
    for (const bad of [
      'a{b:URL( "//x.ca" )}',
      "a{b:url('//x.ca')}",
      'a{b:\\75rl(//x.ca)}',
      'a{b:\\000075\r\nrl(//x.ca)}',
      'a{b:u\\72 l("//x.ca")}',
      'a{b:url(/**/"//x.ca")}',
      'a{b:url(\\2f\\2fx.ca)}',
      'a{b:url("\\2f\\2fx.ca")}',
      'a{b:url(#a"//x.ca)}',
      'a{b:url("data:text/css,x.ca")}',
      'a{b:url("//x.ca" x)}',
      'a{b:url("//x.ca',
      'a{b:url(//x.ca',
      'a{b:url(var(--a,//x.ca))}',
      'a{b:src("//x.ca")}',
      'a{b:image("//x.ca")}',
      'a{b:image-set("//x.ca" 1x)}',
      'a{b:-webkit-image-set(url(//x.ca) 1x)}',
      'a{b:cross-fade(url(//x.ca),red)}',
      'a{b:unknown("//x.ca")}',
      'a{b:u+1url("//x.ca")}',
      '<!--url(//x.ca)',
      '-->url(//x.ca)',
      '@import url(//x.ca);',
      '@\\69mport "//x.ca";',
      '@import/**/"//x.ca" layer(a) supports(b:c);',
      'a{@import "//x.ca"}',
      '@namespace "//x.ca";',
      '@charset "x.ca";',
      '@font-face{src:url(//x.ca)}',
      '@unknown "//x.ca"{a{b:"x.ca"}}',
      ':root{--a:url(//x.ca)}',
      '/*x.ca*/',
      'a{b:c}/*x.ca',
    ])
      expect(css(bad), bad).not.toContain('x.ca')
  })

  it('what follows a thing taken out is still there', () => {
    expect(css('@import "//x.ca";b{color:red}')).toBe(' b{color:red}')
    expect(css('@bad x{a{b:c}}b{color:red}')).toBe(' b{color:red}')
    expect(css('a{@bad x}b{color:red}')).toBe('a{ }b{color:red}')
    expect(css('a{b:src(x(y)) c;d:e}')).toBe('a{b: gone  c;d:e}')
    expect(css('a@bad;b{c:ur@bad;l(//x.ca)}')).toBe('a b{c:ur  gone }')
    expect(css('a{b:"open\n;c:d}')).toBe('a{b: gone \n;c:d}')
  })

  it("keeps the page's own pictures, fonts and parts", () => {
    expect(css('@font-face{src:url(data:font/woff2;base64,AA==) format("woff2")}')).toBe(
      '@font-face{src:url("data:font/woff2;base64,AA==") format("woff2")}',
    )
    expect(css('a{b:url(\'data:image/svg+xml,<svg a="b"/>\');mask:url( #m )}')).toBe(
      'a{b:url("data:image/svg+xml,\\3c svg a=\\"b\\"/>");mask:url("#m")}',
    )
  })

  it('is otherwise as it was written', () => {
    const kept = `@layer a,b;@media(min-width:40em) and (not print){.md\\:x>a:not(.b,:is(c))::before{content:"\\2002";width:calc(100% - 1.5e1px + -2px);color:rgb(0 0 0/50%)}}@container x (width>3px){:host([kind=a]) ::slotted(b){--x: 1;color:light-dark(#fff,var(--y,red))}}@keyframes k{0%{rotate:1deg}}`
    expect(css(kept)).toBe(kept)
  })

  it('of a drawing colours it, where it stands', () => {
    expect(
      body(
        '<svg><defs><style media="all" title="x"><![CDATA[.a>b{fill:red;c:url(//x.ca)}]]></style></defs></svg>',
      ),
    ).toBe(
      '<svg><defs><style media="all">.a&gt;b{fill:red;c: gone }</style></defs></svg>',
    )
    const planted = clean(
      '<svg><style>a{b:"&lt;/style>&lt;img src=x onerror=x()>"}</style></svg>',
    )
    expect(planted).not.toContain('<img')
  })

  it('that is not in use stays out of use, and one in use is not made a choice', () => {
    expect(body('<body><style type="text/x">a{b:c}</style>')).toBe('')
    expect(body('<body><style type="text/css" title="x">a{b:c}</style>')).toBe(
      '<style>a{b:c}</style>',
    )
  })

  it('cannot end its own element', () => {
    const page = clean('<style>a{b:"\\3c/style><img>"}</style>')
    expect(page.match(/<\/style/g)).toHaveLength(2)
    const planted = clean(
      `<p style="a:url('data:image/png,\\3c/style>&lt;/style>&lt;img>')">a</p>`,
    )
    expect(planted.match(/<\/style/g)).toHaveLength(1)
  })
})

describe('a page that is refused', () => {
  it('is too large, or not text', () => {
    expect(cleanPage(new Uint8Array(PAGE_MOST + 1))).toEqual({ refused: 'too large' })
    expect(cleanPage(Buffer.from([0xff, 0xfe, 0x00]))).toEqual({ refused: 'not text' })
    expect(refused('<p>\0</p>')).toEqual({ refused: 'not text' })
    expect(refused('a'.repeat(PAGE_MOST))).toEqual({ refused: 'too large' })
  })

  it('is too deep, or too much, and is refused in good time', () => {
    const from = Date.now()
    expect(refused('<div>'.repeat(200_000))).toEqual({ refused: 'too deep' })
    expect(refused('<br>'.repeat(200_000))).toEqual({ refused: 'too much' })
    // Each paragraph opens again every <b> left open before it: small to send, and vast to write out.
    const wide = `<p><b title="${'x'.repeat(100_000)}">`
    expect(refused(wide + '<p>a'.repeat(1_000))).toEqual({ refused: 'too much' })
    expect(refused(`<p ${'a b '.repeat(100_000)}>`)).toHaveProperty('html')
    expect(css('('.repeat(500_000))).toBe('')
    expect(css('all/*'.repeat(100_000))).toBeDefined()
    expect(css('src('.repeat(100_000))).toBeDefined()
    expect(css('\\'.repeat(300_000))).toBeDefined()
    expect(Date.now() - from).toBeLessThan(10_000)
  })

  it('never says a word of the page', () => {
    for (const page of ['<i id=secret>'.repeat(1_000), 'secret\0'])
      expect(JSON.stringify(refused(page))).not.toContain('secret')
  })
})

describe('what a browser makes of it is what we wrote', () => {
  /** Known ways to have a second reading differ from the first. */
  const HARD = [
    '<p>hi</p>',
    '',
    '<pre>\n\n\na</pre><textarea>\n\nb</textarea>',
    '<p>&#13;&#13;a</p><p title="a&#13;b">c</p>',
    '<form><div></form><form><input></form></div>',
    '<table><a href="#">x<table><a href="#">y',
    '<a><b><a><b><p></a>x</b></p>',
    '<svg></p><style><a title="</style><img src=x onerror=x()>">',
    '<svg><title><p>a</p><style><img title="</style><img src=x onerror=x()>"></title></svg>',
    '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=x onerror=x()&gt;">',
    '<form><math><mtext></form><form><mglyph><style></math><img src onerror=x()>',
    '<noscript><p title="</noscript><img src=x onerror=x()>">',
    '<title></title&gt;&lt;img src=x onerror=x()></title>',
    '<textarea>&lt;/textarea>&lt;img src=x onerror=x()></textarea>',
    '<select><style></select><img src=x onerror=x()></style></select>',
    '<frameset><frame src="//x.ca"></frameset>',
    '<p id=a id=b onclick=x() ONCLICK=y()>c',
    '<html onload=x()><body onload=x()><html class=a><body class=b>',
    '<b><table><tr><i>x<template shadowrootmode=open><td>y</template>',
    '<style>a{b:c}</style><style media="print" title="x">a{b:c}</style><style type="x">a{b:c}</style>',
  ]
  it.each(HARD)('%j', (page) => {
    expect(clean(clean(page))).toBe(clean(page))
    expect(clean(page)).not.toMatch(/<img[^>]*onerror|<script|x\.ca|onclick|onload/)
    // Read as a document again, it holds no element that could do anything.
    expect(JSON.stringify(names(clean(page)))).not.toMatch(
      /script|iframe|frame|foreignObject|math|noscript|object/,
    )
  })
})

function names(page: string): string[] {
  const all: string[] = []
  const left: object[] = [parse(page, { scriptingEnabled: false })]
  for (let node = left.pop(); node; node = left.pop()) {
    if ('tagName' in node) all.push(node.tagName as string)
    if ('childNodes' in node) left.push(...(node.childNodes as object[]))
    if ('content' in node) left.push(node.content as object)
  }
  return all
}
