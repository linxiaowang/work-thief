/**
 * Chapter detection for plain-text novels.
 *
 * Order matters — we try patterns from most specific to most generic.
 * Each match should be a chapter heading line; we record its character
 * offset in the source text so the reader can jump to it precisely.
 */

interface ChapterMatch {
  index: number
  title: string
  startOffset: number
}

interface PatternSet {
  id: string
  regex: RegExp
  /** Pulls a clean title out of the matched line (strips decorations). */
  clean: (raw: string) => string
}

// Chinese numerals commonly used in chapter headings (一~十, 百, 千, etc.)
const CN_NUM =
  '[一二三四五六七八九十百千万零〇两壹贰叁肆伍陆柒捌玖拾佰仟]+'
/** 第 + numeral + 章/节… — numeral may have spaces between chars (「第 一 章」). */
const CN_CHAPTER_HEAD =
  `第\\s*(?:[0-9]+|${CN_NUM})\\s*[章回节卷集部篇]`
/** Inline headings (e.g. 「…再见了。第 二 章」) — require 章 to avoid 「(第X部」). */
const CN_CHAPTER_INLINE = `第\\s*(?:[0-9]+|${CN_NUM})\\s*章`
/** Sentence/dialogue end before an inline chapter marker (incl. curly quotes). */
const INLINE_CHAPTER_LOOKBEHIND = '(?<=[。！？…\\u201c\\u201d\\u201f""」])'

/** Optional leading ASCII/fullwidth indentation on heading lines. */
const LEADING_WS = '[ \\t\\u3000]*'
/** Optional section prefixes common in scraped TXT novels (e.g. 「正文 」「最新章节 」「【正文】」). */
const SECTION_PREFIX =
  '(?:(?:【(?:正文|VIP|最新章节)[^】]{0,12}】|\\[(?:正文|VIP|更文)[^\\]]{0,12}\\]|(?:正文卷?|最新章节|VIP卷?))[ \\t\\u3000]*)?'
const SECTION_PREFIX_RE = new RegExp(`^${LEADING_WS}${SECTION_PREFIX}`)

const PATTERNS: PatternSet[] = [
  // 【第一章 标题】 / 《第二章 标题》 — bracket-wrapped heading. Allow
  // any chars (incl. a title) between the chapter marker and the
  // closing bracket. Tried first so we don't greedily treat the
  // brackets as decoration around a plain "第一章" heading.
  {
    id: 'cn-bracket',
    regex: new RegExp(
      `^${LEADING_WS}[【《]\\s*(?:第)?(?:[0-9]+|${CN_NUM})\\s*[章回节卷].*?[】》][ \\t\\u3000]*$`,
      'm'
    ),
    clean: (raw) =>
      raw
        .trim()
        .replace(/^[【《]\s*/, '')
        .replace(/\s*[】》]$/, '')
        .trim()
  },
  // ====== 第X章 ======
  {
    id: 'cn-equals',
    regex: new RegExp(`^${LEADING_WS}={3,}\\s*第?(?:[0-9]+|${CN_NUM})\\s*[章回节卷].*$`, 'm'),
    clean: (raw) => raw.trim().replace(/^=+\s*/, '').replace(/\s*=+$/, '')
  },
  // 第一章 / 第123章 / 第1节 (supports leading \u3000 indentation & 正文 / 最新章节 prefix)
  {
    id: 'cn-chapter',
    regex: new RegExp(`^${LEADING_WS}${SECTION_PREFIX}${CN_CHAPTER_HEAD}[^\\r\\n]{0,80}$`, 'm'),
    clean: (raw) => raw.replace(SECTION_PREFIX_RE, '').trim().replace(/\s+/g, ' ')
  },
  // …正文。第 二 章 / "哭！"第二十九章 — not at line start (common in Qisuu TXT).
  {
    id: 'cn-chapter-inline',
    regex: new RegExp(`${INLINE_CHAPTER_LOOKBEHIND}${CN_CHAPTER_INLINE}`),
    clean: (raw) => raw.trim().replace(/\s+/g, ' ')
  },
  // Scraped inline markers (e.g. `</第三章受冤`, `*(未完待续~^第四章亮技`).
  {
    id: 'cn-chapter-scraped-inline',
    regex: new RegExp(`(?:</|(?:未完待续)[^\\r\\n第]{0,80})(${CN_CHAPTER_INLINE}[^\\r\\n]{0,60})`),
    clean: (raw) => raw.trim().replace(/\s+/g, ' ')
  },
  // Chapter 1 / CHAPTER I
  {
    id: 'en-chapter',
    regex: new RegExp(`^${LEADING_WS}Chapter\\s+[0-9IVXLCDM]+[^\\r\\n]{0,80}$`, 'im'),
    clean: (raw) => raw.trim().replace(/\s+/g, ' ')
  },
  // 卷一 / 序章 / 楔子 / 番外
  {
    id: 'cn-special',
    regex: new RegExp(
      `^${LEADING_WS}(?:序章|序言|序|楔子|引子|后记|尾声|番外|番外一|番外二)[ \\t\\u3000]*$`,
      'm'
    ),
    clean: (raw) => raw.trim()
  }
]

