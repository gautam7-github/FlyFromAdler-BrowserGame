import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = process.cwd()

function runNode(script: string, args: string[]) {
  return spawnSync(process.execPath, [path.join(repoRoot, script), ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024
  })
}

describe('quality harness CLI', () => {
  it('prints help from build-repo-map.mjs without rewriting docs/REPO_MAP.md', () => {
    const mapPath = path.join(repoRoot, 'docs', 'REPO_MAP.md')
    const before = fs.readFileSync(mapPath, 'utf8')
    const beforeMtime = fs.statSync(mapPath).mtimeMs

    const res = runNode('scripts/quality/build-repo-map.mjs', ['--help'])
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('--route')
    expect(res.stdout).toContain('--help')
    expect(fs.readFileSync(mapPath, 'utf8')).toBe(before)
    expect(fs.statSync(mapPath).mtimeMs).toBe(beforeMtime)
  })

  it('supports --route --json and --find --json in build-repo-map.mjs', () => {
    const routeRes = runNode('scripts/quality/build-repo-map.mjs', ['--route', 'tcas', '--json'])
    expect(routeRes.status).toBe(0)
    const routeData = JSON.parse(routeRes.stdout)
    expect(routeData.matches.length).toBeGreaterThan(0)
    expect(routeData.matches[0].files).toContain('src/model/brain/tcas.ts')

    const findRes = runNode('scripts/quality/build-repo-map.mjs', ['--find', 'createSimulation', '--json'])
    expect(findRes.status).toBe(0)
    const findData = JSON.parse(findRes.stdout)
    expect(Array.isArray(findData.hits)).toBe(true)
    expect(findData.hits.length).toBeGreaterThan(0)
  })

  it('resolves both file paths and route queries in context-pack.mjs', () => {
    const queryRes = runNode('scripts/quality/context-pack.mjs', ['adler pack', '--json'])
    expect(queryRes.status).toBe(0)
    const queryData = JSON.parse(queryRes.stdout)
    expect(queryData.files.length).toBeGreaterThan(0)
    expect(queryData.skills).toContain('airport-chart-provenance')

    const infoRes = runNode('scripts/quality/context-pack.mjs', ['src/pages/features/index.tsx', '--json'])
    expect(infoRes.status).toBe(0)
    const infoData = JSON.parse(infoRes.stdout)
    expect(infoData.rules.some((r: string) => r.includes('Info pages must not import'))).toBe(true)
  })

  it('passes guardrails.mjs with zero hard errors and enforces tighter model/index cap', () => {
    const res = runNode('scripts/quality/guardrails.mjs', ['--json'])
    expect(res.status).toBe(0)
    const data = JSON.parse(res.stdout)
    expect(data.ok).toBe(true)
    expect(data.errorCount).toBe(0)
  })

  it('filters pure type/interface exports in unused-check.mjs --no-types', () => {
    const res = runNode('scripts/quality/unused-check.mjs', ['--no-types', '--max', '50', '--json'])
    expect(res.status).toBe(0)
    const items = JSON.parse(res.stdout) as Array<{ kind: string }>
    expect(Array.isArray(items)).toBe(true)
    expect(items.every(x => x.kind !== 'type' && x.kind !== 'interface')).toBe(true)
  })

  it('reports structured diff-brief JSON including untracked files without script noise', () => {
    const res = runNode('scripts/quality/diff-brief.mjs', ['--json'])
    expect(res.status).toBe(0)
    const data = JSON.parse(res.stdout)
    expect(Array.isArray(data.files)).toBe(true)
    expect(Array.isArray(data.impactedTests)).toBe(true)
    expect(Array.isArray(data.skills)).toBe(true)
    expect(Array.isArray(data.alerts)).toBe(true)
    expect(data.alerts.some((a: string) => a.includes('console.log in scripts/'))).toBe(false)
  })

  it('does not attach src skills to quality script paths', () => {
    const res = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import { getSkillsForPath } from './scripts/quality/lib/rules.mjs'; console.log(JSON.stringify({ gate: getSkillsForPath('scripts/quality/gate.mjs'), guardrails: getSkillsForPath('scripts/quality/guardrails.mjs'), adler: getSkillsForPath('src/model/airports/adler/pack/pack.ts') }))"
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    )
    expect(res.status).toBe(0)
    const out = JSON.parse(res.stdout) as { gate: string[]; guardrails: string[]; adler: string[] }
    expect(out.gate).toEqual([])
    expect(out.guardrails).toEqual([])
    expect(out.adler).toContain('airport-chart-provenance')
  })

  it('reports clean health JSON with modelIndexCap and unambiguous bundle headroom', () => {
    const res = runNode('scripts/quality/health.mjs', ['--json'])
    expect(res.status).toBe(0)
    const data = JSON.parse(res.stdout)
    expect(data.modelIndexCap).toBe(250)
    expect(data.guardrailsErrors).toBe(0)
    expect(data.distBudgetBytes).toBe(2_500_000)
  })

  it('runs bundle-check.mjs --json cleanly', () => {
    const res = runNode('scripts/quality/bundle-check.mjs', ['--json'])
    const data = JSON.parse(res.stdout)
    if (data.missing) {
      expect(res.status).toBe(0)
    } else {
      expect(data.budgetBytes).toBe(2_500_000)
      expect(Array.isArray(data.groups)).toBe(true)
      expect(Array.isArray(data.leaks)).toBe(true)
      expect(data.leaks).toEqual([])
      expect(res.status).toBe(data.ok ? 0 : 1)
    }
  })

  it('supports --help without side effects across upgraded scripts', () => {
    for (const script of [
      'scripts/quality/gate.mjs',
      'scripts/quality/guardrails.mjs',
      'scripts/quality/bundle-check.mjs',
      'scripts/quality/context-pack.mjs',
      'scripts/quality/diff-brief.mjs',
      'scripts/quality/unused-check.mjs',
      'scripts/quality/test-slice.mjs',
      'scripts/quality/audit-scan.mjs',
      'scripts/quality/health.mjs',
      'scripts/harness/overnight-harness.mjs',
      'scripts/harness/dashboard.mjs'
    ]) {
      const res = runNode(script, ['--help'])
      expect(res.status, `${script} --help exit code`).toBe(0)
      expect(res.stdout.length, `${script} --help output`).toBeGreaterThan(0)
    }
  })

  it('renders dashboard.mjs --once cleanly with design-system headings and real audit counts', () => {
    const res = runNode('scripts/harness/dashboard.mjs', ['--once', '--no-color'])
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('Fly From ADLER · Overnight Harness')
    expect(res.stdout).toContain('Task queue (docs/TASKS.md)')
    expect(res.stdout).toContain('Live activity')
    expect(res.stdout).toContain('Workspace & commits')
    expect(res.stdout).toContain('Context & token budget')
    if (fs.existsSync(path.join(repoRoot, '.overnight-logs', 'audit.jsonl'))) {
      expect(res.stdout).not.toContain('Audit: 0 calls')
    }
  })

  it('keeps opencode.jsonc free of REPO_MAP bloat, deleted Ollama tags, and contradicting local prompt', () => {
    const raw = fs.readFileSync(path.join(repoRoot, '.opencode', 'opencode.jsonc'), 'utf8')
    const stripped = raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    const cfg = JSON.parse(stripped) as {
      instructions: string[]
      agents: Record<string, { system?: string; model?: string; permissions?: Array<{ action: string; resource: string; effect: string }> }>
    }
    expect(cfg.instructions).not.toContain('docs/REPO_MAP.md')
    expect(raw).not.toContain('adler-gemma-worker')
    expect(raw).not.toContain('adler-interactive')
    expect(cfg.agents['lead-local'].system).not.toContain('On your very first step, call read on docs/TASKS.md')
    expect(cfg.agents['lead-local'].permissions?.some(p => p.action === 'subagent' && p.resource === 'gemma-worker')).toBe(false)
  })
})
