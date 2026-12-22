#!/usr/bin/env node
/**
 * Antigravity Lifecycle Hook Runner for TWR CTRL Guardrails.
 *
 * Handles:
 *  - PostToolUse (write_file|edit_file): runs static guardrails on edits to src/.
 */

import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..', '..')
const guardrailsScript = path.join(repoRoot, 'scripts', 'quality', 'guardrails.mjs')

let raw = ''
for await (const chunk of process.stdin) raw += chunk

let payload = {}
try {
  payload = raw.trim() ? JSON.parse(raw) : {}
} catch {
  process.stdout.write('{}')
  process.exit(0)
}

const event = payload.hookEventName || ''
const toolName = payload.toolCall?.name || ''
const args = payload.toolCall?.args || {}

if (event === 'PreToolUse' && toolName === 'run_command') {
  process.stdout.write(JSON.stringify({ decision: 'allow' }))
  process.exit(0)
}

if (event === 'PostToolUse' && (toolName === 'write_file' || toolName === 'edit_file')) {
  const targetPath = String(args.Path || '')
  if (targetPath.includes('/src/') || targetPath.includes('\\src\\')) {
    try {
      execFileSync(process.execPath, [guardrailsScript, '--json'], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch (err) {
      let details = err.stdout || err.message
      try {
        const parsed = JSON.parse(err.stdout || '{}')
        if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
          details = parsed.errors
            .map(e => `- [${e.rule}] ${e.file}:${e.line}: ${e.message}`)
            .join('\n')
        }
      } catch {
        // fallback to raw stdout
      }
      process.stdout.write(
        JSON.stringify({
          overwriteResult: `File updated, BUT TWR CTRL GUARDRAILS FAILED:\n${details}\nFix these hard guardrail violations before proceeding.`
        })
      )
      process.exit(0)
    }
  }
  process.stdout.write('{}')
  process.exit(0)
}

process.stdout.write('{}')
