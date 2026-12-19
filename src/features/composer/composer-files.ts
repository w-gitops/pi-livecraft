/** Upper bound for UTF-8 documents attached to one message. */
export const maxComposerFiles = 8
/** Per-file limit, applied before the file is read into the prompt. */
export const maxComposerFileBytes = 256 * 1024
/** Aggregate limit for every text attachment on one message. */
export const maxComposerFilesTotalBytes = 512 * 1024

export interface ComposerTextFile {
  id: string
  name: string
  content: string
  bytes: number
}

const imageExtensions = new Set([
  'avif',
  'bmp',
  'gif',
  'heic',
  'heif',
  'jpeg',
  'jpg',
  'png',
  'tif',
  'tiff',
  'webp',
])

const textExtensions = new Set([
  'bash',
  'bat',
  'c',
  'cc',
  'cfg',
  'cjs',
  'clj',
  'cljs',
  'cmd',
  'conf',
  'cpp',
  'cs',
  'css',
  'csv',
  'cts',
  'cxx',
  'diff',
  'dockerfile',
  'editorconfig',
  'env',
  'erl',
  'ex',
  'exs',
  'go',
  'gql',
  'graphql',
  'h',
  'hh',
  'hpp',
  'hrl',
  'hs',
  'htm',
  'html',
  'ini',
  'java',
  'js',
  'json',
  'json5',
  'jsonc',
  'jsx',
  'kt',
  'kts',
  'less',
  'lock',
  'log',
  'lua',
  'm',
  'markdown',
  'md',
  'mdx',
  'mjs',
  'ml',
  'mli',
  'mm',
  'mts',
  'patch',
  'php',
  'pl',
  'pm',
  'proto',
  'ps1',
  'py',
  'r',
  'rb',
  'rs',
  'rst',
  'sass',
  'scala',
  'scss',
  'sh',
  'sql',
  'svelte',
  'svg',
  'swift',
  'tex',
  'toml',
  'ts',
  'tsv',
  'tsx',
  'txt',
  'vue',
  'xml',
  'yaml',
  'yml',
  'zsh',
])

const textBasenames = new Set([
  'cmakelists.txt',
  'dockerfile',
  'gemfile',
  'license',
  'makefile',
  'procfile',
  'rakefile',
  'readme',
])

const binaryExtensions = new Set([
  '7z',
  'a',
  'avi',
  'bin',
  'bz2',
  'class',
  'db',
  'dll',
  'dmg',
  'doc',
  'docx',
  'dylib',
  'eot',
  'exe',
  'flac',
  'gz',
  'icns',
  'ico',
  'iso',
  'jar',
  'mkv',
  'mov',
  'mp3',
  'mp4',
  'o',
  'odp',
  'ods',
  'odt',
  'otf',
  'pdf',
  'ppt',
  'pptx',
  'pyc',
  'pyo',
  'rar',
  'rtf',
  'so',
  'sqlite',
  'tar',
  'tgz',
  'ttf',
  'wasm',
  'wav',
  'woff',
  'woff2',
  'xls',
  'xlsx',
  'xz',
  'zip',
])

const binaryMimes = new Set([
  'application/gzip',
  'application/msword',
  'application/octet-stream',
  'application/pdf',
  'application/rtf',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/wasm',
  'application/x-7z-compressed',
  'application/x-executable',
  'application/x-msdownload',
  'application/x-pdf',
  'application/x-rar-compressed',
  'application/x-tar',
  'application/zip',
  'text/rtf',
])

const textMimes = new Set([
  'application/ecmascript',
  'application/javascript',
  'application/json',
  'application/sql',
  'application/toml',
  'application/typescript',
  'application/xml',
  'application/x-javascript',
  'application/x-sh',
  'application/x-yaml',
  'application/yaml',
])

/**
 * Native picker filter: images plus ordinary text, with no `capture` attribute so iOS can
 * offer Photo Library and Files instead of forcing the camera.
 */
export const composerFileInputAccept = [
  'image/*',
  'text/*',
  'application/json',
  'application/xml',
  'application/javascript',
  'application/sql',
  'application/toml',
  'application/yaml',
  'application/x-sh',
  'application/x-yaml',
  ...[...textExtensions].map((extension) => `.${extension}`),
]
  .join(',')

/** Formats a byte limit the way rejection messages present it. */
export function formatComposerFileLimit(bytes: number): string {
  return `${Math.round(bytes / 1024)} KB`
}

/** Visible file name, ignoring OS fakepaths. */
export function composerFileDisplayName(file: File): string {
  const normalized = file.name.trim().replace(/\\/g, '/')
  const base = normalized.slice(normalized.lastIndexOf('/') + 1).replace(/[\r\n]+/g, ' ')
  return base || 'file'
}

/** One-line preview so chips show loaded contents rather than a name alone. */
export function composerFileSnippet(content: string, max = 96): string {
  const compact = content.replace(/\s+/g, ' ').trim()
  if (!compact) return '(empty)'
  if (compact.length <= max) return compact
  return `${compact.slice(0, Math.max(0, max - 1))}…`
}

export type ClassifiedComposerFile =
  | { kind: 'image'; file: File }
  | { kind: 'text'; file: File }
  | { kind: 'reject'; file: File; reason: string }

