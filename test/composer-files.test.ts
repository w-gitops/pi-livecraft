import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assembleComposerMessage,
  classifyComposerFile,
  composerFileDisplayName,
  composerFileInputAccept,
  composerFileSnippet,
  formatComposerFileLimit,
  formatComposerFilesForSend,
  maxComposerFileBytes,
  maxComposerFiles,
  maxComposerFilesTotalBytes,
  planComposerAttachments,
  readComposerTextFile,
} from '../src/features/composer/composer-files.ts'

function file(name: string, content: string | Uint8Array, type = ''): File {
  const parts = typeof content === 'string' ? [content] : [content]
  return new File(parts, name, type ? { type } : undefined)
}

test('accepts images and UTF-8 text, and rejects PDF and other binaries before reading', () => {
  assert.equal(classifyComposerFile(file('shot.png', 'x', 'image/png')).kind, 'image')
  assert.equal(classifyComposerFile(file('notes.txt', 'hello')).kind, 'text')
  assert.equal(classifyComposerFile(file('data.json', '{}', 'application/json')).kind, 'text')
  assert.equal(classifyComposerFile(file('table.csv', 'a,b')).kind, 'text')
  assert.equal(classifyComposerFile(file('app.ts', 'export {}')).kind, 'text')
  assert.equal(classifyComposerFile(file('Makefile', 'all:')).kind, 'text')

  const pdf = classifyComposerFile(file('doc.pdf', '%PDF-1.4', 'application/pdf'))
  assert.equal(pdf.kind, 'reject')
  if (pdf.kind === 'reject') assert.match(pdf.reason, /PDF/)

  const zip = classifyComposerFile(file('a.zip', 'PK', 'application/zip'))
  assert.equal(zip.kind, 'reject')
  if (zip.kind === 'reject') assert.match(zip.reason, /not a supported attachment/)
})

test('treats an OS fakepath as the basename and never treats the path as contents', () => {
  assert.equal(
    composerFileDisplayName(file('C:\\fakepath\\notes.txt', 'secret contents')),
    'notes.txt',
  )
})

test('plans oversize and aggregate limits without accepting the file', () => {
  const tooBig = file('huge.txt', 'x'.repeat(maxComposerFileBytes + 1))
  const planned = planComposerAttachments([tooBig], {
    imageCount: 0,
    fileCount: 0,
    fileBytes: 0,
    maxImages: 4,
  })
  assert.deepEqual(planned.texts, [])
  assert.match(planned.errors[0] ?? '', /too large/)

  const total = planComposerAttachments(
    [file('more.txt', 'hello')],
    { imageCount: 0, fileCount: 0, fileBytes: maxComposerFilesTotalBytes, maxImages: 4 },
  )
  assert.deepEqual(total.texts, [])
  assert.match(total.errors[0] ?? '', /in total/)

  const count = planComposerAttachments(
    [file('n.txt', 'hello')],
    { imageCount: 0, fileCount: maxComposerFiles, fileBytes: 0, maxImages: 4 },
  )
  assert.deepEqual(count.texts, [])
  assert.match(count.errors[0] ?? '', /at most 8 text files/)
})

test('caps extra images using the same limit as paste', () => {
  const planned = planComposerAttachments(
    [file('a.png', 'x', 'image/png')],
    { imageCount: 4, fileCount: 0, fileBytes: 0, maxImages: 4 },
  )
  assert.deepEqual(planned.images, [])
  assert.equal(planned.errors[0], 'A message can contain at most 4 images.')
})

test('reads UTF-8 contents and strips a BOM', async () => {
  const result = await readComposerTextFile(file('note.md', '\uFEFF# Title\nbody'))
  assert.equal(result.ok, true)
  if (result.ok) {
    assert.equal(result.file.name, 'note.md')
    assert.equal(result.file.content, '# Title\nbody')
    assert.ok(result.file.content.includes('body'))
  }
})

test('rejects NUL bytes and invalid UTF-8 after classification', async () => {
  const binary = await readComposerTextFile(file('a.txt', new Uint8Array([65, 0, 66])))
  assert.equal(binary.ok, false)
  if (!binary.ok) assert.match(binary.reason, /not valid UTF-8/)

  const invalid = await readComposerTextFile(file('b.txt', new Uint8Array([0xff, 0xfe, 0xfd])))
  assert.equal(invalid.ok, false)
  if (!invalid.ok) assert.match(invalid.reason, /not valid UTF-8/)
})

test('send payload includes labeled contents, not a filename or fakepath', () => {
  const attached = formatComposerFilesForSend([
    { id: '1', name: 'notes.txt', content: 'the real document body', bytes: 22 },
  ])
  assert.match(attached, /attached: notes\.txt/)
  assert.match(attached, /the real document body/)
  assert.equal(attached.includes('C:\\fakepath'), false)

  assert.equal(assembleComposerMessage('  hello  ', []), 'hello')
  assert.equal(
    assembleComposerMessage('hello', [
      { id: '1', name: 'notes.txt', content: 'body', bytes: 4 },
    ]),
    `hello\n\n----- attached: notes.txt -----\nbody\n----- end attached: notes.txt -----`,
  )
})

test('native accept lists images and text and does not force a camera capture', () => {
  assert.match(composerFileInputAccept, /image\/\*/)
  assert.match(composerFileInputAccept, /text\/\*/)
  assert.match(composerFileInputAccept, /\.md/)
  assert.match(composerFileInputAccept, /\.json/)
  assert.match(composerFileInputAccept, /\.csv/)
  assert.equal(composerFileInputAccept.includes('capture'), false)
  assert.equal(composerFileInputAccept.includes('.pdf'), false)
})

test('snippet and limits are stable for the UI copy', () => {
  assert.equal(composerFileSnippet('  hello   world  '), 'hello world')
  assert.equal(composerFileSnippet(''), '(empty)')
  assert.equal(formatComposerFileLimit(maxComposerFileBytes), '256 KB')
  assert.equal(formatComposerFileLimit(maxComposerFilesTotalBytes), '512 KB')
})
