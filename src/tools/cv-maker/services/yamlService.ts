import * as yaml from 'js-yaml'
import type { CVData } from '../types/cv'
import type { LayoutArchetype } from '../types/universalAST'
import { validateAndNormalizeCV } from './cvValidator'

/**
 * Parses raw YAML text into a validated, safe CVData object.
 * Accepts optional section layout archetype overrides.
 */
export function parseYamlToCV(
  rawYaml: string, 
  overrides?: Record<string, LayoutArchetype>
): { data: CVData | null; error: string | null } {
  try {
    const rawParsed = yaml.load(rawYaml)
    const result = validateAndNormalizeCV(rawParsed, overrides)
    if (!result.valid || !result.data) {
      return { data: null, error: result.error || 'Estrutura do YAML inválida.' }
    }
    return { data: result.data, error: null }
  } catch (err) {
    return { data: null, error: (err as Error).message }
  }
}

/**
 * Serializes a CVData object into clean, block-style YAML with stable keys.
 * Omits transient runtime AST metadata to ensure the user YAML stays pure.
 */
export function cvToYaml(data: CVData): string {
  try {
    const { meta, ...rest } = data
    const cleanMeta = meta ? { ...meta } : undefined
    if (cleanMeta) {
      delete cleanMeta.universalAST
    }
    const payloadToDump = cleanMeta ? { ...rest, meta: cleanMeta } : rest

    return yaml.dump(payloadToDump, {
      indent: 2,
      noArrayIndent: false,
      skipInvalid: true,
      flowLevel: -1,
      quotingType: '"',
      forceQuotes: false,
    })
  } catch (err) {
    console.error('Failed to dump CV to YAML:', err)
    return ''
  }
}

/**
 * Creates a debounced version of a function with an explicit `.cancel()` handle.
 */
export function debounce<T extends (...args: any[]) => void>(
  func: T,
  waitMs: number
): ((...args: Parameters<T>) => void) & { cancel: () => void } {
  let timeout: ReturnType<typeof setTimeout> | null = null
  const debounced = (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout)
    timeout = setTimeout(() => {
      timeout = null
      func(...args)
    }, waitMs)
  }
  debounced.cancel = () => {
    if (timeout) {
      clearTimeout(timeout)
      timeout = null
    }
  }
  return debounced
}
