import { isObject } from '../../../shared/is-object.ts'
import { pathFromRepositoryRoot, truncateToolText } from './tool-call-presentations/shared.ts'

export type ToolCallSummaryOutcome = 'completed' | 'failed'

export interface ToolCallSummaryInput {
  args: unknown
  hasResult: boolean
  interrupted?: boolean
  name: string
  repositoryRoot?: string | null
  resultError?: boolean
  streaming?: boolean
}

export interface ToolCallSummary {
  action: string
  known: boolean
  outcome: ToolCallSummaryOutcome | null
  target: string | null
  text: string
}

const SEARCH_TOOLS = new Set(['find', 'grep'])
const UPDATE_TOOLS = new Set(['edit', 'write'])

function stringField(args: unknown, key: string): string | null {
  if (!isObject(args) || typeof args[key] !== 'string') return null
  const value = args[key].trim()
  return value.length > 0 ? value : null
}

function displayPath(path: string, repositoryRoot?: string | null): string {
  return truncateToolText(pathFromRepositoryRoot(path, repositoryRoot), 80).text
}

function displayPattern(pattern: string): string {
  return `'${truncateToolText(pattern.replace(/\s+/g, ' '), 48).text}'`
}

/** First identifier in a shell string; skips env assignments and rejects paths or flags. */
function bashProgram(command: string): string | null {
  const tokens = command.trim().split(/\s+/)
  let index = 0
  while (index < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index])) index += 1
  const token = tokens[index]
  if (!token || token.startsWith('-') || /[\\/]/.test(token)) return null
  return /^[A-Za-z][A-Za-z0-9._+-]*$/.test(token) ? token : null
}

function describeCall(
  name: string,
  args: unknown,
  repositoryRoot?: string | null,
): { action: string; known: boolean; target: string | null } {
  if (name === 'read') {
    const path = stringField(args, 'path')
    return { action: 'Read', known: true, target: path ? displayPath(path, repositoryRoot) : null }
  }
  if (UPDATE_TOOLS.has(name)) {
    const path = stringField(args, 'path')
    return {
      action: 'Updated',
      known: true,
      target: path ? displayPath(path, repositoryRoot) : null,
    }
  }
  if (SEARCH_TOOLS.has(name)) {
    const pattern = stringField(args, 'pattern')
    return {
      action: 'Searched files',
      known: true,
      target: pattern ? `for ${displayPattern(pattern)}` : null,
    }
  }
  if (name === 'bash') {
    const command = stringField(args, 'command')
    return { action: 'Ran', known: true, target: (command && bashProgram(command)) || 'command' }
  }
  if (name === 'update_plan') return { action: 'Updated plan', known: true, target: null }

  const label = name.trim() || 'tool'
  return { action: label, known: false, target: null }
}

/**
 * One-line work-log text for a tool call. Deterministic from the tool name, known-safe
 * argument fields, and the error flag. Never reads result text or invents a goal.
 */
export function toolCallSummary(input: ToolCallSummaryInput): ToolCallSummary {
  const { action, known, target } = describeCall(input.name, input.args, input.repositoryRoot)
  const outcome = !input.hasResult || input.interrupted
    ? null
    : input.resultError
    ? 'failed'
    : 'completed'
  const headline = target ? `${action} ${target}` : action
  const text = !known
    ? outcome === 'failed'
      ? `${action} failed`
      : outcome === 'completed'
      ? `${action} completed`
      : action
    : outcome === 'failed'
    ? `${headline} failed`
    : headline

  return { action, known, outcome, target, text }
}