/** Classifies a picker entry without reading its bytes. */
export function classifyComposerFile(file: File): ClassifiedComposerFile {
  const name = composerFileDisplayName(file)
  const mime = file.type.trim().toLowerCase()
  const extension = fileExtension(name)
  const base = name.toLowerCase()

  if (mime === 'application/pdf' || mime === 'application/x-pdf' || extension === 'pdf') {
    return {
      kind: 'reject',
      file,
      reason: `"${name}" is a PDF, which cannot be attached. Use a UTF-8 text file or an image.`,
    }
  }
  if (mime.startsWith('image/') || imageExtensions.has(extension)) {
    return { kind: 'image', file }
  }
  if (
    mime.startsWith('audio/')
    || mime.startsWith('video/')
    || (binaryMimes.has(mime) && !textExtensions.has(extension) && !textBasenames.has(base))
    || binaryExtensions.has(extension)
  ) {
    return {
      kind: 'reject',
      file,
      reason: unsupportedReason(name),
    }
  }
  if (isTextMime(mime) || textExtensions.has(extension) || textBasenames.has(base)) {
    return { kind: 'text', file }
  }
  return { kind: 'reject', file, reason: unsupportedReason(name) }
}

/**
 * Accepts images and UTF-8 documents that fit the remaining budget. Rejects PDF, other
 * binaries, and oversize files before they are read into the prompt.
 */
export function planComposerAttachments(
  picked: readonly File[],
  current: { imageCount: number; fileCount: number; fileBytes: number; maxImages: number },
): { images: File[]; texts: File[]; errors: string[] } {
  const errors: string[] = []
  const images: File[] = []
  const texts: File[] = []
  let imageCount = current.imageCount
  let fileCount = current.fileCount
  let fileBytes = current.fileBytes
  let imagesSkippedForCount = 0
  let filesSkippedForCount = 0
  let filesSkippedForTotal = 0

  for (const file of picked) {
    const classified = classifyComposerFile(file)
    if (classified.kind === 'reject') {
      errors.push(classified.reason)
      continue
    }
    if (classified.kind === 'image') {
      if (imageCount >= current.maxImages) {
        imagesSkippedForCount++
        continue
      }
      images.push(file)
      imageCount++
      continue
    }
    const name = composerFileDisplayName(file)
    if (file.size > maxComposerFileBytes) {
      errors.push(
        `"${name}" is too large (maximum: ${
          formatComposerFileLimit(maxComposerFileBytes)
        } per text file).`,
      )
      continue
    }
    if (fileCount >= maxComposerFiles) {
      filesSkippedForCount++
      continue
    }
    if (fileBytes + file.size > maxComposerFilesTotalBytes) {
      filesSkippedForTotal++
      continue
    }
    texts.push(file)
    fileCount++
    fileBytes += file.size
  }

  if (imagesSkippedForCount > 0) {
    errors.push(`A message can contain at most ${current.maxImages} images.`)
  }
  if (filesSkippedForCount > 0) {
    errors.push(`A message can contain at most ${maxComposerFiles} text files.`)
  }
  if (filesSkippedForTotal > 0) {
    errors.push(
      `Attached text cannot exceed ${
        formatComposerFileLimit(maxComposerFilesTotalBytes)
      } in total.`,
    )
  }
  return { images, texts, errors }
}

/** Reads a planned text file as UTF-8, rejecting binaries that slipped past the name check. */
export async function readComposerTextFile(
  file: File,
): Promise<{ ok: true; file: ComposerTextFile } | { ok: false; reason: string }> {
  const name = composerFileDisplayName(file)
  if (file.size > maxComposerFileBytes) {
    return {
      ok: false,
      reason: `"${name}" is too large (maximum: ${
        formatComposerFileLimit(maxComposerFileBytes)
      } per text file).`,
    }
  }
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  if (bytes.includes(0)) {
    return { ok: false, reason: `"${name}" is not valid UTF-8 text.` }
  }
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { ok: false, reason: `"${name}" is not valid UTF-8 text.` }
  }
  if (content.charCodeAt(0) === 0xfeff) content = content.slice(1)
  const encoded = new TextEncoder().encode(content)
  return {
    ok: true,
    file: {
      id: crypto.randomUUID(),
      name,
      content,
      bytes: encoded.byteLength,
    },
  }
}

/** Labeled payload sent with the prompt; the file name alone is never the attachment. */
export function formatComposerFilesForSend(files: readonly ComposerTextFile[]): string {
  return files
    .map((file) => (
      `----- attached: ${file.name} -----\n${file.content}\n----- end attached: ${file.name} -----`
    ))
    .join('\n\n')
}

/** Joins the editable draft with labeled file contents without rewriting a file-free prompt. */
export function assembleComposerMessage(
  draft: string,
  files: readonly ComposerTextFile[],
): string {
  const text = draft.trim()
  const attached = formatComposerFilesForSend(files)
  if (!attached) return text
  if (!text) return attached
  return `${text}\n\n${attached}`
}

function fileExtension(name: string): string {
  const base = name.toLowerCase()
  if (base.startsWith('.') && !base.slice(1).includes('.')) return base.slice(1)
  const dot = base.lastIndexOf('.')
  return dot > 0 ? base.slice(dot + 1) : ''
}

function isTextMime(mime: string): boolean {
  if (!mime) return false
  if (mime === 'text/rtf') return false
  return mime.startsWith('text/') || textMimes.has(mime)
}

function unsupportedReason(name: string): string {
  return `"${name}" is not a supported attachment. Attach images or UTF-8 text (txt, md, json, csv, code).`
}