/**
 * Detect chapter boundaries in the given text.
 * Returns at least one chapter (the whole text as a single chapter) so
 * callers can always assume at least one entry exists.
 *
 * Patterns are tried in priority order (earlier = higher). When two
 * patterns match near the same position (e.g. cn-bracket and cn-chapter
 * both fire on "【第一章】"), the higher-priority match wins.
 */
export function detectChapters(text: string): ChapterMatch[] {
  const candidates: Array<{
    offset: number
    length: number
    raw: string
    patternIndex: number
  }> = []

  for (let pIdx = 0; pIdx < PATTERNS.length; pIdx++) {
    const pattern = PATTERNS[pIdx]
    // matchAll requires the 'g' flag for non-zero-length iteration.
    const globalRegex = new RegExp(pattern.regex.source, pattern.regex.flags + 'g')
    for (const m of text.matchAll(globalRegex)) {
      if (m.index === undefined) continue
      let raw = m[0]
      let offset = m.index
      if (pattern.id === 'cn-chapter-scraped-inline' && m[1]) {
        const innerIdx = m[0].lastIndexOf(m[1])
        if (innerIdx >= 0) {
          offset = m.index + innerIdx
          raw = m[1]
        }
      } else if (pattern.id === 'cn-chapter') {
        const prefixMatch = SECTION_PREFIX_RE.exec(raw)
        if (prefixMatch && prefixMatch[0].length > 0) {
          offset = m.index + prefixMatch[0].length
          raw = raw.slice(prefixMatch[0].length)
        }
      } else {
        const leadingMatch = /^[ \t\u3000]+/.exec(raw)
        if (leadingMatch && leadingMatch[0].length > 0) {
          offset = m.index + leadingMatch[0].length
          raw = raw.slice(leadingMatch[0].length)
        }
      }
      candidates.push({
        offset,
        length: raw.length,
        raw,
        patternIndex: pIdx
      })
    }
  }

  if (candidates.length === 0) {
    return [
      {
        index: 0,
        title: deriveTitleFromContent(text),
        startOffset: 0
      }
    ]
  }

  // Sort by offset ascending, then higher-priority pattern first.
  // Linear pass replaces O(M^2) overlap scans on multi-thousand-chapter novels.
  candidates.sort((a, b) => a.offset - b.offset || a.patternIndex - b.patternIndex)
  const deduped: typeof candidates = []
  for (const m of candidates) {
    const prev = deduped[deduped.length - 1]
    if (!prev || m.offset - prev.offset > 4) {
      deduped.push(m)
    } else if (m.patternIndex < prev.patternIndex) {
      // Higher-priority pattern wins within the 4-char overlap window.
      deduped[deduped.length - 1] = m
    }
  }

  const chapters = deduped.map((m, i) => {
    const pattern = PATTERNS[m.patternIndex]
    return {
      index: i,
      title: pattern.clean(m.raw),
      startOffset: m.offset
    }
  })

  return chapters
    .filter((c) => !isPartMarkerTitle(c.title))
    .map((c, i) => ({ ...c, index: i }))
}

/** 「第一部分」「第五部」 — volume markers, not navigable chapters. */
function isPartMarkerTitle(title: string): boolean {
  const t = title.replace(/\s+/g, '')
  if (!/^第/.test(t)) return false
  return /部$/.test(t) && !/章/.test(t)
}

/**
 * When no chapter is detected, try to use the first non-empty line as
 * the title (typically the book title in many TXT novels).
 */
function deriveTitleFromContent(text: string): string {
  const trimmed = text.trimStart()
  const firstLine = trimmed.split(/\r?\n/, 1)[0]?.trim() ?? ''
  if (firstLine.length > 0 && firstLine.length <= 40) {
    return firstLine
  }
  return '未命名章节'
}

/**
 * Split text into chapter content slices given detected chapter
 * boundaries. The last chapter extends to the end of the text.
 */
export function sliceChapters(
  text: string,
  chapters: ChapterMatch[]
): Array<{ title: string; content: string }> {
  return chapters.map((c, i) => {
    const start = c.startOffset
    const end = i + 1 < chapters.length ? chapters[i + 1].startOffset : text.length
    const content = text.slice(start, end).trimStart()
    return { title: c.title, content }
  })
}
