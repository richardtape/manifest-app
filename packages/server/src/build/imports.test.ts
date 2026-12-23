import { describe, expect, it } from 'vitest'
import { importsHold } from './imports.js'

const PACKAGE = {
  name: 'node-ts-mongo-app',
  private: true,
  type: 'module',
  engines: { node: '>=22.0.0' },
  dependencies: { express: '4.22.2', passport: '0.7.0', 'passport-ubcshib': '0.1.6' },
  overrides: { '@xmldom/xmldom': '0.8.15' },
}

describe('importsHold: every import resolves (Decision 6; M6: ES modules)', () => {
  const PATHS = ['server.js', 'routes/posts.js', 'config/staff.json', 'public/app.js']
  const holds = (path: string, content: string, paths = PATHS) =>
    importsHold([{ path, content }], paths, PACKAGE)

  it('a relative import of a file in the tree holds, from a nested directory too', () => {
    expect(holds('server.js', "import { list } from './routes/posts.js'\n")).toEqual([])
    expect(
      holds(
        'routes/posts.js',
        "import staff from '../config/staff.json' with { type: 'json' }\n",
      ),
    ).toEqual([])
  })

  it('an import without its extension is missing: ES modules resolve none', () => {
    expect(holds('server.js', "import './routes/posts'\n")).toEqual([
      { path: 'server.js', missing: './routes/posts' },
    ])
  })

  it('a package that package.json does not depend on is missing', () => {
    expect(holds('server.js', "import { marked } from 'marked'\n")).toEqual([
      { path: 'server.js', missing: 'marked' },
    ])
  })

  it('built-ins, dependencies and a dependency’s subpath hold', () => {
    const code = [
      "import crypto from 'node:crypto'",
      "import { readFileSync } from 'fs'",
      "import { readFile } from 'fs/promises'",
      "import express from 'express'",
      "import x from 'passport-ubcshib/lib/x.js'",
    ].join('\n')
    expect(holds('server.js', code)).toEqual([])
  })

  it('reads every form: multi-line, default and named, export from, dynamic, require', () => {
    const code = [
      'import {',
      '  one,',
      '  two,',
      "} from './a.js'",
      "import d, { e } from './b.js'",
      "export * from './c.js'",
      "export { f } from './d.js'",
      "const lazy = await import('./e.js')",
      "const old = require('./f.js')",
      "import * as all from './g.js'",
    ].join('\n')
    expect(holds('server.js', code).map((m) => m.missing)).toEqual([
      './a.js',
      './b.js',
      './c.js',
      './d.js',
      './e.js',
      './f.js',
      './g.js',
    ])
  })

  it('an import in a comment is not an import', () => {
    expect(
      holds(
        'server.js',
        "// import './routes/old.js'\n/* import 'marked' */\nconst x = 1\n",
      ),
    ).toEqual([])
  })

  it("public/ is the browser's, and is not read", () => {
    expect(holds('public/app.js', "import './nowhere.js'\nimport 'marked'\n")).toEqual([])
  })

  it('a devDependency does not hold: the build installs without them', () => {
    const withDev = { ...PACKAGE, devDependencies: { vitest: '2.1.9' } }
    expect(
      importsHold([{ path: 'server.js', content: "import 'vitest'\n" }], PATHS, withDev),
    ).toEqual([{ path: 'server.js', missing: 'vitest' }])
  })
})
